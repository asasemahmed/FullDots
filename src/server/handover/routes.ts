// "What you ask again and again" in the settings, for the owner. Dots cannot reach it.
import { Hono } from 'hono';
import { z } from 'zod';
import type { Handover } from './service.js';

export function handoverRoutes(handover: Handover) {
  const app = new Hono();
  // A POST, because it reads through all chats: nothing may start it but a click.
  app.post('/handover', async (c) => c.json(await handover.find()));
  app.post('/handover/dismissed', async (c) => {
    const body = z
      .object({ text: z.string().min(1).max(100_000) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    return body.success && handover.dismiss(body.data.text)
      ? c.json({ ok: true })
      : c.json({ error: 'Say which request to leave out.' }, 400);
  });
  return app;
}
