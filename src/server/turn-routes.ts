import { z } from 'zod';
import { Hono, type Context } from 'hono';
import type { TurnRegistry } from './turn-registry.js';
import type { WorkspaceStore } from './workspace.js';
export function turnRoutes(
  registry: TurnRegistry,
  workspace: WorkspaceStore,
  /** Called after a Dot is paused, to interrupt its background runs. */
  onPaused?: (dotId: string) => void,
  /** Called after a Dot is resumed, so work that waited for it starts at once. */
  onResumed?: () => void,
  /** The owner's Stop, after which the same turn does not start again by itself. */
  stopForGood?: (dotId: string) => boolean,
) {
  const app = new Hono();
  app.post('/dots/:id/pause', async (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    const parsed = z
      .object({ paused: z.boolean() })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Send { paused }.' }, 400);
    const dot = workspace.setDotPaused(id, parsed.data.paused);
    if (parsed.data.paused) {
      registry.stop(id);
      onPaused?.(id);
    } else onResumed?.();
    return c.json(dot);
  });
  app.post('/dots/:id/turn/stop', async (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    const stopped =
      stopForGood && !(await goesOnLater(c))
        ? stopForGood(id)
        : registry.stop(id);
    return c.json({ stopped });
  });
  return app;
}

/** True when the owner only makes room for a message: the turn that is stopped starts again after it. */
export const goesOnLater = async (c: Context): Promise<boolean> =>
  z
    .object({ goOnLater: z.literal(true) })
    .safeParse(await c.req.json().catch(() => null)).success;
