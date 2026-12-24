// Puts a price on recorded use. Nothing is stored: a price that is entered or corrected later also counts
// for the days before.
import {
  costOf,
  FREE,
  type Cost,
  type ModelIdentity,
  type ModelPrice,
  type ModelSpend,
} from '../../shared/costs.js';
import { usageDay, type UsageStore } from '../usage-store.js';
import type { PriceStore } from './price-store.js';

const SPEND_DAYS = 30;

export class Costs {
  constructor(
    private usage: Pick<UsageStore, 'byModel' | 'total'>,
    private prices: Pick<PriceStore, 'get'>,
  ) {}

  ofDot(dotId: string, now = Date.now()): { today: Cost; month: Cost } {
    const today = usageDay(now);
    return {
      today: this.since(dotId, today),
      month: this.since(dotId, `${today.slice(0, 7)}-01`),
    };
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

  private priceOf(model: ModelIdentity): ModelPrice | null {
    return (
      this.prices.get(model.providerId, model.model) ??
      (model.local ? FREE : null)
    );
  }

  private since(dotId: string, day: string): Cost {
    const total = this.usage.total(dotId, day);
    let amount = 0;
    let pricedTokens = 0;
    for (const used of this.usage.byModel(day, dotId)) {
      const price = this.priceOf(used);
      if (!price) continue;
      amount += costOf(used, price);
      pricedTokens += used.input + used.output;
    }
    const unpricedTokens = Math.max(0, total.tokens - pricedTokens);
    const { unreportedTurns } = total;
    return {
      amount:
        pricedTokens || (!unpricedTokens && !unreportedTurns) ? amount : null,
      unpricedTokens,
      unreportedTurns,
    };
  }
}
