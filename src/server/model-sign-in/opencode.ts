// OpenCode's hosted models: Go, the subscription, and Zen, paid by use. Both take an API key or a
// sign-in with a code the owner confirms in their browser (OAuth's device flow).
// https://opencode.ai/docs/go/ and https://opencode.ai/docs/console/harnesses/ (read on 2026-12-26)
import { createHash, randomUUID } from 'node:crypto';
import type { ModelPreset, PlanUsage } from '../../shared/model-presets.js';
import type { ModelProviderStore } from '../model-provider-store.js';
import { SignInTokens, type TokenSession } from './tokens.js';

type Fetch = typeof fetch;

const SITE = 'https://opencode.ai';
const AUTH = `${SITE}/console/auth`;
/** Each app names itself here. This is ours: never use the name of OpenCode's own program. */
const CLIENT_ID = 'fulldots';
/** OpenCode asks every app for a user agent of its own, instead of that of its HTTP library. */
export const OPENCODE_USER_AGENT =
  'fulldots/2 (+https://github.com/asasemahmed/FullDots)';
const DEVICE_GRANT = 'urn:ietf:params:oauth:grant-type:device_code';
const TIMEOUT_MS = 20_000;

export const OPENCODE_SIGN_IN_AGAIN =
  'Your OpenCode sign-in has ended. Sign in again in Settings → Models.';

/** What is kept, encrypted, in the place of an API key. */
export interface OpencodeSession extends TokenSession {
  provider: 'opencode';
}

export const isOpencode = ({ id }: Pick<ModelPreset, 'id'>) =>
  id === 'opencode' || id === 'opencode-go';

/** The sign-in in what is stored; undefined for an API key. */
export function readOpencodeSession(
  text?: string,
): OpencodeSession | undefined {
  if (!text?.startsWith('{')) return undefined;
  try {
    const value = JSON.parse(text) as OpencodeSession;
    return value.provider === 'opencode' ? value : undefined;
  } catch {
    return undefined;
  }
}

interface AuthReply {
  device_code?: unknown;
  user_code?: unknown;
  verification_uri?: unknown;
  verification_uri_complete?: unknown;
  interval?: unknown;
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  error?: unknown;
}

async function askAuth(fetcher: Fetch, path: 'code' | 'token', body: object) {
  const response = await fetcher(`${AUTH}/device/${path}`, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'content-type': 'application/json',
      'user-agent': OPENCODE_USER_AGENT,
    },
    body: JSON.stringify({ client_id: CLIENT_ID, ...body }),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const reply = (await response.json().catch(() => ({}))) as AuthReply;
  return { response, reply };
}

const secondsOf = (value: unknown, fallback: number) =>
  typeof value === 'number' && value > 0 ? value : fallback;

function sessionFrom(
  reply: AuthReply,
  now: number,
): OpencodeSession | undefined {
  const { access_token, refresh_token, expires_in } = reply;
  return typeof access_token === 'string' &&
    access_token &&
    typeof refresh_token === 'string' &&
    refresh_token
    ? {
        provider: 'opencode',
        accessToken: access_token,
        refreshToken: refresh_token,
        expiresAt: now + secondsOf(expires_in, 3600) * 1000,
      }
    : undefined;
}

/** A sign-in the owner has yet to confirm. */
export interface OpencodeDevice {
  deviceCode: string;
  /** What the owner compares with the page. */
  userCode: string;
  url: string;
  intervalMs: number;
}

export async function startOpencode(fetcher: Fetch): Promise<OpencodeDevice> {
  const { response, reply } = await askAuth(fetcher, 'code', {
    supports_org_scope: true,
  });
  const { device_code: deviceCode, user_code: userCode } = reply;
  const link = reply.verification_uri_complete ?? reply.verification_uri;
  const url = typeof link === 'string' ? URL.parse(link, SITE) : null;
  if (
    !response.ok ||
    typeof deviceCode !== 'string' ||
    typeof userCode !== 'string' ||
    url?.origin !== SITE
  )
    throw new Error(
      `OpenCode did not start the sign-in (HTTP ${response.status}). Try again, or paste a key.`,
    );
  return {
    deviceCode,
    userCode,
    url: url.href,
    intervalMs: secondsOf(reply.interval, 5) * 1000,
  };
}

/** Asks once whether the owner has confirmed it. */
export async function askOpencode(
  fetcher: Fetch,
  deviceCode: string,
  now: number,
): Promise<'waiting' | 'slower' | OpencodeSession> {
  const { response, reply } = await askAuth(fetcher, 'token', {
    grant_type: DEVICE_GRANT,
    device_code: deviceCode,
  });
  if (reply.error === 'authorization_pending') return 'waiting';
  // Asked too often, or OpenCode is down for a moment.
  if (
    reply.error === 'slow_down' ||
    response.status === 429 ||
    response.status >= 500
  )
    return 'slower';
  if (reply.error === 'access_denied')
    throw new Error('OpenCode was not connected: you said no there.');
  if (reply.error === 'expired_token')
    throw new Error('This sign-in took too long. Try again.');
  const session = response.ok ? sessionFrom(reply, now) : undefined;
  if (!session)
    throw new Error(
      `OpenCode did not finish the sign-in (HTTP ${response.status}). Try again.`,
    );
  return session;
}

/** Best effort: OpenCode forgets the sign-in when its provider is deleted. */
export async function revokeOpencode(
  fetcher: Fetch,
  { refreshToken }: OpencodeSession,
) {
  if (!refreshToken) return;
  await fetcher(`${AUTH}/oauth/revoke`, {
    method: 'POST',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      'user-agent': OPENCODE_USER_AGENT,
    },
    body: new URLSearchParams({
      token: refreshToken,
      token_type_hint: 'refresh_token',
      client_id: CLIENT_ID,
    }).toString(),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Limits that last hours or need the owner: asking again in a second is no use. */
const USED_UP: Record<string, string> = {
  GoUsageLimitError:
    'Your OpenCode Go plan has no usage left for now. Settings → Models shows when it comes back.',
  BudgetLimitError: 'Your OpenCode workspace has reached its budget.',
  CreditLimitExceeded: 'Your OpenCode balance is used up.',
};

/** What OpenCode refused, in words that say what to do about it. */
async function plainRefusal(response: Response): Promise<Response> {
  if (response.ok) return response;
  const { error } = (await response
    .clone()
    .json()
    .catch(() => ({}))) as { error?: { type?: unknown; message?: unknown } };
  const type = typeof error?.type === 'string' ? error.type : '';
  const said = typeof error?.message === 'string' ? error.message : '';
  const usedUp =
    USED_UP[type] ??
    (response.status === 402 ? USED_UP.CreditLimitExceeded : undefined);
  const plain =
    usedUp ??
    (type === 'EntitlementError' && /subscription required/i.test(said)
      ? `This OpenCode account has no Go plan. Get one at ${SITE}/go, or use OpenCode Zen.`
      : undefined);
  if (!plain) return response;
  return Response.json(
    {
      error: {
        type,
        message: usedUp && said ? `${plain} OpenCode said: ${said}` : plain,
      },
    },
    {
      status: response.status,
      ...(usedUp ? { headers: { 'x-should-retry': 'false' } } : {}),
    },
  );
}

/** The two things about a request that OpenCode asks every app for, and the owner's sign-in. */
export class OpencodeAccess {
  private readonly tokens: SignInTokens<OpencodeSession>;

  constructor(
    private readonly store: ModelProviderStore,
    private readonly base: Fetch,
    now: () => number,
  ) {
    this.tokens = new SignInTokens<OpencodeSession>({
      store,
      now,
      read: readOpencodeSession,
      ended: OPENCODE_SIGN_IN_AGAIN,
      renew: async ({ refreshToken }) => {
        const { response, reply } = await askAuth(base, 'token', {
          grant_type: 'refresh_token',
          refresh_token: refreshToken,
        });
        const session = response.ok ? sessionFrom(reply, now()) : undefined;
        if (session || (response.status === 400 && reply.error)) return session;
        throw new Error(
          `OpenCode could not renew your sign-in (HTTP ${response.status}). Try again in a minute.`,
        );
      },
    });
  }

  /**
   * The fetch behind one provider. OpenCode keeps a conversation on one server, for speed and its
   * cache, so each one needs a name that stays the same. It gets a hash: a chat's own id stays here.
   */
  fetchFor(id: string, conversation: string = randomUUID()): Fetch {
    const session = `fd_${createHash('sha256')
      .update(`${this.store.installationId()} ${conversation}`)
      .digest('hex')
      .slice(0, 32)}`;
    return async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('user-agent', OPENCODE_USER_AGENT);
      headers.set('x-opencode-session', session);
      if (readOpencodeSession(this.store.readKey(id)))
        headers.set('authorization', `Bearer ${await this.tokens.token(id)}`);
      return plainRefusal(await this.base(input, { ...init, headers }));
    };
  }
}

const LIMITS = ['rolling', 'weekly', 'monthly'] as const;

/** How much of a Go plan is used, from OpenCode's answer. */
export function planUsageOf(json: unknown): PlanUsage {
  const usage = (json as { usage?: Record<string, unknown> } | null)?.usage;
  const limits = LIMITS.flatMap((id) => {
    const meter = usage?.[id] as
      { status?: unknown; percent?: unknown; resetsAt?: unknown } | undefined;
    const resetsAt = Date.parse(String(meter?.resetsAt));
    return typeof meter?.percent === 'number'
      ? [
          {
            id,
            percent: Math.min(100, Math.max(0, Math.round(meter.percent))),
            usedUp: meter.status === 'rate-limited',
            ...(Number.isFinite(resetsAt) ? { resetsAt } : {}),
          },
        ]
      : [];
  });
  if (!limits.length)
    throw new Error('OpenCode did not say how much of the plan is used.');
  return { limits };
}
