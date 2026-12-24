import { Hono } from 'hono';
import type { WorkspaceStore } from '../workspace.js';

export function receiptRoutes(workspace: WorkspaceStore) {
  const app = new Hono();
  app.get('/conversations/:id/receipts', (c) => {
    const id = c.req.param('id');
    if (!workspace.conversations().some((thread) => thread.id === id))
      return c.json({ error: 'Conversation not found.' }, 404);
    return c.json({ receipts: workspace.receipts.list(id) });
  });
  return app;
}
