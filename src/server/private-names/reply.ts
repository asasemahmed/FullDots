// Puts the real names back into the reply of a model, while it is being written.
import type { StandIns } from '../../shared/private-names.js';
import { changeEvents } from '../event-stream.js';

interface ToolCall {
  index?: number;
  function?: { arguments?: string };
}
interface Holder {
  content?: string | null;
  reasoning_content?: string;
  reasoning?: string;
  reasoning_text?: string;
  tool_calls?: ToolCall[];
}
interface Choice {
  index?: number;
  delta?: Holder;
  message?: Holder;
  finish_reason?: string | null;
}
interface Completion {
  choices?: Choice[];
  usage?: unknown;
}

const TEXTS = [
  'reasoning_content',
  'reasoning',
  'reasoning_text',
  'content',
] as const;

/** One text of a reply that arrives in pieces: the answer, the thinking or the arguments of a call. */
interface Piece {
  /** Tells it from the other texts of the reply. */
  key: string;
  text: string;
  json: boolean;
  put: (text: string) => void;
  /** An event with nothing but this text. */
  alone: (text: string) => Choice;
}

function piecesOf({ index = 0, delta = {} }: Choice): Piece[] {
  const texts = TEXTS.flatMap((field): Piece[] => {
    const text = delta[field];
    return typeof text === 'string'
      ? [
          {
            key: `${index}:${field}`,
            text,
            json: false,
            put: (value) => (delta[field] = value),
            alone: (value) => ({ index, delta: { [field]: value } }),
          },
        ]
      : [];
  });
  const calls = (delta.tool_calls ?? []).flatMap((call, position): Piece[] => {
    const text = call.function?.arguments;
    const at = call.index ?? position;
    return typeof text === 'string'
      ? [
          {
            key: `${index}:call:${at}`,
            text,
            json: true,
            put: (value) => (call.function!.arguments = value),
            alone: (value) => ({
              index,
              delta: {
                tool_calls: [{ index: at, function: { arguments: value } }],
              },
            }),
          },
        ]
      : [];
  });
  return [...texts, ...calls];
}

/** A stand-in can be cut in two between events, so the end of a text waits until it is clear. */
class RestoredStream {
  private readonly held = new Map<string, { piece: Piece; text: string }>();
  /** Whether the text is inside a drawing, by the key of its piece, and the end of what went out. */
  private readonly fences = new Map<
    string,
    { drawing: boolean; tail: string }
  >();
  private last: Completion = {};

  constructor(private readonly standIns: StandIns) {}

  change(completion: Completion): Completion[] {
    this.last = completion;
    const events: Completion[] = [];
    for (const choice of completion.choices ?? []) {
      const pieces = piecesOf(choice);
      const now = new Set(pieces.map(({ key }) => key));
      // The model went on with something else, so what waits there is complete.
      if (now.size || choice.finish_reason)
        events.push(
          ...this.release(
            (key) => key.startsWith(`${choice.index ?? 0}:`) && !now.has(key),
          ),
        );
      for (const piece of pieces) {
        const text = (this.held.get(piece.key)?.text ?? '') + piece.text;
        const end = choice.finish_reason
          ? text.length
          : this.standIns.unfinishedAt(text);
        piece.put(this.restore(text.slice(0, end), piece));
        if (end < text.length)
          this.held.set(piece.key, { piece, text: text.slice(end) });
        else this.held.delete(piece.key);
      }
    }
    return [...events, completion];
  }

  /** A drawing keeps its texts in quotes, as JSON does, and a name can hold a quote. */
  restore(text: string, { key, json }: Piece): string {
    if (json) return this.standIns.restore(text, { json });
    return text
      .split(/(?=```|~~~)/)
      .map((part) => {
        const { tail = '', drawing = false } = this.fences.get(key) ?? {};
        const seen = tail + part;
        const at = Math.max(seen.lastIndexOf('```'), seen.lastIndexOf('~~~'));
        const now = {
          drawing:
            at < 0 ? drawing : /^(`+|~+)[ \t]*openui/i.test(seen.slice(at)),
          // The marks and the word behind them can arrive in pieces.
          tail:
            at < 0 || seen.includes('\n', at) ? seen.slice(-2) : seen.slice(at),
        };
        this.fences.set(key, now);
        return this.standIns.restore(part, { json: now.drawing });
      })
      .join('');
  }

  /** What still waits, each as an event of its own. */
  release(which: (key: string) => boolean = () => true): Completion[] {
    const form = { ...this.last };
    delete form.usage;
    return [...this.held].flatMap(([key, { piece, text }]) => {
      if (!which(key)) return [];
      this.held.delete(key);
      const choice = piece.alone(this.restore(text, piece));
      return [{ ...form, choices: [{ ...choice, finish_reason: null }] }];
    });
  }
}

/** The same reply with the real names in it. */
export async function withRealNames(
  response: Response,
  standIns: StandIns,
): Promise<Response> {
  if (!response.ok || !response.body) return response;
  const { status, headers } = response;
  if (headers.get('content-type')?.includes('event-stream')) {
    const stream = new RestoredStream(standIns);
    return new Response(
      changeEvents(
        response.body,
        (event) => stream.change(event as Completion),
        () => stream.release(),
      ),
      { status, headers },
    );
  }
  const completion = (await response.json()) as Completion;
  const whole = new RestoredStream(standIns);
  for (const { index, message } of completion.choices ?? [])
    for (const piece of piecesOf({ index, delta: message }))
      piece.put(whole.restore(piece.text, piece));
  return Response.json(completion);
}
