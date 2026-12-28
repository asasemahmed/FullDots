import { Hono, type Context } from 'hono';
import type { WorkspaceStore } from '../workspace.js';
import { DotDeletingError, type DotDeleting } from './deleting.js';

/** Deleting a Dot and bringing it back, and "I have read its role". */
export function dotRoutes(
  deleting: DotDeleting,
  workspace: Pick<WorkspaceStore, 'dot' | 'setRoleAuthor'>,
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
  return app;
}
