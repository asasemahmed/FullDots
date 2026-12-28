import { Hono } from 'hono';
import type { Receipt } from '../../shared/receipt.js';
import type { WorkspaceStore } from '../workspace.js';

/** A receipt as the owner gets it: with what can still be taken back of its turn. */
export function withChanges(
  workspace: Pick<WorkspaceStore, 'changes' | 'managedChanges'>,
  receipt: Receipt,
): Receipt {
  const { turnId } = receipt;
  if (!turnId) return receipt;
  const changes = workspace.changes.count(turnId);
  const managed = workspace.managedChanges.count(turnId);
  return {
    ...receipt,
    ...(changes.total ? { changes } : {}),
    ...(managed ? { managed } : {}),
  };
}

export function receiptRoutes(workspace: WorkspaceStore) {
  const app = new Hono();
  app.get('/conversations/:id/receipts', (c) => {
    const id = c.req.param('id');
    if (!workspace.conversations().some((thread) => thread.id === id))
      return c.json({ error: 'Conversation not found.' }, 404);
    return c.json({
      receipts: workspace.receipts
        .list(id)
        .map((receipt) => withChanges(workspace, receipt)),
    });
  });
  return app;
}
