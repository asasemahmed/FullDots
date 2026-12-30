const EXCERPT_MAX = 2000;

const textOf = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

interface ProviderError {
  message?: unknown;
  code?: unknown;
  /** OpenRouter: which provider behind it refused, and its own words. */
  metadata?: { raw?: unknown; provider_name?: unknown };
}

/** The provider's own words in an error body, and nothing for a page of HTML without a title. */
function reasonIn(text: string): { message?: string; code?: unknown } {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    if (!/^\s*</.test(text)) return { message: textOf(text) };
    return { message: textOf(/<title>([^<]*)/i.exec(text)?.[1]) };
  }
  // Gemini sends its error in a list.
  const { error, message } = ((Array.isArray(body) ? body[0] : body) ?? {}) as {
    error?: unknown;
    message?: unknown;
  };
  const details = (
    error && typeof error === 'object' ? error : {}
  ) as ProviderError;
  const said = textOf(error) ?? textOf(details.message) ?? textOf(message);
  const { raw, provider_name: from } = details.metadata ?? {};
  const inner = textOf(raw) && reasonIn(textOf(raw)!).message;
  return {
    message: inner
      ? `${said ?? 'Refused'} (${textOf(from) ? `${textOf(from)}: ` : ''}${inner})`
      : said,
    code: details.code,
  };
}

/** What a provider said about a request it refused, for example "HTTP 401: Incorrect API key". */
export async function httpErrorText(response: Response): Promise<string> {
  const text = await response.text().catch(() => '');
  const detail = reasonIn(text).message?.slice(0, EXCERPT_MAX);
  return `HTTP ${response.status}${detail ? `: ${detail.replace(/\s+/g, ' ')}` : ''}`;
}

const RECONNECT_MS = 500;

/**
 * The outermost layer of a chat request. The model library replaces an error thrown in here by
 * "Connection error.", and shows a refusal in whatever form the provider sent it, a whole HTML page
 * included. Here both become an answer with a plain reason.
 */
export function withPlainErrors(
  base: typeof fetch,
  explain: (error: unknown) => string,
): typeof fetch {
  return async (input, init) => {
    let response: Response;
    try {
      response = await base(input, init).catch(async (error: unknown) => {
        // A connection that was lost before any answer came gets a second try.
        // By name: `providerFetch` makes a new error without the key in it.
        if (init?.signal?.aborted || (error as Error).name !== 'TypeError')
          throw error;
        await new Promise((resolve) => setTimeout(resolve, RECONNECT_MS));
        return base(input, init);
      });
    } catch (error) {
      if (init?.signal?.aborted) throw error;
      return Response.json(
        { error: { message: explain(error) } },
        { status: 400 },
      );
    }
    if (response.ok) return response;
    const { message, code } = reasonIn(await response.text().catch(() => ''));
    const { status } = response;
    return message
      ? Response.json(
          { error: { message: message.slice(0, EXCERPT_MAX), code } },
          { status },
        )
      : new Response(null, { status });
  };
}
