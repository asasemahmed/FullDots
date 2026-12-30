import { Hono } from 'hono';
import { z } from 'zod';
import { OUTSIDE_KINDS } from '../../shared/outside-text.js';
import type { WorkspaceStore } from '../workspace.js';

const sources = z
  .array(
    z
      .object({ kind: z.enum(OUTSIDE_KINDS), name: z.string().max(300) })
      .strict(),
  )
  .max(200);
const change = z
  .object({
    alarm: z.boolean().optional(),
    trust: sources.optional(),
    distrust: sources.optional(),
  })
  .strict();

/** Whether a Dot asks before it sends something out after reading outside text, and whom it trusts. */
export function outsideTextRoutes(workspace: WorkspaceStore) {
  const app = new Hono();
  const { outsideText } = workspace;
  app.get('/dots/:id/outside-text', (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    return c.json(outsideText.settings(id));
  });
  app.patch('/dots/:id/outside-text', async (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    const body = change.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json(
        {
          error: 'Send alarm (true or false), or sources to trust or distrust.',
        },
        400,
      );
    const { alarm, trust, distrust } = body.data;
    if (alarm !== undefined) outsideText.setAlarm(id, alarm);
    if (trust) outsideText.trust(id, trust);
    if (distrust) outsideText.distrust(id, distrust);
    return c.json(outsideText.settings(id));
  });
  return app;
}
