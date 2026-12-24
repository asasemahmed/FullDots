// Ends a run with a summary before it uses more than its owner allows. It looks between two calls of the
// model, so nothing is cut off in the middle.
import { defineChatMiddleware } from '@tanstack/ai';
import {
  limitText,
  type ModelTokens,
  type RunLimit,
} from '../../shared/costs.js';
import type { TurnBudget } from '../turn-budget.js';
import type { Costs } from './costs.js';

export interface RunLimitOptions {
  limit: RunLimit;
  /** What the run has used until now. */
  used: () => ModelTokens[];
  costs: Pick<Costs, 'priced'>;
  budget: TurnBudget;
  /** A line in the history of the task. */
  note: (text: string) => void;
}

export function runLimit({
  limit,
  used,
  costs,
  budget,
  note,
}: RunLimitOptions) {
  let before = 0;
  let told = false;
  /** In the unit of the limit; a text says why it is not known. */
  const spent = (): number | string => {
    const now = used();
    if (!now.length) return 'the provider does not say what it uses';
    if (limit.unit === 'tokens')
      return now.reduce((sum, one) => sum + one.input + one.output, 0);
    const { amount, unpriced } = costs.priced(now);
    return unpriced.length ? `${unpriced.join(' and ')} has no price` : amount;
  };
  return defineChatMiddleware({
    name: 'run-limit',
    onConfig(ctx) {
      if (ctx.phase !== 'beforeModel' || !ctx.iteration || budget.wrapUp)
        return;
      const now = spent();
      if (typeof now === 'string') {
        if (!told)
          note(`The limit of ${limitText(limit)} was not checked: ${now}.`);
        told = true;
        return;
      }
      // Every call reads the whole turn again, so the next one uses about as much as the last. There has
      // to be room for it and for the summary after it.
      const last = now - before;
      before = now;
      if (now + 2 * last <= limit.amount) return;
      budget.wrapUp = 'cost';
      note(`Ended early with a summary, to stay within ${limitText(limit)}.`);
    },
  });
}
