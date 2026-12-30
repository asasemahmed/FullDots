// One model call that writes text. Practice uses it instead of a Dot's normal turn, so there is no tool to
// refuse: nothing it writes can send, save, buy or delete anything. The caller can give it tools to look
// things up with.
import { EventType, type BaseEvent } from '@ag-ui/core';
import {
  BuiltInAgent,
  convertInputToTanStackAI,
  type ToolDefinition,
} from '@copilotkit/runtime/v2';
import { chat, maxIterations } from '@tanstack/ai';
import { randomUUID } from 'node:crypto';
import { identityOf, TurnUsage } from './costs/turn-usage.js';
import type { ModelProviderRegistry } from './model-providers.js';
import { tanstackTools } from './tanstack-tools.js';
import type { ModelTokens } from '../shared/costs.js';
import type { Dot, DotModels } from '../shared/types.js';

export interface WriteRequest {
  dot: Pick<Dot, 'id'> & DotModels;
  system: string;
  prompt: string;
  signal: AbortSignal;
  /** Without them it can only write. */
  tools?: ToolDefinition[];
  maxSteps?: number;
}
export type Writer = (request: WriteRequest) => Promise<string>;

export function textWriter(deps: {
  models: ModelProviderRegistry;
  maxTokens: number;
  usage?: (dotId: string, used: ModelTokens[]) => void;
}): Writer {
  return ({ dot, system, prompt, signal, tools = [], maxSteps = 1 }) => {
    signal.throwIfAborted();
    const { resolved, answering } = deps.models.forDot(dot);
    const usage = new TurnUsage(
      () => identityOf(answering()),
      (used) => deps.usage?.(dot.id, used),
    );
    const agent = new BuiltInAgent({
      type: 'tanstack',
      factory: (ctx) =>
        chat({
          adapter: deps.models.adapterFor(resolved),
          promptCache: 'none',
          messages: convertInputToTanStackAI(ctx.input).messages,
          systemPrompts: [system],
          abortController: ctx.abortController,
          threadId: ctx.input.threadId,
          runId: ctx.input.runId,
          modelOptions: { [resolved.maxTokensKey]: deps.maxTokens },
          agentLoopStrategy: maxIterations(maxSteps),
          tools: tanstackTools(tools),
          middleware: [usage.middleware],
        }),
    });
    return new Promise<string>((resolve, reject) => {
      let text = '';
      let failure: Error | undefined;
      let finished = false;
      const stop = () => agent.abortRun();
      const finish = (error?: unknown) => {
        signal.removeEventListener('abort', stop);
        // Also for one that failed or was stopped: its calls until then cost something.
        usage.end(finished);
        if (signal.aborted) reject(signal.reason);
        else if (error ?? failure) {
          const message =
            (error ?? failure) instanceof Error
              ? ((error ?? failure) as Error).message
              : 'The model could not be reached.';
          // A provider's error body can echo the key it was sent.
          reject(new Error(deps.models.redact(message)));
        } else resolve(text.trim());
      };
      signal.addEventListener('abort', stop, { once: true });
      agent
        .run({
          threadId: randomUUID(),
          runId: randomUUID(),
          messages: [{ id: randomUUID(), role: 'user', content: prompt }],
          tools: [],
          context: [],
          state: {},
          forwardedProps: {},
        })
        .subscribe({
          next: (event: BaseEvent) => {
            if (
              event.type === EventType.TEXT_MESSAGE_CONTENT ||
              event.type === EventType.TEXT_MESSAGE_CHUNK
            )
              text += String((event as { delta?: unknown }).delta ?? '');
            // What it says before it looks something up is not the answer.
            else if (event.type === EventType.TOOL_CALL_START) text = '';
            else if (event.type === EventType.RUN_ERROR)
              failure = new Error(
                String(
                  (event as { message?: unknown }).message ??
                    'The model call failed.',
                ),
              );
            else if (event.type === EventType.RUN_FINISHED) finished = true;
          },
          error: finish,
          complete: () => finish(),
        });
    });
  };
}
