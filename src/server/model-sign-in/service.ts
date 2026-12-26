// Connecting a model provider by signing in, instead of copying a key.
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { modelPreset, type ModelPreset } from '../../shared/model-presets.js';
import type { SignInStatus } from '../../shared/model-presets.js';
import type { ModelProviderStore } from '../model-provider-store.js';
import {
  ModelProviderError,
  type ModelProviderRegistry,
} from '../model-providers.js';
import {
  chatgptUrl,
  exchangeChatgptCode,
  readSession,
  revokeChatgpt,
} from './chatgpt.js';
import {
  askOpencode,
  isOpencode,
  readOpencodeSession,
  revokeOpencode,
  startOpencode,
  type OpencodeDevice,
} from './opencode.js';

export const SIGN_IN_CALLBACK_PATH = '/api/model-sign-in/callback';
const LIFETIME_MS = 10 * 60_000;
const PENDING_MAX = 20;
const LOOPBACK = ['localhost', '127.0.0.1', '[::1]'];

interface Attempt {
  id: string;
  preset: ModelPreset;
  /** The provider that gets the new sign-in; a new one is made without it. */
  providerId?: string;
  verifier: string;
  nonce: string;
  redirectUri: string;
  startedAt: number;
  status: SignInStatus;
  /** The owner confirms a code at the provider, which has to be asked for the answer. */
  device?: OpencodeDevice & { askAt: number };
}

/** What the owner's browser needs for a sign-in. */
export interface SignInStart {
  id: string;
  url: string;
  /** The page shows it too: the same code means the same sign-in. */
  code?: string;
}

const random = () => randomBytes(32).toString('base64url');

export class ModelSignIn {
  /** By `state`, which the provider sends back. In memory: a restart ends what is open. */
  private readonly attempts = new Map<string, Attempt>();
  private readonly fetch: typeof fetch;
  private readonly now: () => number;

  constructor(
    private readonly options: {
      store: ModelProviderStore;
      registry: Pick<ModelProviderRegistry, 'list' | 'get' | 'test'>;
      /** Where the owner opens FullDots. */
      publicOrigin: string;
      fetch?: typeof fetch;
      now?: () => number;
    },
  ) {
    this.fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.now = options.now ?? Date.now;
  }

  /** Where the provider sends the owner back to, or why this one cannot. */
  private redirectUri(preset: ModelPreset): string {
    const url = new URL(SIGN_IN_CALLBACK_PATH, this.options.publicOrigin);
    const loopback = LOOPBACK.includes(url.hostname);
    if (
      preset.id === 'chatgpt'
        ? !loopback
        : !loopback && url.protocol !== 'https:'
    )
      throw new ModelProviderError(
        preset.id === 'chatgpt'
          ? 'OpenAI allows this only where FullDots runs on your own computer. Use an API key here.'
          : `${preset.name} needs FullDots on an https address for this. Paste a key instead.`,
        'no-provider',
      );
    // Each names the loopback address it accepts: OpenAI 127.0.0.1, OpenRouter localhost.
    if (loopback)
      url.hostname = preset.id === 'chatgpt' ? '127.0.0.1' : 'localhost';
    return url.href;
  }

  private presetFor(presetId: string, providerId?: string): ModelPreset {
    const preset = modelPreset(presetId);
    if (!preset?.signIn)
      throw new ModelProviderError(
        'This provider has no sign-in. Use an API key.',
        'no-provider',
      );
    if (
      providerId &&
      this.options.registry.get(providerId)?.presetId !== presetId
    )
      throw new ModelProviderError('Provider not found.', 'no-provider');
    return preset;
  }

  private keep(state: string, attempt: Attempt) {
    for (const [state, { startedAt }] of this.attempts)
      if (
        this.now() - startedAt > LIFETIME_MS ||
        this.attempts.size >= PENDING_MAX
      )
        this.attempts.delete(state);
    this.attempts.set(state, attempt);
  }

  /** Starts a sign-in, in whichever way the provider has. */
  async begin(presetId: string, providerId?: string): Promise<SignInStart> {
    const preset = this.presetFor(presetId, providerId);
    if (!isOpencode(preset)) return this.start(presetId, providerId);
    const device = await startOpencode(this.fetch);
    const id = randomUUID();
    this.keep(random(), {
      id,
      preset,
      ...(providerId ? { providerId } : {}),
      verifier: '',
      nonce: '',
      redirectUri: '',
      startedAt: this.now(),
      status: { status: 'waiting' },
      device: { ...device, askAt: this.now() + device.intervalMs },
    });
    return { id, url: device.url, code: device.userCode };
  }

  /** A sign-in that ends with the provider sending the owner back here. */
  start(presetId: string, providerId?: string): SignInStart {
    const preset = this.presetFor(presetId, providerId);
    const redirectUri = this.redirectUri(preset);
    const state = random();
    const attempt: Attempt = {
      id: randomUUID(),
      preset,
      ...(providerId ? { providerId } : {}),
      verifier: random(),
      nonce: random(),
      redirectUri,
      startedAt: this.now(),
      status: { status: 'waiting' },
    };
    this.keep(state, attempt);
    const challenge = createHash('sha256')
      .update(attempt.verifier)
      .digest('base64url');
    const session = this.sessionOf(providerId);
    const url =
      preset.id === 'chatgpt'
        ? chatgptUrl({
            redirectUri,
            state,
            nonce: attempt.nonce,
            challenge,
            hostId: this.options.store.installationId(),
            ...(session ? { session } : {}),
          })
        : `https://openrouter.ai/auth?${new URLSearchParams({
            callback_url: redirectUri,
            code_challenge: challenge,
            code_challenge_method: 'S256',
            key_label: 'FullDots',
            state,
          })}`;
    return { id: attempt.id, url };
  }

  private attempt(id: string): Attempt | undefined {
    for (const attempt of this.attempts.values())
      if (attempt.id === id && this.now() - attempt.startedAt <= LIFETIME_MS)
        return attempt;
    return undefined;
  }

  status(id: string): SignInStatus {
    return (
      this.attempt(id)?.status ?? {
        status: 'failed',
        error: 'This sign-in took too long. Try again.',
      }
    );
  }

  /** The status, after asking the provider where only it knows. The owner's page asks again and again. */
  async check(id: string): Promise<SignInStatus> {
    const attempt = this.attempt(id);
    const device = attempt?.device;
    if (
      !attempt ||
      !device ||
      attempt.status.status !== 'waiting' ||
      this.now() < device.askAt
    )
      return this.status(id);
    // One question at a time, also while the answer is being saved and tried.
    device.askAt = Infinity;
    try {
      const answer = await askOpencode(
        this.fetch,
        device.deviceCode,
        this.now(),
      ).catch((error: unknown) => {
        // No connection for a moment is no answer.
        if (['TypeError', 'TimeoutError'].includes((error as Error).name))
          return 'waiting' as const;
        throw error;
      });
      if (typeof answer === 'string') {
        if (answer === 'slower') device.intervalMs += 5000;
        device.askAt = this.now() + device.intervalMs;
      } else {
        // The sign-in it takes the place of would stay open at OpenCode.
        if (attempt.providerId) await this.forget(attempt.providerId);
        await this.connected(attempt, JSON.stringify(answer));
      }
    } catch (error) {
      this.failed(attempt, error);
    }
    return this.status(id);
  }

  /** Saves what the sign-in gave and tries it. */
  private async connected(attempt: Attempt, key: string) {
    const providerId = this.save(attempt, key);
    const result = await this.options.registry.test(providerId);
    attempt.status = result.ok
      ? { status: 'done', providerId }
      : {
          status: 'failed',
          error: result.error ?? `${attempt.preset.name} did not answer.`,
        };
  }

  private failed(attempt: Attempt, error: unknown) {
    attempt.status = {
      status: 'failed',
      error:
        error instanceof Error && error.message
          ? error.message.slice(0, 200)
          : 'The sign-in failed. Try again.',
    };
  }

  /** The owner is back from the provider. Each `state` works once. */
  async finish(query: {
    state?: string;
    code?: string;
    error?: string;
    client_id?: string;
  }): Promise<{ name: string; error?: string }> {
    const attempt = this.attempts.get(query.state ?? '');
    if (!attempt?.verifier || this.now() - attempt.startedAt > LIFETIME_MS)
      return {
        name: '',
        error: 'This sign-in link has expired or was already used.',
      };
    const { preset, verifier } = attempt;
    attempt.verifier = '';
    try {
      if (query.error || !query.code)
        throw new Error(`${preset.name} was not connected: you said no there.`);
      const key =
        preset.id === 'chatgpt'
          ? await this.chatgptKey(
              attempt,
              verifier,
              query.code,
              query.client_id,
            )
          : await this.openrouterKey(verifier, query.code);
      await this.connected(attempt, key);
    } catch (error) {
      this.failed(attempt, error);
    }
    return {
      name: preset.name,
      ...(attempt.status.status === 'failed'
        ? { error: attempt.status.error }
        : {}),
    };
  }

  /** Before a provider is deleted or gets a key: its sign-in ends at the provider too. */
  async forget(providerId: string): Promise<void> {
    const stored = this.options.store.readKey(providerId);
    const chatgpt = readSession(stored);
    const opencode = readOpencodeSession(stored);
    await (
      chatgpt
        ? revokeChatgpt(this.fetch, chatgpt)
        : opencode
          ? revokeOpencode(this.fetch, opencode)
          : Promise.resolve()
    ).catch(() => undefined);
  }

  private sessionOf(providerId?: string) {
    return providerId
      ? readSession(this.options.store.readKey(providerId))
      : undefined;
  }

  private async chatgptKey(
    attempt: Attempt,
    verifier: string,
    code: string,
    clientId?: string,
  ) {
    const session = this.sessionOf(attempt.providerId);
    return JSON.stringify(
      await exchangeChatgptCode({
        fetch: this.fetch,
        code,
        verifier,
        nonce: attempt.nonce,
        redirectUri: attempt.redirectUri,
        now: this.now(),
        ...(clientId ? { clientId } : {}),
        ...(session ? { session } : {}),
      }),
    );
  }

  private async openrouterKey(verifier: string, code: string) {
    const response = await this.fetch(
      'https://openrouter.ai/api/v1/auth/keys',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          code,
          code_verifier: verifier,
          code_challenge_method: 'S256',
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(20_000),
      },
    );
    const { key } = (await response.json().catch(() => ({}))) as {
      key?: unknown;
    };
    if (!response.ok || typeof key !== 'string' || key.length < 8)
      throw new Error(
        `OpenRouter did not finish the sign-in (HTTP ${response.status}). Try again.`,
      );
    return key;
  }

  private save({ preset, providerId }: Attempt, value: string): string {
    const { store } = this.options;
    const key = { kind: 'stored', value } as const;
    if (providerId && store.update(providerId, { key, enabled: true }))
      return providerId;
    let name = preset.name;
    for (let n = 2; store.nameTaken(name); n++) name = `${preset.name} ${n}`;
    return store.create({
      presetId: preset.id,
      name,
      baseUrl: preset.baseUrl!,
      key,
    }).id;
  }
}
