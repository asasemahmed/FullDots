import type { AbstractAgent, Message } from '@ag-ui/client';
import { EventType, type RunAgentInput } from '@ag-ui/core';
import { randomUUID } from 'node:crypto';
import type { TurnMetadata } from '../shared/types.js';
import { replyAsMarkdown } from '../shared/reply-parts/as-text.js';
import { voiceReceiptMessagePrefix } from '../shared/voice-receipt.js';
import type { SqliteAgentRunner } from './sqlite-runner.js';

const textsOf = (messages: Message[]): string[] =>
  messages.flatMap(({ role, content }) =>
    role === 'assistant' && typeof content === 'string' && content.trim()
      ? [content]
      : [],
  );
const hasText = (messages: Message[]) => textsOf(messages).length > 0;

/** What the Dot said last in this turn, with a text in place of a drawing. A turn that ends with a tool said it before that. */
export function currentTurnText(messages: Message[], error?: Error): string {
  if (error) throw error;
  const said = textsOf(messages);
  if (!said.length)
    throw new Error('The current compute turn returned no assistant response.');
  return replyAsMarkdown(said.at(-1)!);
}

/** What a Dot said last in a conversation since the message with this `ref`; an empty text for nothing. */
export function lastReplySince(messages: Message[], ref: string): string {
  const asked = messages.findLastIndex(
    (message) =>
      message.role === 'user' &&
      (message as { metadata?: Partial<TurnMetadata> }).metadata?.ref === ref,
  );
  const said = asked < 0 ? [] : textsOf(messages.slice(asked));
  return said.length ? replyAsMarkdown(said.at(-1)!) : '';
}

/** The owner stopped the turn before the Dot had said anything. It is over, and nothing starts it again. */
export class TurnStoppedError extends Error {
  constructor() {
    super('The owner stopped this turn.');
    this.name = 'TurnStoppedError';
  }
}

// Runs one server-side turn (voice compute, call receipts, scheduled tasks) in
// process, through the same runner that persists browser chat turns.
export function runThreadTurn(
  runner: SqliteAgentRunner,
  agent: AbstractAgent,
  threadId: string,
  prompt: string,
  signal: AbortSignal,
  metadata?: TurnMetadata | Record<string, unknown>,
): Promise<string> {
  signal.throwIfAborted();
  const history = runner.getThreadMessages(threadId);
  const message = {
    id: `${metadata?.opendotsSource === 'voice_receipt' ? voiceReceiptMessagePrefix : ''}${randomUUID()}`,
    role: 'user',
    content: prompt,
    ...(metadata ? { metadata } : {}),
  } as Message;
  const messages = [...history, message];
  const known = new Set(messages.map((item) => item.id));
  agent.setMessages(messages);
  agent.threadId = threadId;
  const input: RunAgentInput = {
    threadId,
    runId: randomUUID(),
    messages,
    tools: [],
    context: [],
    state: {},
    forwardedProps: {},
  };
  return new Promise<string>((resolve, reject) => {
    let runError: Error | undefined;
    let stopped = false;
    const stop = () => void runner.stop({ threadId, runId: input.runId });
    signal.addEventListener('abort', stop, { once: true });
    const unsubscribe = runner.onRunFinished(({ runId, status }) => {
      if (runId === input.runId) stopped = status === 'stopped';
    });
    const done = () => {
      signal.removeEventListener('abort', stop);
      unsubscribe();
    };
    const end = () => {
      done();
      try {
        signal.throwIfAborted();
        const said = agent.messages.filter((item) => !known.has(item.id));
        if (stopped && !hasText(said)) throw new TurnStoppedError();
        resolve(currentTurnText(said, runError));
      } catch (error) {
        reject(error);
      }
    };
    try {
      runner.run({ threadId, agent, input }).subscribe({
        next: (event) => {
          if (event.type === EventType.RUN_ERROR)
            runError = new Error(
              (event as { message?: string }).message ?? 'The turn failed.',
            );
        },
        error: (error: unknown) => {
          done();
          reject(error);
        },
        // The runner says how the run ended right after this.
        complete: () => queueMicrotask(end),
      });
    } catch (error) {
      done();
      reject(error);
    }
  });
}
