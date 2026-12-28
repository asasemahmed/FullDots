import { Hono } from 'hono';
import { z } from 'zod';
import type { TurnChanges } from '../../shared/take-back.js';
import type { WorkspaceStore } from '../workspace.js';

const request = z
  .object({
    back: z.boolean(),
    ids: z.array(z.string().min(1)).min(1).max(1000).optional(),
    anyway: z.boolean().optional(),
  })
  .strict();

export function takeBackRoutes(workspace: WorkspaceStore) {
  const app = new Hono();
  const changesOf = (turnId: string): TurnChanges => ({
    changes: workspace.changes.list(turnId),
    stays: (workspace.receipts.ofTurn(turnId)?.lines ?? [])
      .filter(
        ({ state, inSpace, inFullDots }) =>
          state === 'called' || (state === 'done' && !inSpace && !inFullDots),
      )
      .map(({ text }) => text),
  });
  app.get('/turns/:turnId/changes', (c) =>
    c.json(changesOf(c.req.param('turnId'))),
  );
  app.post('/turns/:turnId/changes', async (c) => {
    const turnId = c.req.param('turnId');
    const parsed = request.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json({ error: 'Say what to take back or to bring back.' }, 400);
    workspace.changes.move(turnId, parsed.data);
    return c.json(changesOf(turnId));
  });
  return app;
}
