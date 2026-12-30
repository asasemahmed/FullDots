// What a run of a task costs, and the most it may use. For the owner; Dots cannot reach it.
import { Hono } from 'hono';
import { z } from 'zod';
import type { RunCosts } from './run-costs.js';

const limitBody = z
  .object({
    limit: z
      .discriminatedUnion('unit', [
        z
          .object({
            unit: z.literal('dollars'),
            amount: z.number().min(0.01).max(10_000),
          })
          .strict(),
        z
          .object({
            unit: z.literal('tokens'),
            amount: z.number().int().min(1000).max(1_000_000_000),
          })
          .strict(),
      ])
      .nullable(),
  })
  .strict();

export function runCostRoutes(runCosts: RunCosts) {
  const app = new Hono();
  app.use('/tasks/:id/cost', async (c, next) => {
    if (!runCosts.of(c.req.param('id')))
      return c.json({ error: 'Task not found.' }, 404);
    await next();
  });
  app.get('/tasks/:id/cost', (c) => c.json(runCosts.of(c.req.param('id'))));
  app.put('/tasks/:id/cost', async (c) => {
    const body = limitBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json(
        {
          error:
            'Enter a limit from $0.01 to $10,000, or from 1,000 to 1,000,000,000 tokens.',
        },
        400,
      );
    const problem = runCosts.setLimit(c.req.param('id'), body.data.limit);
    return problem
      ? c.json({ error: problem }, 400)
      : c.json(runCosts.of(c.req.param('id')));
  });
  return app;
}
