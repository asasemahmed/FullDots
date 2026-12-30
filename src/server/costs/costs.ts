// Puts a price on recorded use. Nothing is stored: a price that is entered or corrected later also counts
// for the days before.
import {
  costOf,
  FREE,
  type Cost,
  type DailySpend,
  type ModelIdentity,
  type ModelPrice,
  type ModelSpend,
  type ModelTokens,
} from '../../shared/costs.js';
import { usageDay, type UsageStore } from '../usage-store.js';
import type { PriceStore } from './price-store.js';

const SPEND_DAYS = 30;

export class Costs {
  constructor(
    private usage: Pick<UsageStore, 'byModel' | 'daily' | 'total'>,
    private prices: Pick<PriceStore, 'get'>,
  ) {}

  ofDot(dotId: string, now = Date.now()): { today: Cost; month: Cost } {
    const today = usageDay(now);
    return {
      today: this.since(dotId, today),
      month: this.since(dotId, `${today.slice(0, 7)}-01`),
    };
  }

  /** What a Dot cost in the last days, today with them. */
  lastDays(dotId: string, days: number, now = Date.now()): Cost {
    return this.since(dotId, usageDay(now - (days - 1) * 86_400_000));
  }

  /** Every model used in the last 30 days, the most used first. */
  models(now = Date.now()): ModelSpend[] {
    const first = usageDay(now - (SPEND_DAYS - 1) * 86_400_000);
    return this.usage
      .byModel(first)
      .map(({ input, cachedInput, output, ...model }) => {
        const tokens = { input, cachedInput, output };
        const price = this.priceOf(model);
        return {
          ...model,
          tokens,
          price: this.prices.get(model.providerId, model.model),
          cost: price && costOf(tokens, price),
        };
      })
      .sort(
        (a, b) =>
          b.tokens.input + b.tokens.output - a.tokens.input - a.tokens.output,
      );
  }

  /** The last 30 days, for each Dot, day and model apart. */
  daily(now = Date.now()): DailySpend[] {
    const first = usageDay(now - (SPEND_DAYS - 1) * 86_400_000);
    return this.usage.daily(first).map((used) => {
      const price = this.priceOf(used);
      return { ...used, cost: price && costOf(used, price) };
    });
  }

  /** US dollars for the part with a price, and what has none. */
  priced(used: readonly ModelTokens[]): {
    amount: number;
    tokens: number;
    unpriced: string[];
  } {
    const result = { amount: 0, tokens: 0, unpriced: [] as string[] };
    for (const one of used) {
      const price = this.priceOf(one);
      if (!price) {
        result.unpriced.push(one.model);
        continue;
      }
      result.amount += costOf(one, price);
      result.tokens += one.input + one.output;
    }
    return result;
  }

  private priceOf(model: ModelIdentity): ModelPrice | null {
    return (
      this.prices.get(model.providerId, model.model) ??
      (model.local ? FREE : null)
    );
  }

  private since(dotId: string, day: string): Cost {
    const total = this.usage.total(dotId, day);
    const { amount, tokens } = this.priced(this.usage.byModel(day, dotId));
    const unpricedTokens = Math.max(0, total.tokens - tokens);
    const { unreportedTurns } = total;
    return {
      amount: tokens || (!unpricedTokens && !unreportedTurns) ? amount : null,
      unpricedTokens,
      unreportedTurns,
    };
  }
}
