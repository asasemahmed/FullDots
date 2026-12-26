import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  addThoughtSignatures,
  captureThoughtSignatures,
  isGeminiEndpoint,
} from './thought-signatures.js';
import { openaiCompatibleText } from '@tanstack/ai-openai/compatible';
import {
  modelPreset,
  modelPresets,
  type ModelInfo,
  type ModelPreset,
  type ModelPresetId,
  type ModelProviderView,
  type PlanUsage,
} from '../shared/model-presets.js';
import {
  guardedFetch,
  isLoopbackHost,
  isPrivateLiteral,
} from './connector-oauth.js';
import {
  ENV_PROVIDER_ID,
  LAST_ERROR_MAX,
  type DefaultModelSetting,
  type ModelProviderRecord,
  type ModelProviderStore,
} from './model-provider-store.js';
import type { PlatformConfig } from './platform-config.js';
import { withFallback, type TurnModel } from './fallback-model.js';
import { withPrivateNames } from './private-names/fetch.js';
import type { HiddenFromModel } from './private-names/request.js';
import type { PrivateNameStore } from './private-names/store.js';
import { withTextContent } from './content-parts.js';
import { httpErrorText, withPlainErrors } from './provider-error.js';
import { withReasoningEffort } from './reasoning-effort.js';
import {
  ChatgptPlan,
  readSession,
  SIGN_IN_AGAIN,
} from './model-sign-in/chatgpt.js';
import {
  isOpencode,
  OPENCODE_SIGN_IN_AGAIN,
  OpencodeAccess,
  planUsageOf,
  readOpencodeSession,
} from './model-sign-in/opencode.js';
import { OpencodeProgram } from './opencode-program/index.js';
import { START_MS } from './opencode-program/session.js';
import { withResponsesApi } from './responses-api/fetch.js';
import { isCloudModel } from '../shared/file-reader.js';
import type { DotModels } from '../shared/types.js';

type Fetch = typeof fetch;

/** Plaintext keys shorter than this are not worth redacting (and would mangle ordinary text). */
const MIN_SECRET_LENGTH = 8;
export const MODEL_CACHE_TTL_MS = 10 * 60 * 1000;
export const MODEL_FAILURE_TTL_MS = 60 * 1000;
export const MODEL_LIST_TIMEOUT_MS = 15_000;
/** A program has to start before it can say what it offers. */
const listTimeout = ({ program }: ModelPreset) =>
  program ? START_MS : MODEL_LIST_TIMEOUT_MS;
const NEARBY_TIMEOUT_MS = 1500;
export const MODEL_LIST_MAX_BYTES = 8 * 1024 * 1024;
const MODEL_LIMIT = 5000;
const ENV_PROVIDER_NAME = 'Default (from .env)';
const ENV_KEY_NAME = 'OPENAI_API_KEY';
const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
/** Sent to providers that do not need a key (Ollama, LM Studio, keyless custom servers). */
export const PLACEHOLDER_KEY = 'not-needed';
/** `MODEL_PROVIDERS_ALLOW_LAN=true` lets local providers live on another machine of the owner's network. */
export const ALLOW_LAN_ENV = 'MODEL_PROVIDERS_ALLOW_LAN';

/* ------------------------------------------------------------------ */
/* Errors and resolved shape                                           */
/* ------------------------------------------------------------------ */

export class ModelProviderError extends Error {
  constructor(
    message: string,
    readonly code: 'no-provider' | 'disabled' | 'key-missing' | 'no-model',
  ) {
    super(message);
    this.name = 'ModelProviderError';
  }
}

export interface ResolvedModel {
  providerId: string;
  providerName: string;
  model: string;
  baseURL: string;
  /** The real key, or a placeholder for keyless local providers. Never log or return it. */
  apiKey: string;
  maxTokensKey: ModelPreset['maxTokensKey'];
  preset: ModelPreset;
  fetch: Fetch;
  defaultHeaders: Record<string, string>;
  /** Set when the requested provider no longer exists and the default was used instead. */
  warning?: string;
}

export interface ModelProviderRegistryOptions {
  env: PlatformConfig;
  processEnv?: NodeJS.ProcessEnv;
  /** The underlying fetch every provider request goes through (tests inject an in-process app). */
  fetch?: Fetch;
  /** The folder with FullDots' data, where a program that a model answers in keeps its own. */
  dataFolder?: string;
  /** What a model that does not run on the owner's own computers may not see. */
  privateNames?: Pick<PrivateNameStore, 'list'>;
  /** Reserved: where the app is opened. */
  publicOrigin?: string;
  now?: () => number;
}

/** What a turn hears about its models while it runs. */
export interface TurnListeners {
  /** The fallback has taken over. */
  onSwitch?: (text: string) => void;
  /** A request went out with stand-ins for private names, or without a picture. */
  onHidden?: (hidden: HiddenFromModel) => void;
}
interface BuildOptions extends Pick<TurnListeners, 'onHidden'> {
  retryDelaysMs?: readonly number[];
  /** The chat a request belongs to. Without it, each resolved model counts as a conversation. */
  conversation?: string;
}

/* ------------------------------------------------------------------ */
/* URL rules                                                           */
/* ------------------------------------------------------------------ */

function bareHost(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
}

/** Hosts a local provider may use on the owner's own network when MODEL_PROVIDERS_ALLOW_LAN is on. */
function lanHostAllowed(host: string): boolean {
  if (isLoopbackHost(host) || isPrivateLiteral(host)) return true;
  if (host.includes(':') || /^[\d.]+$/.test(host)) return false; // public IP literals
  return !host.includes('.') || /\.(local|lan|internal|home\.arpa)$/.test(host);
}

/** A server on this computer or the owner's network, as far as its address tells. */
export function onOwnNetwork(baseUrl: string): boolean {
  try {
    return lanHostAllowed(bareHost(new URL(baseUrl)));
  } catch {
    return false;
  }
}

/** Whether what a model reads stays on the owner's own computers. */
export const runsAtHome = (baseUrl: string, model: string) =>
  onOwnNetwork(baseUrl) && !isCloudModel(model);

/**
 * Why `rawUrl` may not be a provider's base URL, or undefined when it may. Save-time rule;
 * `providerFetch` enforces the same at request time.
 */
export function checkProviderBaseUrl(
  preset: ModelPreset,
  rawUrl: string,
  options: { allowLan?: boolean } = {},
): string | undefined {
  if (rawUrl.length > 500) return 'The base URL is too long.';
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return 'The base URL is not a valid URL.';
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return 'The base URL must start with https:// (or http:// for localhost).';
  if (url.username || url.password)
    return 'The base URL must not contain a user name or password.';
  if (url.hash || url.search)
    return 'The base URL must not contain a query string or fragment.';
  const host = bareHost(url);
  if (isLoopbackHost(host)) return undefined;
  if (preset.local) {
    if (!options.allowLan)
      return `${preset.name} runs on this computer; use localhost. Set ${ALLOW_LAN_ENV}=true to allow another machine on your network.`;
    return lanHostAllowed(host)
      ? undefined
      : 'Only machines on your own network may be used for a local provider.';
  }
  if (url.protocol !== 'https:')
    return 'The base URL must use https:// (http:// is only allowed for localhost).';
  if (isPrivateLiteral(host))
    return 'The base URL must not point to a private network address.';
  return undefined;
}

/* ------------------------------------------------------------------ */
/* providerFetch                                                       */
/* ------------------------------------------------------------------ */

export interface ProviderFetchOptions {
  /** The underlying fetch (default: global `fetch`). */
  fetch?: Fetch;
  /** `stream`: no timeout or size cap (chat). `list`: 15 s and 8 MB (model lists). Default `stream`. */
  mode?: 'stream' | 'list';
  /** The provider came from the server's own .env: the owner chose the URL, so it is not restricted. */
  trusted?: boolean;
  /** Local providers may use non-loopback hosts on the owner's network. */
  allowLan?: boolean;
  /** Extra headers (the request's own headers win). */
  headers?: Record<string, string>;
  redact?: (text: string) => string;
  /**
   * Pauses before each retry of a chat request the provider refused as busy or briefly broken
   * (429, 500, 502, 503, 504). Default: three retries. List requests are never retried.
   */
  retryDelaysMs?: readonly number[];
}

/** Statuses a provider sends when it is overloaded or briefly down; the same request may work soon. */
const RETRY_STATUSES = new Set([429, 500, 502, 503, 504]);
export const PROVIDER_RETRY_DELAYS_MS = [1500, 4000, 9000] as const;
/** With a second model to turn to, the first one gets a single second chance. */
const FALLBACK_RETRY_DELAYS_MS = [1500] as const;
/** The longest Retry-After a chat waits for; a longer one is the provider's answer, not a blip. */
const MAX_RETRY_AFTER_MS = 20_000;

/** How long to wait before the next try; undefined when the provider asks for more than a chat waits. */
export function retryDelay(
  response: Response,
  fallbackMs: number,
): number | undefined {
  const header = response.headers.get('retry-after');
  if (!header) return fallbackMs;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds)
    ? seconds * 1000
    : Date.parse(header) - Date.now();
  if (!Number.isFinite(ms) || ms < 0) return fallbackMs;
  return ms > MAX_RETRY_AFTER_MS ? undefined : ms;
}

/** Used up, not busy: trying again does not help. */
const isUsedUp = async (response: Response) =>
  response.status === 429 &&
  /insufficient_quota/.test(await response.clone().text());

/** Mistral takes only ids of nine letters or digits, and a chat can hold those of another provider. */
const mistralId = (id: unknown) =>
  typeof id === 'string' && !/^[a-z\d]{9}$/i.test(id)
    ? createHash('sha256').update(id).digest('hex').slice(0, 9)
    : id;

function withMistralIds(messages: unknown): unknown {
  if (!Array.isArray(messages)) return messages;
  return messages.map(
    (message: { tool_calls?: unknown; tool_call_id?: unknown }) => ({
      ...message,
      ...(message.tool_call_id === undefined
        ? {}
        : { tool_call_id: mistralId(message.tool_call_id) }),
      ...(Array.isArray(message.tool_calls)
        ? {
            tool_calls: message.tool_calls.map((call: { id?: unknown }) => ({
              ...call,
              id: mistralId(call.id),
            })),
          }
        : {}),
    }),
  );
}

const pause = (ms: number, signal?: AbortSignal | null) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });

const ABORT_NAMES = new Set(['AbortError', 'TimeoutError']);

/** The request with the fields its provider needs, and without those it rejects. */
function fitBody(
  body: unknown,
  { id, dropFields = [], addFields }: ModelPreset,
): unknown {
  const mistral = id === 'mistral';
  if (typeof body !== 'string' || !(dropFields.length || addFields || mistral))
    return body;
  try {
    const parsed = JSON.parse(body) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return body;
    const record: Record<string, unknown> = { ...addFields, ...parsed };
    for (const field of dropFields) delete record[field];
    if (mistral) record.messages = withMistralIds(record.messages);
    return JSON.stringify(record);
  } catch {
    return body;
  }
}

/** The request to send after a refusal that says how to do it better; undefined for any other one. */
async function betterRequest(
  response: Response,
  body: unknown,
): Promise<string | undefined> {
  if (response.status !== 400 || typeof body !== 'string') return undefined;
  const why = await response.clone().text();
  // Groq: the model wrote a tool call that cannot be read. It mostly gets it right the next time.
  if (/"tool_use_failed"/.test(why)) return body;
  // A gateway with a reasoning model of OpenAI behind it.
  if (!/max_completion_tokens/.test(why)) return undefined;
  const { max_tokens: limit, ...request } = JSON.parse(body) as Record<
    string,
    unknown
  >;
  return limit === undefined
    ? undefined
    : JSON.stringify({ ...request, max_completion_tokens: limit });
}

/**
 * The single wrapper for chat and model-list traffic of one provider. Built on `guardedFetch`
 * (https or loopback http, no private literals, no redirects) plus the preset's default headers,
 * the request and the reply in the form both sides know, and error text with known secrets removed.
 */
export function providerFetch(
  preset: ModelPreset,
  baseUrl: string,
  options: ProviderFetchOptions = {},
): Fetch {
  const base: Fetch = options.fetch ?? ((input, init) => fetch(input, init));
  const list = options.mode === 'list';
  const guard = {
    timeoutMs: list ? listTimeout(preset) : (false as const),
    maxBodyBytes: list ? MODEL_LIST_MAX_BYTES : (false as const),
  };
  const redact = options.redact ?? ((text: string) => text);
  const extraHeaders = { ...preset.defaultHeaders, ...options.headers };
  // Gemini 3 needs each tool call's thought signature back on the next request.
  const gemini = isGeminiEndpoint(preset.id, baseUrl);

  const send = async (target: URL, init: RequestInit): Promise<Response> => {
    const host = bareHost(target);
    const http = target.protocol === 'http:' || target.protocol === 'https:';
    let relaxed = false;
    if (options.trusted) {
      if (!http)
        throw new Error(
          `Refused request with unsupported scheme ${target.protocol}`,
        );
      relaxed = true;
    } else if (preset.local && !isLoopbackHost(host)) {
      if (!options.allowLan)
        throw new Error(
          `Refused request to ${target.origin}: ${preset.name} is limited to localhost (set ${ALLOW_LAN_ENV}=true to allow your network)`,
        );
      if (!http || !lanHostAllowed(host))
        throw new Error(`Refused request to ${target.origin}`);
      relaxed = true;
    }
    if (!relaxed) {
      return guardedFetch({ fetch: base, ...guard })(target.href, init);
    }
    // guardedFetch only accepts https/loopback, so a vetted target is presented as loopback and
    // swapped back inside the base fetch; redirects, timeout and the body cap still apply.
    const guarded = guardedFetch({
      fetch: (_input, next) => base(target.href, next),
      ...guard,
    });
    try {
      return await guarded('http://localhost/', init);
    } catch (error) {
      if (error instanceof Error)
        error.message = error.message
          .split('http://localhost')
          .join(target.origin);
      throw error;
    }
  };

  return (async (input: string | URL | Request, init?: RequestInit) => {
    try {
      let target: URL;
      let next: RequestInit = { ...init };
      if (input instanceof Request) {
        target = new URL(input.url);
        next = {
          method: input.method,
          headers: input.headers,
          ...(input.body ? { body: await input.text() } : {}),
          signal: input.signal,
          ...init,
        };
      } else {
        target = new URL(String(input));
      }
      const headers = new Headers(next.headers);
      for (const [name, value] of Object.entries(extraHeaders))
        if (!headers.has(name)) headers.set(name, value);
      next.headers = headers;
      let body = fitBody(next.body, preset);
      if (gemini) body = addThoughtSignatures(body);
      if (body !== next.body) next.body = body as BodyInit;
      // A busy provider often answers the same request a moment later. Only a body that can be
      // sent again (a string) is retried, and only before any of the reply has streamed.
      const delays =
        list || typeof next.body !== 'string'
          ? []
          : (options.retryDelaysMs ?? PROVIDER_RETRY_DELAYS_MS);
      let response = await send(target, next);
      for (const fallback of delays) {
        if (
          !RETRY_STATUSES.has(response.status) ||
          response.headers.get('x-should-retry') === 'false'
        )
          break;
        const wait = retryDelay(response, fallback);
        if (wait === undefined || (await isUsedUp(response))) break;
        await response.body?.cancel().catch(() => undefined);
        console.warn(
          `${preset.name} answered ${response.status}; trying again in ${Math.round(wait / 100) / 10} s.`,
        );
        await pause(wait, next.signal);
        response = await send(target, next);
      }
      const better = list
        ? undefined
        : await betterRequest(response, next.body);
      if (better !== undefined)
        response = await send(target, { ...next, body: better });
      if (preset.contentParts && !list) return withTextContent(response);
      return gemini ? captureThoughtSignatures(response) : response;
    } catch (error) {
      if (!(error instanceof Error) || ABORT_NAMES.has(error.name)) throw error;
      const code = (error.cause as { code?: unknown } | undefined)?.code;
      const wrapped = new Error(
        redact(
          typeof code === 'string'
            ? `${error.message} (${code})`
            : error.message,
        ),
      );
      wrapped.name = error.name;
      throw wrapped;
    }
  }) as Fetch;
}

/* ------------------------------------------------------------------ */
/* Model list parsing                                                  */
/* ------------------------------------------------------------------ */

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const str = (value: unknown): string | undefined =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;
const CHAT_TYPES = ['chat', 'language', 'code'];
/** Models for something else than a chat. A list seldom says so; the id does. */
const NOT_FOR_CHAT =
  /embed|whisper|moderation|transcribe|dall-e|gpt-image|\b(tts|imagen|veo|sora)\b/i;

/** What is inside `value` at `path`. */
const at = (value: unknown, ...path: string[]): unknown =>
  path.reduce<unknown>(
    (inner, name) => (isRecord(inner) ? inner[name] : undefined),
    value,
  );

/**
 * OpenCode translates for the models that speak another API. Its free ones answer only its own
 * program, and those that learn from what they are sent are left for the owner to type.
 */
const takenFromOpencode = (item: Record<string, unknown>) =>
  item.type === 'chat' &&
  !String(item.id).endsWith('-free') &&
  at(item, 'cost', 'text', 'input', 'price') !== 0 &&
  at(item, 'go', 'training') !== true;

function toInfo(
  item: unknown,
  shape: ModelPreset['models']['shape'],
): ModelInfo | undefined {
  if (typeof item === 'string')
    return str(item)
      ? { id: shape === 'gemini' ? item.replace(/^models\//, '') : item }
      : undefined;
  if (!isRecord(item)) return undefined;
  if (shape === 'chatgpt')
    return str(item.slug) && item.visibility === 'list'
      ? {
          id: str(item.slug)!,
          ...(str(item.display_name) ? { name: str(item.display_name)! } : {}),
        }
      : undefined;
  if (shape === 'opencode' && !takenFromOpencode(item)) return undefined;
  const rawId = str(item.id) ?? str(item.name);
  if (!rawId) return undefined;
  const id = shape === 'gemini' ? rawId.replace(/^models\//, '') : rawId;
  if (!id || NOT_FOR_CHAT.test(id)) return undefined;
  const capabilities = isRecord(item.capabilities) ? item.capabilities : {};
  if (item.active === false || capabilities.completion_chat === false)
    return undefined;
  if (
    shape === 'array' &&
    typeof item.type === 'string' &&
    !CHAT_TYPES.includes(item.type)
  )
    return undefined;
  if (
    shape === 'gemini' &&
    Array.isArray(item.supportedGenerationMethods) &&
    !item.supportedGenerationMethods.includes('generateContent')
  )
    return undefined;
  const label =
    str(item.display_name) ?? str(item.displayName) ?? str(item.name);
  const parameters = Array.isArray(item.supported_parameters)
    ? item.supported_parameters
    : undefined;
  const tools = parameters
    ? parameters.includes('tools')
    : [
        capabilities.function_calling,
        at(capabilities, 'tools', 'supported'),
      ].find((value): value is boolean => typeof value === 'boolean');
  const context = [
    item.context_length,
    item.context_window,
    item.max_context_length,
    item.inputTokenLimit,
    at(item, 'limit', 'input'),
    at(item, 'limit', 'context'),
  ].find((value): value is number => typeof value === 'number' && value > 0);
  return {
    id,
    ...(label && label !== id && label !== rawId ? { name: label } : {}),
    ...(tools === undefined ? {} : { tools }),
    ...(context === undefined ? {} : { contextLength: context }),
  };
}

/** Parses an OpenAI-style, bare-array or Gemini model list. Throws when nothing list-like is found. */
export function parseModelList(
  shape: ModelPreset['models']['shape'],
  json: unknown,
): ModelInfo[] {
  const items = Array.isArray(json)
    ? json
    : isRecord(json)
      ? Array.isArray(json.data)
        ? json.data
        : json.models
      : undefined;
  if (!Array.isArray(items))
    throw new Error('The provider returned a model list in an unknown format.');
  const seen = new Set<string>();
  const models: ModelInfo[] = [];
  for (const item of items) {
    const info = toInfo(item, shape);
    if (!info || seen.has(info.id)) continue;
    seen.add(info.id);
    models.push(info);
    if (models.length >= MODEL_LIMIT) break;
  }
  if (shape === 'chatgpt') return models;
  return models.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/* ------------------------------------------------------------------ */
/* Registry                                                            */
/* ------------------------------------------------------------------ */

function inferPresetId(baseUrl: string): ModelPresetId {
  try {
    const { hostname, port, pathname } = new URL(baseUrl);
    const known = modelPresets.filter((preset) => {
      const { baseUrl: usual, local, signIn, program } = preset;
      if (!usual || signIn === 'only' || program) return false;
      const own = new URL(usual);
      // Ollama in another container has another name, and still its own port.
      return local
        ? own.port === port
        : hostname === own.hostname || hostname.endsWith(`.${own.hostname}`);
    });
    // OpenCode's Go and Zen live at one host: the path tells them apart. Its older addresses are Zen's.
    const best =
      known.find((preset) =>
        pathname.startsWith(new URL(preset.baseUrl!).pathname),
      ) ?? known.at(-1);
    if (best) return best.id;
  } catch {
    // fall through
  }
  return 'custom';
}

interface Entry {
  record: ModelProviderRecord;
  preset: ModelPreset;
  builtIn: boolean;
}

interface CacheEntry {
  at: number;
  stamp: number;
  models: ModelInfo[];
  failed: boolean;
  error?: string;
}

export interface ModelListResult {
  models: ModelInfo[];
  fetchedAt: number;
  /** The list could not be refreshed: it is the last good one, or empty. */
  stale: boolean;
  /** Redacted reason the refresh failed. */
  error?: string;
}

export interface ModelTestResult {
  ok: boolean;
  count?: number;
  latencyMs: number;
  error?: string;
}

const quote = (name: string) => `“${name}”`;

const NO_CONNECTION =
  /ECONNREFUSED|ECONNRESET|ENOTFOUND|EAI_AGAIN|ETIMEDOUT|fetch failed/;
const notRunning = (baseUrl: string, { name }: ModelPreset) =>
  `Could not connect to ${new URL(baseUrl).host}. Is ${name} running?`;

export class ModelProviderRegistry {
  private readonly processEnv: NodeJS.ProcessEnv;
  private readonly now: () => number;
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inflight = new Map<string, Promise<ModelListResult>>();
  /** Models that take tools only through the Responses API, found out as they are used. */
  private readonly needResponses = new Set<string>();
  private readonly chatgpt: ChatgptPlan;
  private readonly opencode: OpencodeAccess;
  private readonly program: OpencodeProgram;
  private envStatus: { lastTestedAt: number | null; lastError: string | null } =
    {
      lastTestedAt: null,
      lastError: null,
    };

  constructor(
    private readonly store: ModelProviderStore,
    private readonly options: ModelProviderRegistryOptions,
  ) {
    this.processEnv = options.processEnv ?? process.env;
    this.now = options.now ?? Date.now;
    const base: Fetch = options.fetch ?? ((input, init) => fetch(input, init));
    this.chatgpt = new ChatgptPlan(store, base, this.now);
    this.opencode = new OpencodeAccess(store, base, this.now);
    this.program = new OpencodeProgram({
      ...(options.dataFolder
        ? { folder: join(options.dataFolder, 'opencode') }
        : {}),
      env: this.processEnv,
      fetch: base,
    });
  }

  /** Ends the programs that models answer in. */
  stop(): Promise<void> {
    return this.program.stop();
  }

  /* --- views ------------------------------------------------------ */

  /** The built-in `.env` provider first (when OPENAI_API_KEY is set), then the stored ones. */
  list(): ModelProviderView[] {
    return this.entries().map((entry) => this.view(entry));
  }

  get(id: string): ModelProviderView | undefined {
    const entry = this.find(id);
    return entry ? this.view(entry) : undefined;
  }

  /** The base-URL rule for saving a provider of `presetId` (see `checkProviderBaseUrl`). */
  checkBaseUrl(presetId: ModelPresetId, rawUrl: string): string | undefined {
    const preset = modelPreset(presetId);
    if (!preset) return 'Unknown provider preset.';
    return checkProviderBaseUrl(preset, rawUrl, { allowLan: this.allowLan() });
  }

  /* --- default model ---------------------------------------------- */

  /** The effective default: the stored one when its provider exists, else the `.env` model. */
  defaultModel(): DefaultModelSetting | null {
    const target = this.defaultTarget();
    return target?.model
      ? { providerId: target.entry.record.id, model: target.model }
      : null;
  }

  /** Throws `no-provider` when the provider does not exist. */
  setDefaultModel(value: DefaultModelSetting): void {
    const model = value.model.trim();
    if (!this.find(value.providerId))
      throw new ModelProviderError(
        'That provider does not exist.',
        'no-provider',
      );
    if (!model) throw new ModelProviderError('No model was given.', 'no-model');
    this.store.setDefaultModel({ providerId: value.providerId, model });
  }

  /** Back to the `.env` model. */
  clearDefaultModel(): void {
    this.store.setDefaultModel(undefined);
  }

  /** `"OpenRouter · deepseek/…"` for the setup status, or undefined without a default. */
  defaultLabel(): string | undefined {
    const target = this.defaultTarget();
    if (!target?.model) return undefined;
    const { entry } = target;
    const name =
      entry.builtIn && entry.record.presetId !== 'custom'
        ? entry.preset.name
        : entry.record.name;
    return `${name} · ${target.model}`;
  }

  /* --- model vision / images capability --------------------------- */

  /**
   * Whether the model is flagged as supporting images/vision in Settings → Models.
   * False by default. If providerId or model are omitted, falls back to the default target.
   * Resolves fallback if a provider is missing or deleted.
   */
  hasModelImages(providerId?: string | null, model?: string | null): boolean {
    try {
      const resolved = this.resolve({ providerId, model });
      return this.store.getModelImages(resolved.providerId, resolved.model);
    } catch {
      return false;
    }
  }

  setModelImages(providerId: string, model: string, images: boolean): void {
    this.store.setModelImages(providerId, model, images);
  }

  allModelImages(): Record<string, boolean> {
    return this.store.getAllModelImages();
  }

  /* --- resolving -------------------------------------------------- */

  /**
   * The model of a Dot for one turn, with its fallback behind it. A fallback that cannot be used is left
   * out with a warning: the Dot still has its own model.
   */
  forDot(
    dot: DotModels,
    {
      onSwitch,
      ...build
    }: TurnListeners & Pick<BuildOptions, 'conversation'> = {},
  ): TurnModel {
    const own = { providerId: dot.modelProviderId, model: dot.model };
    const alone = (warning?: string): TurnModel => {
      const resolved = withReasoningEffort(
        this.resolve(own, build),
        dot.reasoningEffort,
      );
      if (warning) resolved.warning ??= warning;
      return { resolved, answering: () => resolved };
    };
    if (!dot.fallbackModel || !dot.fallbackProviderId) return alone();
    if (!this.find(dot.fallbackProviderId))
      return alone('The provider of its fallback model no longer exists.');
    let second: ResolvedModel;
    try {
      second = this.resolve(
        { providerId: dot.fallbackProviderId, model: dot.fallbackModel },
        build,
      );
    } catch (error) {
      return alone(
        `Its fallback model cannot be used. ${error instanceof Error ? error.message : ''}`.trim(),
      );
    }
    const first = this.resolve(own, {
      ...build,
      retryDelaysMs: FALLBACK_RETRY_DELAYS_MS,
    });
    if (first.providerId === second.providerId && first.model === second.model)
      return alone();
    return withFallback({
      // The second model is not the one the effort was chosen for: it gets none.
      first: withReasoningEffort(first, dot.reasoningEffort),
      second,
      images: this.hasModelImages(second.providerId, second.model),
      onSwitch,
    });
  }

  resolve(
    ref: { providerId?: string | null; model?: string | null } = {},
    options: BuildOptions = {},
  ): ResolvedModel {
    const model = ref.model?.trim() || undefined;
    const providerId = ref.providerId?.trim() || undefined;
    if (!providerId) {
      const target = this.defaultTarget();
      if (!target) throw this.noProvider();
      return this.build(target.entry, model ?? target.model, options);
    }
    const entry = this.find(providerId);
    if (!entry) {
      return {
        ...this.resolveDefault(),
        warning:
          'The provider this Dot names no longer exists; it falls back to the default.',
      };
    }
    const stored = this.store.getDefaultModel();
    const fallback =
      stored?.providerId === providerId
        ? stored.model
        : entry.builtIn
          ? this.options.env.model?.trim() || undefined
          : undefined;
    return this.build(entry, model ?? fallback, options);
  }

  resolveDefault(): ResolvedModel {
    const target = this.defaultTarget();
    if (!target) throw this.noProvider();
    return this.build(target.entry, target.model);
  }

  hasUsableDefault(): boolean {
    try {
      this.resolveDefault();
      return true;
    } catch {
      return false;
    }
  }

  /** The chat adapter for a resolved model: one adapter for every provider. */
  adapterFor(resolved: ResolvedModel) {
    return openaiCompatibleText(resolved.model, {
      apiKey: resolved.apiKey,
      baseURL: resolved.baseURL,
      api: 'chat-completions',
      // `providerFetch` tries again itself.
      maxRetries: 0,
      defaultHeaders: resolved.defaultHeaders,
      fetch: withPlainErrors(resolved.fetch, (error) =>
        this.connectionError(error, resolved),
      ),
    });
  }

  /* --- model lists and tests -------------------------------------- */

  /**
   * Model programs that answer on this computer right now, with how many models they have. One that
   * FullDots starts by itself is only looked for: it takes seconds to say what it has.
   */
  async nearby(): Promise<{ presetId: ModelPresetId; models?: number }[]> {
    const programs = this.program.installed()
      ? modelPresets.filter(({ program }) => program)
      : [];
    const found = await Promise.all(
      modelPresets
        .filter((preset) => preset.local)
        .map(async (preset) => {
          try {
            const response = await (this.options.fetch ?? fetch)(
              `${preset.baseUrl}${preset.models.path}`,
              { signal: AbortSignal.timeout(NEARBY_TIMEOUT_MS) },
            );
            if (!response.ok) return [];
            const { length } = parseModelList(
              preset.models.shape,
              await response.json(),
            );
            return [{ presetId: preset.id, models: length }];
          } catch {
            return [];
          }
        }),
    );
    return [...programs.map(({ id }) => ({ presetId: id })), ...found.flat()];
  }

  async models(
    id: string,
    options: { refresh?: boolean } = {},
  ): Promise<ModelListResult> {
    const entry = this.find(id);
    if (!entry) {
      this.cache.delete(id);
      throw new ModelProviderError(
        'That provider does not exist.',
        'no-provider',
      );
    }
    const stamp = entry.record.updatedAt;
    const cached = this.cache.get(id);
    if (cached && cached.stamp !== stamp) this.cache.delete(id);
    else if (cached && !options.refresh) {
      const ttl = cached.failed ? MODEL_FAILURE_TTL_MS : MODEL_CACHE_TTL_MS;
      if (this.now() - cached.at < ttl) return this.listResult(cached, id);
    }
    const running = this.inflight.get(id);
    if (running && !options.refresh) return running;
    const task = this.refreshModels(entry).finally(() => {
      if (this.inflight.get(id) === task) this.inflight.delete(id);
    });
    this.inflight.set(id, task);
    return task;
  }

  /**
   * How much a model can read at once, from the lists loaded so far.
   * shortcut: unknown until the provider's list was opened once since the start, so it never waits for one.
   */
  contextLength({
    providerId,
    model,
  }: Pick<ResolvedModel, 'providerId' | 'model'>): number | undefined {
    return this.cache.get(providerId)?.models.find(({ id }) => id === model)
      ?.contextLength;
  }

  /** Lists the provider's models now (ignoring the cache) and records the outcome on the provider. */
  async test(id: string): Promise<ModelTestResult> {
    const entry = this.find(id);
    if (!entry)
      throw new ModelProviderError(
        'That provider does not exist.',
        'no-provider',
      );
    const started = this.now();
    try {
      const models = await this.fetchModels(entry);
      this.cache.set(id, {
        at: this.now(),
        stamp: entry.record.updatedAt,
        models,
        failed: false,
      });
      this.writeStatus(entry, { lastTestedAt: this.now(), lastError: null });
      return {
        ok: true,
        count: models.length,
        latencyMs: this.now() - started,
      };
    } catch (error) {
      const message = this.errorText(error, entry);
      this.writeStatus(entry, { lastTestedAt: this.now(), lastError: message });
      return { ok: false, latencyMs: this.now() - started, error: message };
    }
  }

  /** Drops cached model lists (all, or one provider's). Edits invalidate on their own. */
  invalidate(id?: string): void {
    if (id === undefined) this.cache.clear();
    else this.cache.delete(id);
  }

  /* --- secrets ---------------------------------------------------- */

  /** Every resolvable key (>= 8 chars) with its `Bearer ` variant, longest first. */
  secrets(): string[] {
    const found = new Set<string>();
    for (const entry of this.entries()) {
      const key = this.keyOf(entry);
      if (key && key.length >= MIN_SECRET_LENGTH) {
        found.add(key);
        found.add(`Bearer ${key}`);
      }
    }
    return [...found].sort((a, b) => b.length - a.length);
  }

  redact(text: string): string {
    return this.secrets().reduce(
      (all, secret) => all.split(secret).join('[redacted]'),
      text,
    );
  }

  /* --- internals -------------------------------------------------- */

  private allowLan(): boolean {
    return this.processEnv[ALLOW_LAN_ENV]?.trim().toLowerCase() === 'true';
  }

  private noProvider(): ModelProviderError {
    return new ModelProviderError(
      'No model is configured. Add a provider in Settings → Models or set OPENAI_API_KEY.',
      'no-provider',
    );
  }

  private envEntry(): Entry | undefined {
    const config = this.options.env;
    if (!config.apiKey) return undefined;
    const baseUrl = config.baseUrl?.trim() || DEFAULT_BASE_URL;
    const presetId = inferPresetId(baseUrl);
    const base = modelPreset(presetId) ?? modelPreset('custom')!;
    return {
      builtIn: true,
      // Today's .env setup sends max_completion_tokens to every host; keep that for unknown ones.
      preset:
        presetId === 'custom'
          ? { ...base, maxTokensKey: 'max_completion_tokens' }
          : base,
      record: {
        id: ENV_PROVIDER_ID,
        presetId,
        name: ENV_PROVIDER_NAME,
        baseUrl,
        key: { kind: 'env', set: true, envName: ENV_KEY_NAME },
        extra: {},
        enabled: true,
        createdAt: 0,
        updatedAt: 0,
        ...this.envStatus,
      },
    };
  }

  private entries(): Entry[] {
    const stored = this.store.list().map((record): Entry => ({
      record,
      builtIn: false,
      preset: modelPreset(record.presetId) ?? modelPreset('custom')!,
    }));
    const env = this.envEntry();
    return env ? [env, ...stored] : stored;
  }

  private find(id: string): Entry | undefined {
    if (id === ENV_PROVIDER_ID) return this.envEntry();
    const record = this.store.get(id);
    return record
      ? {
          record,
          builtIn: false,
          preset: modelPreset(record.presetId) ?? modelPreset('custom')!,
        }
      : undefined;
  }

  private defaultTarget():
    { entry: Entry; model: string | undefined } | undefined {
    const stored = this.store.getDefaultModel();
    const storedEntry = stored ? this.find(stored.providerId) : undefined;
    if (stored && storedEntry)
      return { entry: storedEntry, model: stored.model };
    const env = this.envEntry();
    return env
      ? { entry: env, model: this.options.env.model?.trim() || undefined }
      : undefined;
  }

  /** The plaintext key, or undefined when the provider has none (or it cannot be read). */
  private keyOf(entry: Entry): string | undefined {
    if (entry.builtIn) return this.options.env.apiKey || undefined;
    const { key, id } = entry.record;
    if (entry.preset.signIn === 'only')
      return readSession(this.store.readKey(id))?.accessToken || undefined;
    if (key.kind === 'stored') {
      const stored = this.store.readKey(id);
      const session = readOpencodeSession(stored);
      return session ? session.accessToken || undefined : stored;
    }
    if (key.kind === 'env' && key.envName)
      return this.processEnv[key.envName]?.trim() || undefined;
    return undefined;
  }

  /** Why a provider that needs a key has none. */
  private keyMissing({ record, preset }: Entry): string {
    if (preset.signIn === 'only') return SIGN_IN_AGAIN;
    return readOpencodeSession(this.store.readKey(record.id))
      ? OPENCODE_SIGN_IN_AGAIN
      : `The provider ${quote(record.name)} has no API key.`;
  }

  private headersOf(entry: Entry): Record<string, string> {
    const headers: Record<string, string> = { ...entry.preset.defaultHeaders };
    for (const field of entry.preset.extraFields ?? []) {
      const value = entry.record.extra[field.id];
      if (value) headers[field.header] = value;
    }
    return headers;
  }

  private fetchFor(
    entry: Entry,
    mode: 'stream' | 'list',
    headers: Record<string, string>,
    { retryDelaysMs, conversation }: BuildOptions = {},
  ): Fetch {
    const { preset, record } = entry;
    const own =
      preset.id === 'chatgpt'
        ? this.chatgpt.fetchFor(record.id)
        : isOpencode(preset)
          ? this.opencode.fetchFor(record.id, conversation)
          : preset.program
            ? this.program.fetchFor(conversation)
            : this.options.fetch;
    return providerFetch(entry.preset, entry.record.baseUrl, {
      mode,
      headers,
      ...(retryDelaysMs ? { retryDelaysMs } : {}),
      trusted: entry.builtIn,
      allowLan: this.allowLan(),
      redact: (text) => this.redact(text),
      ...(own ? { fetch: own } : {}),
    });
  }

  private build(
    entry: Entry,
    model: string | undefined,
    options: BuildOptions = {},
  ): ResolvedModel {
    const { record, preset } = entry;
    if (!record.enabled)
      throw new ModelProviderError(
        `The provider ${quote(record.name)} is disabled. Enable it in Settings → Models or pick another model for this Dot.`,
        'disabled',
      );
    const key = this.keyOf(entry);
    const keyless = record.key.kind === 'none' && preset.keyOptional;
    if (!key && !keyless)
      throw new ModelProviderError(this.keyMissing(entry), 'key-missing');
    if (!model)
      throw new ModelProviderError(
        entry.builtIn
          ? 'No model is configured. Set OPENAI_MODEL or choose a default model in Settings → Models.'
          : `No model is selected for ${quote(record.name)}. Pick a model for this Dot or set a default in Settings → Models.`,
        'no-model',
      );
    const defaultHeaders = this.headersOf(entry);
    const baseURL = record.baseUrl.replace(/\/+$/, '');
    const place = `${baseURL} ${model}`;
    if (
      preset.responsesModels &&
      new RegExp(preset.responsesModels).test(model)
    )
      this.needResponses.add(place);
    const ask = withResponsesApi(
      this.fetchFor(entry, 'stream', defaultHeaders, options),
      this.needResponses,
      place,
    );
    const { privateNames } = this.options;
    return {
      providerId: record.id,
      providerName: record.name,
      model,
      baseURL,
      apiKey: key ?? PLACEHOLDER_KEY,
      maxTokensKey: preset.maxTokensKey,
      preset,
      fetch:
        privateNames && !runsAtHome(baseURL, model)
          ? withPrivateNames(ask, {
              model,
              names: () => privateNames.list(),
              onHidden: options.onHidden,
            })
          : ask,
      defaultHeaders,
    };
  }

  /** Asks a provider for one of its lists, with the key in the header that it reads. */
  private asking(entry: Entry) {
    const { record, preset } = entry;
    const key = this.keyOf(entry);
    if (!key && !(record.key.kind === 'none' && preset.keyOptional))
      throw new Error(this.keyMissing(entry));
    const headers = new Headers({ accept: 'application/json' });
    for (const [name, value] of Object.entries(preset.models.headers ?? {}))
      headers.set(name, value);
    if (key) {
      if (preset.models.auth === 'x-api-key') headers.set('x-api-key', key);
      else headers.set('authorization', `Bearer ${key}`);
    }
    const base = record.baseUrl.replace(/\/+$/, '');
    const fetchList = this.fetchFor(entry, 'list', this.headersOf(entry));
    const ask = async (path: string): Promise<unknown> => {
      const response = await fetchList(`${base}${path}`, {
        method: 'GET',
        headers,
      });
      if (!response.ok) throw new Error(await httpErrorText(response));
      try {
        return await response.json();
      } catch {
        throw new Error('The provider returned a response that is not JSON.');
      }
    };
    return { key, ask };
  }

  private async fetchModels(entry: Entry): Promise<ModelInfo[]> {
    const { preset } = entry;
    const { key, ask } = this.asking(entry);
    // Where the model list is public, a working list says nothing about the key: check it first.
    if (key && preset.keyCheckPath) await ask(preset.keyCheckPath);
    return parseModelList(preset.models.shape, await ask(preset.models.path));
  }

  /** How much of the owner's subscription is used; an error text where that cannot be told. */
  async planUsage(id: string): Promise<PlanUsage | { error: string }> {
    const entry = this.find(id);
    const path = entry?.preset.planUsage && entry.preset.keyCheckPath;
    if (!path) return { error: 'This provider has no plan.' };
    try {
      return planUsageOf(await this.asking(entry).ask(path));
    } catch (error) {
      return { error: this.errorText(error, entry) };
    }
  }

  /** Error text for the owner: friendly for a stopped local server, redacted and capped always. */
  private errorText(error: unknown, entry: Entry): string {
    const raw = error instanceof Error ? error.message : String(error);
    let text = raw;
    if (error instanceof Error && ABORT_NAMES.has(error.name))
      text = `The provider did not answer within ${listTimeout(entry.preset) / 1000} seconds.`;
    else if (entry.preset.local && NO_CONNECTION.test(raw))
      text = notRunning(entry.record.baseUrl, entry.preset);
    return this.cap(this.redact(text));
  }

  /** Why no answer came to a chat request. */
  private connectionError(
    error: unknown,
    { preset, baseURL, providerName }: ResolvedModel,
  ): string {
    const raw = error instanceof Error ? error.message : String(error);
    if (!NO_CONNECTION.test(raw)) return this.cap(this.redact(raw));
    return preset.local
      ? notRunning(baseURL, preset)
      : this.cap(
          this.redact(
            `${providerName} could not be reached at ${new URL(baseURL).host}. Check your internet connection. (${raw})`,
          ),
        );
  }

  private cap(text: string): string {
    return text.length > LAST_ERROR_MAX
      ? `${text.slice(0, LAST_ERROR_MAX - 1)}…`
      : text;
  }

  private async refreshModels(entry: Entry): Promise<ModelListResult> {
    const id = entry.record.id;
    const stamp = entry.record.updatedAt;
    try {
      const models = await this.fetchModels(entry);
      const cached: CacheEntry = {
        at: this.now(),
        stamp,
        models,
        failed: false,
      };
      this.cache.set(id, cached);
      return this.listResult(cached, id);
    } catch (error) {
      const cached: CacheEntry = {
        at: this.now(),
        stamp,
        models: this.cache.get(id)?.models ?? [],
        failed: true,
        error: this.errorText(error, entry),
      };
      this.cache.set(id, cached);
      return this.listResult(cached, id);
    }
  }

  private listResult(entry: CacheEntry, providerId: string): ModelListResult {
    return {
      models: entry.models.map((m) => ({
        ...m,
        images: this.store.getModelImages(providerId, m.id),
      })),
      fetchedAt: entry.at,
      stale: entry.failed,
      ...(entry.error ? { error: entry.error } : {}),
    };
  }

  private writeStatus(
    entry: Entry,
    status: { lastTestedAt: number | null; lastError: string | null },
  ): void {
    if (entry.builtIn) this.envStatus = status;
    else this.store.setStatus(entry.record.id, status);
  }

  private view(entry: Entry): ModelProviderView {
    const { record } = entry;
    // What is stored for a sign-in is not a key: it has no last characters to show.
    const signedIn =
      entry.preset.signIn === 'only' ||
      (record.key.kind === 'stored' &&
        !!readOpencodeSession(this.store.readKey(record.id)));
    const set =
      record.key.kind === 'env' || signedIn
        ? !!this.keyOf(entry)
        : record.key.set;
    const account = signedIn
      ? readSession(this.store.readKey(record.id))?.email
      : undefined;
    return {
      id: record.id,
      presetId: record.presetId,
      name: record.name,
      baseUrl: record.baseUrl,
      key: signedIn
        ? {
            kind: record.key.kind,
            set,
            signedIn,
            ...(account ? { account } : {}),
          }
        : { ...record.key, set },
      enabled: record.enabled,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      lastTestedAt: record.lastTestedAt,
      lastError: record.lastError
        ? this.cap(this.redact(record.lastError))
        : null,
      builtIn: entry.builtIn,
    };
  }
}
