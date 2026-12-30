// Sign in with ChatGPT for open-source apps that run on the owner's computer: the Dots work on the
// owner's own ChatGPT plan, without an API key. No secret is involved; OpenAI gives each installation
// a client id of its own at the first sign-in.
// https://developers.openai.com/siwc/token-sharing-open-source (read on 2026-12-25)
import type { ModelProviderStore } from '../model-provider-store.js';
import { SignInTokens, type TokenSession } from './tokens.js';

type Fetch = typeof fetch;

export const CHATGPT_ISSUER = 'https://auth.openai.com';
const ACCOUNTS = `${CHATGPT_ISSUER}/api/accounts`;
const RESOURCE = 'https://api.openai.com/v1';
/** Without this one granted, the account is known but its plan may not be used. */
const PLAN_SCOPE = 'chatgpt.tokens.use.direct';
const SCOPE = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`;
/** Stands in for the client id until OpenAI has given this installation one. */
const FIRST_CLIENT_ID = 'dynamic_agent_client';
const TIMEOUT_MS = 20_000;

export const SIGN_IN_AGAIN =
  'Your ChatGPT sign-in has ended. Sign in again in Settings → Models.';
const LIMIT_REACHED =
  'Your ChatGPT plan has no usage left for now. See https://chatgpt.com/settings/usage, or pick another model.';

/** What is kept, encrypted, in the place of an API key. */
export interface ChatgptSession extends TokenSession {
  clientId: string;
  subject: string;
  email?: string;
  idToken: string;
}

export function readSession(text?: string): ChatgptSession | undefined {
  try {
    const value = JSON.parse(text ?? '') as ChatgptSession;
    return value?.clientId ? value : undefined;
  } catch {
    return undefined;
  }
}

export function chatgptUrl(input: {
  redirectUri: string;
  state: string;
  nonce: string;
  challenge: string;
  hostId: string;
  session?: ChatgptSession;
}): string {
  const { session } = input;
  return `${ACCOUNTS}/authorize?${new URLSearchParams({
    client_id: session?.clientId ?? FIRST_CLIENT_ID,
    ...(session
      ? { id_token_hint: session.idToken }
      : { agent_name_hint: 'FullDots' }),
    ext_agent_host_id: `urn:uuid:${input.hostId}`,
    response_type: 'code',
    redirect_uri: input.redirectUri,
    scope: SCOPE,
    resource: RESOURCE,
    state: input.state,
    nonce: input.nonce,
    code_challenge_method: 'S256',
    code_challenge: input.challenge,
  })}`;
}

interface TokenReply {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
  scope?: string;
  error?: unknown;
}

const askTokens = async (fetcher: Fetch, body: Record<string, string>) => {
  const response = await fetcher(`${ACCOUNTS}/oauth/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...body, resource: RESOURCE }).toString(),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const reply = (await response.json().catch(() => ({}))) as TokenReply;
  return { response, reply };
};

/**
 * Who signed in. The token comes straight from OpenAI over TLS, where OpenID Connect lets its claims
 * be checked without the signature (Core 3.1.3.7).
 */
function claimsOf(
  idToken: string,
  clientId: string,
  nonce: string,
  now: number,
) {
  const claims = JSON.parse(
    Buffer.from(idToken.split('.')[1] ?? '', 'base64url').toString(),
  ) as Record<string, unknown>;
  if (
    claims.iss !== CHATGPT_ISSUER ||
    ![claims.aud].flat().includes(clientId) ||
    claims.nonce !== nonce ||
    Number(claims.exp) * 1000 <= now ||
    typeof claims.sub !== 'string'
  )
    throw new Error('OpenAI’s answer did not match this sign-in. Try again.');
  return {
    subject: claims.sub,
    ...(typeof claims.email === 'string' ? { email: claims.email } : {}),
  };
}

export async function exchangeChatgptCode(input: {
  fetch: Fetch;
  code: string;
  clientId?: string;
  verifier: string;
  nonce: string;
  redirectUri: string;
  now: number;
  /** The account signed in before, when it is asked again. */
  session?: ChatgptSession;
}): Promise<ChatgptSession> {
  const clientId = input.clientId ?? input.session?.clientId;
  if (!clientId || (input.session && input.session.clientId !== clientId))
    throw new Error('OpenAI did not finish the sign-in. Try again.');
  const { response, reply } = await askTokens(input.fetch, {
    grant_type: 'authorization_code',
    client_id: clientId,
    code: input.code,
    code_verifier: input.verifier,
    redirect_uri: input.redirectUri,
  });
  const { access_token, refresh_token, id_token, expires_in, scope } = reply;
  if (!response.ok || !access_token || !refresh_token || !id_token)
    throw new Error(
      `OpenAI did not finish the sign-in (HTTP ${response.status}). Try again.`,
    );
  if (!scope?.split(' ').includes(PLAN_SCOPE))
    throw new Error(
      'ChatGPT did not allow FullDots to use your plan. Sign in again and allow it, or connect another way.',
    );
  const who = claimsOf(id_token, clientId, input.nonce, input.now);
  if (input.session && input.session.subject !== who.subject)
    throw new Error(
      'That is another ChatGPT account. Delete this provider first to change the account.',
    );
  return {
    clientId,
    ...who,
    idToken: id_token,
    accessToken: access_token,
    refreshToken: refresh_token,
    expiresAt: input.now + (expires_in ?? 3600) * 1000,
  };
}

/** Best effort: OpenAI forgets the sign-in when its provider is deleted. */
export async function revokeChatgpt(fetcher: Fetch, session: ChatgptSession) {
  if (!session.refreshToken) return;
  await fetcher(`${ACCOUNTS}/oauth/revoke`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      token: session.refreshToken,
      token_type_hint: 'refresh_token',
      client_id: session.clientId,
    }).toString(),
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** Fields the plan's route refuses. */
const REFUSED = ['temperature', 'top_p', 'max_output_tokens'];

/** The plan only answers as a stream: this puts the whole reply back together. */
async function wholeReply(response: Response): Promise<Response> {
  const items: unknown[] = [];
  for (const line of (await response.text()).split(/\r?\n/)) {
    if (!line.startsWith('data:')) continue;
    const text = line.slice(5).trim();
    if (!text || text === '[DONE]') continue;
    const event = JSON.parse(text) as {
      type?: string;
      item?: unknown;
      message?: string;
      response?: { output?: unknown[] };
    };
    if (event.type === 'response.output_item.done') items.push(event.item);
    if (event.type === 'error')
      return Response.json(
        { error: { message: event.message } },
        { status: 502 },
      );
    if (
      event.response &&
      /^response\.(completed|incomplete|failed)$/.test(event.type ?? '')
    )
      return Response.json({
        ...event.response,
        output: event.response.output?.length ? event.response.output : items,
      });
  }
  return Response.json(
    { error: { message: 'The reply stopped before it was complete.' } },
    { status: 502 },
  );
}

/** Signs requests with the owner's ChatGPT account, and keeps that sign-in alive. */
export class ChatgptPlan {
  private readonly tokens: SignInTokens<ChatgptSession>;

  constructor(
    store: ModelProviderStore,
    private readonly base: Fetch,
    now: () => number,
  ) {
    this.tokens = new SignInTokens<ChatgptSession>({
      store,
      now,
      read: readSession,
      ended: SIGN_IN_AGAIN,
      renew: async (session) => {
        const { response, reply } = await askTokens(base, {
          grant_type: 'refresh_token',
          client_id: session.clientId,
          refresh_token: session.refreshToken,
        });
        if (response.ok && reply.access_token)
          return {
            accessToken: reply.access_token,
            refreshToken: reply.refresh_token ?? session.refreshToken,
            expiresAt: now() + (reply.expires_in ?? 3600) * 1000,
            ...(reply.id_token ? { idToken: reply.id_token } : {}),
          };
        if (response.status >= 500 || response.status === 429)
          throw new Error(
            `OpenAI could not renew your ChatGPT sign-in (HTTP ${response.status}). Try again in a minute.`,
          );
        return undefined;
      },
    });
  }

  /** The fetch behind one ChatGPT provider. */
  fetchFor(id: string): Fetch {
    return async (input, init) => {
      const headers = new Headers(init?.headers);
      headers.set('authorization', `Bearer ${await this.tokens.token(id)}`);
      if (typeof init?.body !== 'string')
        return this.base(input, { ...init, headers });
      const body = JSON.parse(init.body) as Record<string, unknown>;
      for (const field of REFUSED) delete body[field];
      headers.delete('content-length');
      const response = await this.base(input, {
        ...init,
        headers,
        body: JSON.stringify({ ...body, stream: true }),
      });
      if (
        response.status === 429 &&
        (await response.clone().text()).includes('usage_limit_exceeded')
      )
        return Response.json(
          { error: { message: LIMIT_REACHED, code: 'usage_limit_exceeded' } },
          // The limit lasts hours: asking again in a second is no use.
          { status: 429, headers: { 'x-should-retry': 'false' } },
        );
      return response.ok && !body.stream ? wholeReply(response) : response;
    };
  }
}
