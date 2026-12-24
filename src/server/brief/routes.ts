// The morning brief as its owner sets it in the Inbox, which shows it (GET /api/inbox).
import { Hono } from 'hono';
import { z } from 'zod';
import { clockInput } from '../clock-input.js';
import type { BriefService } from './service.js';

const body = z.object({ clock: clockInput.nullable() }).strict();

export function briefRoutes(brief: Pick<BriefService, 'schedule' | 'close'>) {
  const app = new Hono();
  app.put('/brief', async (c) => {
    const parsed = body.safeParse(await c.req.json().catch(() => null));
    return parsed.success
      ? c.json(brief.schedule(parsed.data.clock))
      : c.json(
          { error: 'Choose a time, at least one day and a time zone.' },
          400,
        );
  });
  app.post('/brief/close', (c) => c.json(brief.close()));
  return app;
}
