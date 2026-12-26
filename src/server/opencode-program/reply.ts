// What the model said in OpenCode's program, as Chat Completions would have sent it.
import { randomUUID } from 'node:crypto';
import type { ProgramCall, ReplyEvent } from './session.js';

type Ending = Extract<ReplyEvent, { type: 'end' }>;

const FINISH: Partial<Record<Ending['reason'], string>> = {
  max_tokens: 'length',
  refusal: 'content_filter',
};

const usageOf = ({ usage }: Ending) =>
  usage && {
    prompt_tokens: usage.inputTokens,
    completion_tokens: usage.outputTokens,
    total_tokens: usage.totalTokens,
    prompt_tokens_details: { cached_tokens: usage.cachedReadTokens ?? 0 },
    completion_tokens_details: { reasoning_tokens: usage.thoughtTokens ?? 0 },
  };

const toCalls = (calls: ProgramCall[]) =>
  calls.map(({ id, name, args }) => ({
    id,
    type: 'function' as const,
    function: { name, arguments: JSON.stringify(args) },
  }));

const headOf = (model: string) => ({
  id: `chatcmpl-${randomUUID()}`,
  created: Math.floor(Date.now() / 1000),
  model,
});

/** The chunks of a streamed reply. An error in its middle becomes the last of them. */
export async function* toChunks(
  events: AsyncIterable<ReplyEvent>,
  model: string,
): AsyncGenerator<object> {
  const head = { ...headOf(model), object: 'chat.completion.chunk' };
  const chunk = (delta: object, finish: string | null = null) => ({
    ...head,
    choices: [{ index: 0, delta, finish_reason: finish }],
  });
  try {
    for await (const event of events)
      if (event.type === 'calls') {
        const calls = toCalls(event.calls);
        yield chunk({
          tool_calls: calls.map((call, index) => ({ index, ...call })),
        });
        yield chunk({}, 'tool_calls');
      } else if (event.type === 'end') {
        yield chunk({}, FINISH[event.reason] ?? 'stop');
        yield { ...head, choices: [], usage: usageOf(event) };
      } else
        yield chunk(
          event.type === 'text'
            ? { content: event.text }
            : { reasoning_content: event.text },
        );
  } catch (error) {
    yield {
      error: {
        message: error instanceof Error ? error.message : 'OpenCode stopped.',
        type: 'server_error',
        code: null,
      },
    };
  }
}

/** A whole reply, for a request without `stream`. */
export async function toCompletion(
  events: AsyncIterable<ReplyEvent>,
  model: string,
) {
  let content = '';
  let finish = 'stop';
  let calls: ProgramCall[] = [];
  let usage: ReturnType<typeof usageOf>;
  for await (const event of events)
    if (event.type === 'text') content += event.text;
    else if (event.type === 'calls') {
      calls = event.calls;
      finish = 'tool_calls';
    } else if (event.type === 'end') {
      finish = FINISH[event.reason] ?? 'stop';
      usage = usageOf(event);
    }
  return {
    ...headOf(model),
    object: 'chat.completion',
    choices: [
      {
        index: 0,
        message: {
          role: 'assistant',
          content: content || null,
          ...(calls.length ? { tool_calls: toCalls(calls) } : {}),
        },
        finish_reason: finish,
      },
    ],
    usage,
  };
}
