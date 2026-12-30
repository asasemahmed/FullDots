import { Hono } from 'hono';
import { z } from 'zod';
import { UndoError } from './area.js';
import type { Managing } from './service.js';

/** What Dots changed in FullDots, and the way back. */
export function managingRoutes(managing: Managing) {
  const app = new Hono();
  app.get('/managed-changes', (c) =>
    c.json({ changes: managing.list(c.req.query('turn')) }),
  );
  app.post('/managed-changes/:id/undo', async (c) => {
    const parsed = z
      .object({ anyway: z.boolean().optional() })
      .strict()
      .safeParse(await c.req.json().catch(() => ({})));
    if (!parsed.success)
      return c.json({ error: 'Say whether to undo it anyway.' }, 400);
    try {
      return c.json(managing.undo(c.req.param('id'), parsed.data.anyway));
    } catch (error) {
      if (error instanceof UndoError)
        return c.json({ error: error.message }, 409);
      throw error;
    }
  });
  return app;
}
