// The folders as the owner sees them.
import type { HeldAction, SigningFolder } from '../../shared/signing.js';
import { fieldsOf } from './held-call.js';
import type { HeldRow, SigningStore } from './store.js';

export function heldAction(
  row: HeldRow,
  store: Pick<SigningStore, 'isExpired' | 'whatsNew'>,
): HeldAction {
  const { id, summary, hardToUndo, unseen, outside, changed, createdAt } = row;
  const whatsNew = store.whatsNew(row);
  return {
    id,
    summary,
    fields: fieldsOf(row.tool, row.args),
    hardToUndo,
    ...(unseen ? { unseen } : {}),
    ...(whatsNew.length ? { whatsNew } : {}),
    ...(outside ? { outside } : {}),
    changed,
    createdAt,
    expired: store.isExpired(row),
  };
}

/** Everything that waits: one folder for each run, newest first. In it, what is hard to undo comes first. */
export function signingFolders(
  store: Pick<SigningStore, 'held' | 'isExpired' | 'whatsNew'>,
): SigningFolder[] {
  const folders = new Map<string, SigningFolder>();
  for (const row of store.held()) {
    const { runId, dotId, threadId, createdAt } = row;
    if (!folders.has(runId))
      folders.set(runId, { runId, dotId, threadId, createdAt, actions: [] });
    folders.get(runId)!.actions.push(heldAction(row, store));
  }
  return [...folders.values()].reverse().map((folder) => ({
    ...folder,
    actions: folder.actions.sort(
      (a, b) => Number(b.hardToUndo) - Number(a.hardToUndo),
    ),
  }));
}
