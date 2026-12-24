// The second model an owner can choose for a Dot. When the first one is down, the same request goes to the
// second, before any of an answer has arrived. Only that one request is sent again, never a step of the
// turn, so nothing a tool did can happen twice.
import type { ResolvedModel } from './model-providers.js';
import { httpErrorText } from './provider-error.js';

type Fetch = typeof fetch;

/** The model of one turn. */
export interface TurnModel {
  /** What the turn calls. */
  resolved: ResolvedModel;
  /** Who answers: the second model, once it has taken over. */
  answering: () => ResolvedModel;
}

export interface FallbackOptions {
  first: ResolvedModel;
  second: ResolvedModel;
  /** Whether the second model can look at images. */
  images: boolean;
  /** Called once, when the second model has taken over. */
  onSwitch?: (text: string) => void;
  answerWithinMs?: number;
}

/** How long the first model may take to begin its answer. A local one can need a while to load. */
export const FIRST_ANSWER_MS = 120_000;
const NO_IMAGE = 'An image was here. This model cannot look at images.';

/** Over after a while. A wrong key or a wrong request is not, and the owner has to see it. */
const isTemporary = (status: number) =>
  [408, 425, 429].includes(status) || (status >= 500 && status !== 501);

const outageOf = (status: number) =>
  status === 429
    ? 'is busy or over its limit (HTTP 429)'
    : `is not available (HTTP ${status})`;

/** Why there was no answer at all; undefined for an error a second model does not solve. */
function lostConnection(error: unknown): string | undefined {
  const name = error instanceof Error ? error.name : '';
  if (name === 'TimeoutError') return 'did not answer in time';
  // What `fetch` throws without a connection. An address FullDots refuses is an ordinary Error.
  return name === 'TypeError' ? 'could not be reached' : undefined;
}

const withoutImages = (messages: unknown) =>
  Array.isArray(messages)
    ? messages.map((message: { content?: unknown }) =>
        Array.isArray(message.content)
          ? {
              ...message,
              content: message.content.map((part: { type?: unknown }) =>
                part.type === 'image_url'
                  ? { type: 'text', text: NO_IMAGE }
                  : part,
              ),
            }
          : message,
      )
    : messages;

/** The request for the first model, as the second one takes it. */
function requestFor(
  { first, second, images }: FallbackOptions,
  body: string,
): string {
  const { [first.maxTokensKey]: maxTokens, ...request } = JSON.parse(
    body,
  ) as Record<string, unknown>;
  return JSON.stringify({
    ...request,
    ...(maxTokens === undefined ? {} : { [second.maxTokensKey]: maxTokens }),
    ...(images ? {} : { messages: withoutImages(request.messages) }),
    model: second.model,
  });
}

/** Puts a second model behind the first, for one turn: once it has taken over, it stays. */
export function withFallback(options: FallbackOptions): TurnModel {
  const { first, second, answerWithinMs = FIRST_ANSWER_MS } = options;
  /** Why the first model is not asked any more. */
  let outage: string | undefined;
  let tookOver = false;

  const askFirst: Fetch = async (input, init) => {
    const limit = new AbortController();
    const timer = setTimeout(
      () => limit.abort(new DOMException('No answer in time.', 'TimeoutError')),
      answerWithinMs,
    );
    try {
      return await first.fetch(input, {
        ...init,
        signal: init?.signal
          ? AbortSignal.any([init.signal, limit.signal])
          : limit.signal,
      });
    } finally {
      // It has begun to answer, which may take as long as it needs.
      clearTimeout(timer);
    }
  };

  const bothFailed = (status: number, why: string) =>
    Response.json(
      {
        error: {
          message: `${first.providerName} ${outage}. The fallback ${second.providerName} ${why}.`,
        },
      },
      { status },
    );

  const askSecond = async (init: RequestInit): Promise<Response> => {
    let response: Response;
    try {
      response = await second.fetch(`${second.baseURL}/chat/completions`, {
        method: 'POST',
        // Not those of the first request, which carry the key of its provider.
        headers: {
          ...second.defaultHeaders,
          authorization: `Bearer ${second.apiKey}`,
          'content-type': 'application/json',
        },
        body: requestFor(options, String(init.body)),
        signal: init.signal,
      });
    } catch (error) {
      const why = init.signal?.aborted ? undefined : lostConnection(error);
      if (!why) throw error;
      return bothFailed(503, why);
    }
    if (!response.ok)
      return bothFailed(
        response.status,
        `did not answer either (${await httpErrorText(response)})`,
      );
    if (!tookOver) {
      tookOver = true;
      options.onSwitch?.(
        `Answered by ${second.model} (${second.providerName}), because ${first.providerName} ${outage}`,
      );
    }
    return response;
  };

  return {
    resolved: {
      ...first,
      fetch: async (input, init = {}) => {
        if (outage) return askSecond(init);
        try {
          const response = await askFirst(input, init);
          if (!isTemporary(response.status)) return response;
          // Not waited for: a provider that is down must not hold up the turn here either.
          void response.body?.cancel().catch(() => undefined);
          outage = outageOf(response.status);
        } catch (error) {
          outage = init.signal?.aborted ? undefined : lostConnection(error);
          if (!outage) throw error;
        }
        return askSecond(init);
      },
    },
    answering: () => (tookOver ? second : first),
  };
}
