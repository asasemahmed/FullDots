// Notices a Dot that goes in circles: the same call, with the same input and the same answer, again and
// again. The Dot is told once and can try another way. If it goes on, the turn ends early with a
// summary (see turn-budget.ts) instead of using up every step it has.
import { createHash } from 'node:crypto';
import { defineChatMiddleware } from '@tanstack/ai';
import type { TurnBudget } from './turn-budget.js';

/** The same call with the same answer this many times: the Dot is told. */
export const TELL_AT = 3;
/** And this many times, once it has been told: the turn ends. */
export const STOP_AT = 5;
/** A call that worked and took this long was waiting for something, for example a build. */
const WAITED_MS = 10_000;

/**
 * Calls that are repeated for a reason. Their answer does not show what they changed (a key, a
 * scroll, a click on the desktop), or they ask how far something is.
 */
const REPEATABLE =
  /^(desktop_.*|computer_(key|scroll|screenshot)|docker_status)$/;

/** Differs in every answer and says nothing about whether the Dot got further. */
const VOLATILE = new Set([
  'snapshotId',
  'capturedAt',
  'duration',
  'durationMs',
]);

/** The same text for the same value, whatever the order of its keys. */
function stable(value: unknown): string {
  return (
    JSON.stringify(value, (key, item: unknown) =>
      VOLATILE.has(key)
        ? undefined
        : item && typeof item === 'object' && !Array.isArray(item)
          ? Object.fromEntries(
              Object.entries(item).sort(([a], [b]) => (a < b ? -1 : 1)),
            )
          : item,
    ) ?? ''
  );
}
function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

const tell = (tool: string) =>
  `You have called ${tool} ${TELL_AT} times with the same input and got the same answer each time. Doing it again will not change anything. Try a different way. If you are waiting for something, or there is no other way, stop using tools and tell the user what you found and what blocks you.`;

export function loopGuard(budget: TurnBudget) {
  const counts = new Map<string, number>();
  /** Calls the Dot has been told about. */
  const told = new Set<string>();
  /** To be said before the next model step: the call and its tool. */
  const pending = new Map<string, string>();
  return defineChatMiddleware({
    name: 'loop-guard',
    onAfterToolCall(_ctx, info) {
      if (budget.wrapUp || REPEATABLE.test(info.toolName)) return;
      if (info.ok && info.duration >= WAITED_MS) return;
      const answer = info.ok
        ? info.result
        : {
            error:
              info.error instanceof Error ? info.error.message : info.error,
          };
      const call = createHash('sha256')
        .update(
          stable([
            info.toolName,
            parsed(info.toolCall.function.arguments),
            answer,
          ]),
        )
        .digest('hex');
      const count = (counts.get(call) ?? 0) + 1;
      counts.set(call, count);
      if (told.has(call)) {
        if (count >= STOP_AT) budget.wrapUp = 'circles';
      } else if (count >= TELL_AT) pending.set(call, info.toolName);
    },
    onConfig(ctx, config) {
      if (ctx.phase !== 'beforeModel' || budget.wrapUp || !pending.size) return;
      const tools = new Set(pending.values());
      for (const call of pending.keys()) told.add(call);
      pending.clear();
      return {
        systemPrompts: [...config.systemPrompts, ...[...tools].map(tell)],
      };
    },
  });
}
