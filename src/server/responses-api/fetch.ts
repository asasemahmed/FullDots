// OpenAI takes tools for its newer models only through its Responses API. The rest of FullDots speaks Chat
// Completions with every provider, so the translation happens here, for the models that ask for it.
import { Reasoning } from './reasoning.js';
import { toCompletion, toCompletionStream } from './reply.js';
import { toResponsesRequest, type ChatRequest } from './request.js';

type Fetch = typeof fetch;

const CHAT_PATH = /\/chat\/completions$/;
/** "To use function tools, use /v1/responses", in whatever words the next model has for it. */
const NAMES_RESPONSES = /\/responses\b|\bresponses api\b/i;

const asksForResponses = async (response: Response) =>
  [400, 404].includes(response.status) &&
  NAMES_RESPONSES.test(await response.clone().text());

/**
 * Asks a model through Chat Completions and, once it has refused that, through the Responses API.
 * There is no list of such models: the next one would be missing from it.
 */
export function withResponsesApi(
  base: Fetch,
  /** The models of all providers that refused, for the next turns. */
  refused: Set<string>,
  model: string,
): Fetch {
  // One turn has one of these functions, and keeps its reasoning no longer.
  const reasoning = new Reasoning();

  const askResponses = async (url: URL, init: RequestInit) => {
    const chat = JSON.parse(String(init.body)) as ChatRequest;
    url.pathname = url.pathname.replace(CHAT_PATH, '/responses');
    const headers = new Headers(init.headers);
    headers.delete('content-length');
    const send = (request: object) =>
      base(url.href, { ...init, headers, body: JSON.stringify(request) });
    const request = toResponsesRequest(chat, reasoning);
    let response = await send(request);
    // A model that does not reason has nothing to give back, and some refuse to be asked.
    if (
      response.status === 400 &&
      /encrypted.?content/i.test(await response.clone().text())
    )
      response = await send({ ...request, include: undefined });
    if (!response.ok || !response.body) return response;
    return chat.stream
      ? new Response(toCompletionStream(response.body, reasoning), {
          headers: { 'content-type': 'text/event-stream' },
        })
      : Response.json(
          toCompletion(
            (await response.json()) as Parameters<typeof toCompletion>[0],
            reasoning,
          ),
        );
  };

  return async (input, init) => {
    const url = input instanceof Request ? undefined : new URL(String(input));
    if (!url || !CHAT_PATH.test(url.pathname) || typeof init?.body !== 'string')
      return base(input, init);
    if (refused.has(model)) return askResponses(url, init);
    const response = await base(input, init);
    if (!(await asksForResponses(response))) return response;
    const answer = await askResponses(url, init);
    // This server has no Responses API: its first answer says more than "not found".
    if ([404, 405].includes(answer.status)) return response;
    if (answer.ok) refused.add(model);
    return answer;
  };
}
