import { Hono, type Context } from 'hono';
import type { WorkspaceStore } from '../workspace.js';
import { DotDeletingError, type DotDeleting } from './deleting.js';

/** Deleting a Dot and bringing it back, "I have read its role", and keeping one that was there for a job. */
export function dotRoutes(
  deleting: DotDeleting,
  workspace: Pick<WorkspaceStore, 'dot' | 'setRoleAuthor' | 'temporary'>,
  { resume, changed }: { resume: (dotId: string) => void; changed: () => void },
) {
  const app = new Hono();
  const answer = (c: Context, run: () => unknown) => {
    try {
      return c.json(run() ?? { ok: true });
    } catch (error) {
      if (error instanceof DotDeletingError)
        return c.json({ error: error.message }, error.status);
      throw error;
    }
  };
  app.get('/deleted-dots', (c) => c.json({ dots: deleting.list() }));
  app.post('/deleted-dots/:id/restore', (c) =>
    answer(c, () => deleting.restore(c.req.param('id'))),
  );
  app.delete('/deleted-dots/:id', (c) =>
    answer(c, () => deleting.erase(c.req.param('id'))),
  );
  app.get('/dots/:id/belongings', (c) =>
    answer(c, () => deleting.belongings(c.req.param('id'))),
  );
  app.delete('/dots/:id', (c) =>
    answer(c, () => deleting.delete(c.req.param('id'))),
  );
  app.post('/dots/:id/confirm-role', (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    workspace.setRoleAuthor(id, null);
    return c.json(workspace.dot(id));
  });
  app.post('/dots/:id/keep', (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return c.json({ error: 'Dot not found.' }, 404);
    if (workspace.temporary.keep(id)) resume(id);
    changed();
    return c.json(workspace.dot(id));
  });
  return app;
}
