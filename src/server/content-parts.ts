// A Mistral model that thinks sends the content of its reply as a list of parts, where every other provider
// sends a text and the thinking beside it. The model library knows only that form.
import { changeEvents } from './event-stream.js';

interface Part {
  type: string;
  text?: string;
  thinking?: Part[];
}
interface Holder {
  content?: string | null | Part[];
  reasoning_content?: string;
}
interface Completion {
  choices?: { delta?: Holder; message?: Holder }[];
}

const textOf = (parts: Part[] = []) =>
  parts.map(({ text }) => text ?? '').join('');

function join(holder: Holder | undefined) {
  if (!Array.isArray(holder?.content)) return;
  const parts = holder.content;
  const thinking = parts.map((part) => textOf(part.thinking)).join('');
  // A piece that only thinks has no content, which is not the same as an empty one.
  holder.content = textOf(parts) || null;
  if (thinking) holder.reasoning_content = thinking;
}

function joinParts(completion: Completion): Completion {
  for (const { delta, message } of completion.choices ?? []) {
    join(delta);
    join(message);
  }
  return completion;
}

/** The same reply with its content as a text. */
export async function withTextContent(response: Response): Promise<Response> {
  if (!response.ok || !response.body) return response;
  const { status, headers } = response;
  return headers.get('content-type')?.includes('event-stream')
    ? new Response(
        changeEvents(response.body, (chunk) => [
          joinParts(chunk as Completion),
        ]),
        { status, headers },
      )
    : Response.json(joinParts((await response.json()) as Completion));
}
