import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { SigningError, type SigningService } from './service.js';

const ids = z
  .object({ ids: z.array(z.string().min(1).max(100)).min(1).max(200) })
  .strict();
const changes = z
  .object({
    changes: z
      .array(
        z
          .object({
            path: z.string().max(1000),
            value: z.string().max(200_000),
          })
          .strict(),
      )
      .min(1)
      .max(200),
  })
  .strict();

/** What the owner does with held actions. The folders themselves are part of `GET /api/inbox`. */
export function signingRoutes(
  signing: Pick<SigningService, 'change' | 'sign' | 'discard' | 'renew'>,
) {
  const app = new Hono();
  app.onError((error, c) => {
    if (error instanceof SigningError)
      return c.json({ error: error.message }, error.status);
    throw error;
  });
  const body = <T>(c: Context, schema: z.ZodType<T>) =>
    c.req
      .json()
      .then((value) => schema.parse(value))
      .catch(() => {
        throw new SigningError('Choose what to do with which action.', 400);
      });

  app.patch('/signing/:id', async (c) => {
    const input = await body(c, changes);
    return c.json(signing.change(c.req.param('id'), input.changes));
  });
  for (const action of ['sign', 'discard', 'renew'] as const)
    app.post(`/signing/${action}`, async (c) => {
      const input = await body(c, ids);
      signing[action]([...new Set(input.ids)]);
      return c.json({ ok: true });
    });
  return app;
}
