import { Hono, type Context } from 'hono';
import { z } from 'zod';
import type { DotSpend } from '../shared/types.js';
import type { WorkspaceStore } from './workspace.js';

const dollars = z.number().min(0).max(100_000);
const priceBody = z
  .object({
    providerId: z.string().min(1).max(100),
    model: z.string().min(1).max(300),
    price: z
      .object({
        input: dollars,
        cachedInput: dollars.nullable(),
        output: dollars,
      })
      .strict()
      .nullable(),
  })
  .strict();
const budgetBody = z
  .object({
    dailyTokens: z.number().int().min(1000).max(1_000_000_000).nullable(),
  })
  .strict();
const readBody = (c: Context): Promise<unknown> =>
  c.req.json().catch(() => null);

/** Usage per Dot with what it cost, the owner's prices, and the optional daily token budget. */
export function usageRoutes(deps: {
  workspace: WorkspaceStore;
  warnAt: number;
}) {
  const app = new Hono();
  const { usage, costs, prices } = deps.workspace;
  const spendOf = (dotId: string): DotSpend => ({
    ...usage.summary(dotId),
    cost: costs.ofDot(dotId),
  });
  app.get('/usage', (c) =>
    c.json({
      warnAt: deps.warnAt,
      dots: deps.workspace.dots().map((dot) => spendOf(dot.id)),
      models: costs.models(),
      daily: costs.daily(),
    }),
  );
  app.put('/usage/prices', async (c) => {
    const parsed = priceBody.safeParse(await readBody(c));
    if (!parsed.success)
      return c.json(
        {
          error:
            'Enter the prices for input and output in US dollars per million tokens, from 0 to 100,000.',
        },
        400,
      );
    const { providerId, model, price } = parsed.data;
    prices.set(providerId, model, price);
    return c.json({ ok: true });
  });
  app.put('/usage/:dotId/budget', async (c) => {
    const dotId = c.req.param('dotId');
    if (!deps.workspace.dot(dotId))
      return c.json({ error: 'Dot not found.' }, 404);
    const parsed = budgetBody.safeParse(await readBody(c));
    if (!parsed.success)
      return c.json(
        {
          error:
            'Enter a daily budget between 1,000 and 1,000,000,000 tokens, or none.',
        },
        400,
      );
    usage.setBudget(dotId, parsed.data.dailyTokens);
    return c.json(spendOf(dotId));
  });
  return app;
}
