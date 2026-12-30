import { Hono } from 'hono';
import { z } from 'zod';
import { effectiveDelegates } from './team-service.js';
import type { WorkspaceStore } from './workspace.js';

/** Who each Dot may hand work to, and the hand-offs a conversation made. */
export function teamRoutes(workspace: WorkspaceStore) {
  const app = new Hono();
  const shown = (id: string) =>
    workspace.team.delegates(id).filter((other) => workspace.dot(other));
  app.get('/dots/:id/team', (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    // The other way round. A Dot with Full access may hand work to every Dot, and gains nothing by it.
    const worksFor = workspace
      .dots()
      .filter(
        (other) =>
          !workspace.hasFullAccess(other.id) &&
          effectiveDelegates(workspace, other.id).includes(id),
      )
      .map((other) => other.id);
    return c.json({
      ...(worksFor.length ? { worksFor } : {}),
      // What the owner ticked; the PUT below replaces exactly this list.
      delegateIds: shown(id),
      // Dots it may also hand work to because it leads their team (not stored, not editable here).
      implied: [...workspace.teams.impliedDelegates(id)].map(
        ([dotId, teams]) => ({
          dotId,
          teams: teams.map(({ id: teamId, name, emoji }) => ({
            id: teamId,
            name,
            emoji,
          })),
        }),
      ),
    });
  });
  app.put('/dots/:id/team', async (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    const parsed = z
      .object({ delegateIds: z.array(z.string().min(1)).max(100) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json({ error: 'Send the list of teammates.' }, 400);
    const unknown = parsed.data.delegateIds.find(
      (other) => other === id || !workspace.dot(other),
    );
    if (unknown)
      return c.json({ error: 'Choose other existing Dots as teammates.' }, 400);
    workspace.team.setDelegates(id, parsed.data.delegateIds);
    return c.json({ delegateIds: shown(id) });
  });
  app.get('/conversations/:id/delegations', (c) => {
    try {
      workspace.requireThread(c.req.param('id'));
    } catch {
      return c.json({ error: 'Conversation not found.' }, 404);
    }
    return c.json({
      delegations: workspace.team.forParent(c.req.param('id')),
      handedBy: workspace.team.byChildThread(c.req.param('id')) ?? null,
    });
  });
  return app;
}
