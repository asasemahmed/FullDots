const EXCERPT_MAX = 2000;

const textOf = (value: unknown) =>
  typeof value === 'string' && value.trim() ? value.trim() : undefined;

/** What a provider said about a request it refused, for example "HTTP 401: Incorrect API key". */
export async function httpErrorText(response: Response): Promise<string> {
  let detail: string | undefined;
  try {
    const text = (await response.text()).slice(0, EXCERPT_MAX);
    try {
      const { error, message } = (JSON.parse(text) ?? {}) as {
        error?: unknown;
        message?: unknown;
      };
      detail =
        textOf(error) ??
        textOf((error as { message?: unknown } | undefined)?.message) ??
        textOf(message);
    } catch {
      detail = textOf(text);
    }
  } catch {
    // no body
  }
  return `HTTP ${response.status}${detail ? `: ${detail.replace(/\s+/g, ' ')}` : ''}`;
}
