import type { Message } from '@ag-ui/core';

const retryOf = ({ role, metadata }: Message & { metadata?: unknown }) =>
  role === 'user'
    ? (metadata as { retryOf?: unknown } | undefined)?.retryOf
    : undefined;

/**
 * Leaves out what the owner rejected with Retry: the question and its earlier answer. With them in view,
 * a model tends to give the same answer again. An answer that used tools stays: the Dot has to know what
 * it did.
 */
export function withoutRetried(messages: Message[]): Message[] {
  const kept: Message[] = [];
  for (const message of messages) {
    const original = retryOf(message);
    const start =
      original === undefined
        ? -1
        : kept.findLastIndex(
            (item) => item.id === original || retryOf(item) === original,
          );
    if (
      start >= 0 &&
      kept
        .slice(start + 1)
        .every(
          (item) =>
            item.role === 'reasoning' ||
            (item.role === 'assistant' && !item.toolCalls?.length),
        )
    )
      kept.length = start;
    kept.push(message);
  }
  return kept;
}
