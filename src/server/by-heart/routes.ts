// What a repeating task knows by heart, for the owner: look, forget, switch off. Dots cannot reach it.
import { Hono } from 'hono';
import { z } from 'zod';
import type { ByHeart } from './service.js';

export function byHeartRoutes(byHeart: ByHeart) {
  const app = new Hono();
  const path = '/tasks/:id/by-heart';
  app.use(path, async (c, next) => {
    if (!byHeart.status(c.req.param('id')))
      return c.json({ error: 'No repeating task with this id.' }, 404);
    await next();
  });
  app.get(path, (c) => c.json(byHeart.status(c.req.param('id'))));
  app.put(path, async (c) => {
    const body = z
      .object({ on: z.boolean() })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json({ error: 'Say whether it is on or off.' }, 400);
    byHeart.set(c.req.param('id'), body.data.on);
    return c.json(byHeart.status(c.req.param('id')));
  });
  return app;
}
