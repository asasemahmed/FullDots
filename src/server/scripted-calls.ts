// Tool calls that FullDots asks for itself, in place of the model: steps known by heart and actions the
// owner has signed. To the chat loop they look like any other reply of the model, so the approval gate,
// the rules, the activity log and the stored chat treat them the same way.
import type { AdapterYieldChunk, AnyTextAdapter } from '@tanstack/ai';
import { EventType } from '@ag-ui/core';
import { randomUUID } from 'node:crypto';

export type ChatOptions = Parameters<AnyTextAdapter['chatStream']>[0];

export interface ScriptedCall {
  tool: string;
  args: unknown;
  /** Made up when left out. */
  id?: string;
}

export const newCallId = () => `call_${randomUUID().replaceAll('-', '')}`;

/** The same model with another way to answer. */
export function answeringWith<Adapter extends AnyTextAdapter>(
  model: Adapter,
  chatStream: (options: ChatOptions) => AsyncIterable<AdapterYieldChunk>,
): Adapter {
  return Object.assign(Object.create(model) as Adapter, { chatStream });
}

/** What a model sends when it asks for these calls in one reply. */
export function* askFor(
  calls: readonly ScriptedCall[],
  { model, runId = randomUUID(), threadId = randomUUID() }: ChatOptions,
): Generator<AdapterYieldChunk> {
  const about = () => ({ model, timestamp: Date.now() });
  const parentMessageId = randomUUID();
  yield { type: EventType.RUN_STARTED, runId, threadId, ...about() };
  for (const [index, { tool, args, id }] of calls.entries()) {
    const toolCallId = id ?? newCallId();
    const text = JSON.stringify(args);
    yield {
      type: EventType.TOOL_CALL_START,
      toolCallId,
      toolCallName: tool,
      parentMessageId,
      index,
      ...about(),
    };
    yield {
      type: EventType.TOOL_CALL_ARGS,
      toolCallId,
      delta: text,
      ...about(),
    };
    yield {
      type: EventType.TOOL_CALL_END,
      toolCallId,
      toolCallName: tool,
      args: text,
      input: args,
      ...about(),
    };
  }
  yield {
    type: EventType.RUN_FINISHED,
    runId,
    threadId,
    finishReason: 'tool_calls',
    ...about(),
  };
}
