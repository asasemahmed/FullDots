// The arithmetic of the Usage page: which days, and what adds up to what.
import { costText, type Cost, type DailySpend } from '../../shared/costs';
import type { DotSpend } from '../../shared/types';

export type Breakdown = 'dot' | 'model' | 'day';

export interface UsageSum {
  key: string;
  /** Of a model: what to call it. */
  name?: string;
  input: number;
  /** The input of known models, and the part of it the provider had cached. */
  measured: number;
  cached: number;
  output: number;
  tokens: number;
  turns: number;
  cost: Cost;
}

/** Tokens from before FullDots kept which model used them. */
export const OLDER_MODELS = 'older';

/** The last `count` UTC days, the oldest first. */
export const lastDays = (count: number, now = Date.now()): string[] =>
  Array.from({ length: count }, (_, index) =>
    new Date(now - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );

const none = (key: string): UsageSum => ({
  key,
  input: 0,
  measured: 0,
  cached: 0,
  output: 0,
  tokens: 0,
  turns: 0,
  cost: { amount: null, unpricedTokens: 0, unreportedTurns: 0 },
});

/**
 * Adds up what was used, by day, Dot or model. The totals of a day hold every token; which model used
 * them is known only since FullDots keeps it, so tokens without a price stay counted as such.
 */
export function sumUsage(
  dots: DotSpend[],
  daily: DailySpend[],
  days: string[],
  by: Breakdown | 'all',
): UsageSum[] {
  const shown = new Set(days);
  const sums = new Map<string, UsageSum>();
  const at = (key: string) => {
    if (!sums.has(key)) sums.set(key, none(key));
    return sums.get(key)!;
  };
  if (by === 'all') at('all');
  if (by === 'day') days.forEach(at);
  const known = new Set(dots.map((dot) => dot.dotId));
  for (const dot of dots)
    for (const used of dot.days) {
      if (!shown.has(used.day)) continue;
      const sum = at(
        by === 'model'
          ? OLDER_MODELS
          : by === 'dot'
            ? dot.dotId
            : by === 'day'
              ? used.day
              : 'all',
      );
      const tokens = used.inputTokens + used.outputTokens;
      sum.input += used.inputTokens;
      sum.output += used.outputTokens;
      sum.tokens += tokens;
      sum.turns += used.turns;
      sum.cost.unpricedTokens += tokens;
      sum.cost.unreportedTurns += used.unreportedTurns;
    }
  // The newest day last: a provider that was renamed goes by its new name.
  for (const used of [...daily].sort((a, b) => a.day.localeCompare(b.day))) {
    if (!shown.has(used.day) || !known.has(used.dotId)) continue;
    const sum = at(
      by === 'model'
        ? `${used.providerId} ${used.model}`
        : by === 'dot'
          ? used.dotId
          : by === 'day'
            ? used.day
            : 'all',
    );
    const tokens = used.input + used.output;
    sum.measured += used.input;
    sum.cached += used.cachedInput;
    if (by === 'model') {
      sum.name = `${used.providerName} · ${used.model}`;
      sum.input += used.input;
      sum.output += used.output;
      sum.tokens += tokens;
      sum.cost.unpricedTokens += tokens;
      const older = at(OLDER_MODELS);
      older.input = Math.max(0, older.input - used.input);
      older.output = Math.max(0, older.output - used.output);
      older.tokens = older.input + older.output;
      older.cost.unpricedTokens = older.tokens;
    }
    if (used.cost === null) continue;
    sum.cost.amount = (sum.cost.amount ?? 0) + used.cost;
    sum.cost.unpricedTokens = Math.max(0, sum.cost.unpricedTokens - tokens);
  }
  const older = sums.get(OLDER_MODELS);
  sums.delete(OLDER_MODELS);
  const list = [...sums.values()];
  if (by !== 'day') list.sort((a, b) => b.tokens - a.tokens);
  // Last, since it is no model. Turns are counted by day only.
  if (older?.tokens)
    list.push({
      ...older,
      turns: 0,
      cost: { ...older.cost, unreportedTurns: 0 },
    });
  return list;
}

/** Dollars in the words the rest of the app uses; nothing used is no cost. */
export const sumCostText = (sum: UsageSum): string =>
  sum.tokens || sum.cost.unreportedTurns ? costText(sum.cost) : 'no cost';
