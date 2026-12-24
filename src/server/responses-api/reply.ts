// A reply of the Responses API, as Chat Completions would have sent it.
import type { Reasoning, ReasoningItem } from './reasoning.js';
import type { ChatToolCall } from './request.js';

interface FunctionCall {
  type: 'function_call';
  call_id: string;
  name: string;
  arguments?: string;
}
interface Message {
  type: 'message';
  content: { type: string; text?: string; refusal?: string }[];
}
type OutputItem = FunctionCall | Message | ReasoningItem;
interface Reply {
  id: string;
  model: string;
  created_at: number;
  output: OutputItem[];
  incomplete_details?: { reason?: string } | null;
  error?: { code?: string; message?: string } | null;
  usage?: {
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    input_tokens_details?: { cached_tokens?: number };
    output_tokens_details?: { reasoning_tokens?: number };
  } | null;
}
/** The events that matter here. A reply has more of them, such as the end of each part. */
type ReplyEvent =
  | { type: 'response.created'; response: Reply }
  | {
      type: 'response.output_text.delta' | 'response.refusal.delta';
      delta: string;
    }
  | {
      type: 'response.output_item.added' | 'response.output_item.done';
      output_index: number;
      item: OutputItem;
    }
  | {
      type: 'response.function_call_arguments.delta';
      output_index: number;
      delta: string;
    }
  | {
      type: 'response.completed' | 'response.incomplete' | 'response.failed';
      response: Reply;
    }
  | { type: 'error'; code?: string | null; message: string };

const usageOf = ({ usage }: Reply) =>
  usage && {
    prompt_tokens: usage.input_tokens,
    completion_tokens: usage.output_tokens,
    total_tokens: usage.total_tokens,
    prompt_tokens_details: {
      cached_tokens: usage.input_tokens_details?.cached_tokens ?? 0,
    },
    completion_tokens_details: {
      reasoning_tokens: usage.output_tokens_details?.reasoning_tokens ?? 0,
    },
  };

function finishOf(reply: Reply, calledTools: boolean): string {
  const reason = reply.incomplete_details?.reason;
  if (reason === 'max_output_tokens') return 'length';
  if (reason === 'content_filter') return 'content_filter';
  return calledTools ? 'tool_calls' : 'stop';
}

const errorOf = (error: { code?: string | null; message?: string } | null) => ({
  error: {
    message: error?.message ?? 'The model stopped with an error.',
    type: 'server_error',
    code: error?.code ?? null,
  },
});

/** Notes what the model thought before each call, in the order of its output. */
class ThoughtsBeforeCalls {
  private pending: ReasoningItem[] = [];

  constructor(private readonly reasoning: Reasoning) {}

  add(item: OutputItem) {
    if (item.type === 'reasoning' && item.encrypted_content)
      this.pending.push(item);
    if (item.type === 'function_call') {
      this.reasoning.keep(item.call_id, this.pending);
      this.pending = [];
    }
  }
}

/** A whole reply, for a request without `stream`. */
export function toCompletion(reply: Reply, reasoning: Reasoning) {
  if (reply.error) return errorOf(reply.error);
  const thoughts = new ThoughtsBeforeCalls(reasoning);
  let content = '';
  const calls: (ChatToolCall & { type: 'function' })[] = [];
  for (const item of reply.output) {
    thoughts.add(item);
    if (item.type === 'message')
      content += item.content
        .map(({ text, refusal }) => text ?? refusal ?? '')
        .join('');
    if (item.type === 'function_call')
      calls.push({
        id: item.call_id,
        type: 'function',
        function: { name: item.name, arguments: item.arguments ?? '' },
      });
  }
  return {
    id: reply.id,
    object: 'chat.completion',
    created: reply.created_at,
    model: reply.model,
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content: content || null,
          ...(calls.length ? { tool_calls: calls } : {}),
        },
        finish_reason: finishOf(reply, calls.length > 0),
      },
    ],
    usage: usageOf(reply),
  };
}

/** Turns the events of one streamed reply into the chunks of a streamed completion. */
export class ChunkWriter {
  private readonly thoughts: ThoughtsBeforeCalls;
  /** Place of a call in the reply, to its place among the calls and whether its arguments came. */
  private readonly calls = new Map<
    number,
    { index: number; written: boolean }
  >();
  private head = { id: '', created: 0, model: '' };

  constructor(reasoning: Reasoning) {
    this.thoughts = new ThoughtsBeforeCalls(reasoning);
  }

  /** The chunks for one event; most events need none. */
  write(event: ReplyEvent): unknown[] {
    switch (event.type) {
      case 'response.created': {
        const { id, created_at: created, model } = event.response;
        this.head = { id, created, model };
        return [];
      }
      case 'response.output_text.delta':
      case 'response.refusal.delta':
        return [this.chunk({ content: event.delta })];
      case 'response.output_item.added':
        return event.item.type === 'function_call'
          ? [this.beginCall(event.output_index, event.item)]
          : [];
      case 'response.function_call_arguments.delta':
        return this.callArguments(event.output_index, event.delta);
      case 'response.output_item.done':
        this.thoughts.add(event.item);
        // Some servers send the arguments only here.
        return event.item.type === 'function_call' &&
          !this.calls.get(event.output_index)?.written
          ? this.callArguments(event.output_index, event.item.arguments ?? '')
          : [];
      case 'response.completed':
      case 'response.incomplete':
        return this.end(event.response);
      case 'response.failed':
        return [errorOf(event.response.error ?? null)];
      case 'error':
        return [errorOf(event)];
      default:
        return [];
    }
  }

  private chunk(delta: unknown, finish: string | null = null) {
    return {
      ...this.head,
      object: 'chat.completion.chunk',
      choices: [{ index: 0, delta, finish_reason: finish }],
    };
  }

  private beginCall(place: number, item: FunctionCall) {
    const index = this.calls.size;
    this.calls.set(place, { index, written: false });
    return this.chunk({
      tool_calls: [
        {
          index,
          id: item.call_id,
          type: 'function',
          function: { name: item.name, arguments: '' },
        },
      ],
    });
  }

  private callArguments(place: number, text: string): unknown[] {
    const call = this.calls.get(place);
    if (!call || !text) return [];
    call.written = true;
    return [
      this.chunk({
        tool_calls: [{ index: call.index, function: { arguments: text } }],
      }),
    ];
  }

  private end(reply: Reply): unknown[] {
    return [
      this.chunk({}, finishOf(reply, this.calls.size > 0)),
      {
        ...this.head,
        object: 'chat.completion.chunk',
        choices: [],
        usage: usageOf(reply),
      },
    ];
  }
}

/** The body of a streamed reply, as the body of a streamed completion. */
export function toCompletionStream(
  body: ReadableStream<Uint8Array>,
  reasoning: Reasoning,
): ReadableStream<Uint8Array> {
  const writer = new ChunkWriter(reasoning);
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let rest = '';
  const translate = (
    text: string,
    out: TransformStreamDefaultController<Uint8Array>,
  ) => {
    const lines = (rest + text).split('\n');
    rest = lines.pop()!;
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (!data.startsWith('{')) continue;
      for (const chunk of writer.write(JSON.parse(data) as ReplyEvent))
        out.enqueue(encoder.encode(`data: ${JSON.stringify(chunk)}\n\n`));
    }
  };
  return body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform: (bytes, out) =>
        translate(decoder.decode(bytes, { stream: true }), out),
      flush: (out) => {
        translate(`${decoder.decode()}\n`, out);
        out.enqueue(encoder.encode('data: [DONE]\n\n'));
      },
    }),
  );
}
