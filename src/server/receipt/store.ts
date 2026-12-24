// Receipts belong to a chat and go with it (WorkspaceStore.deleteThread). One from background work also
// hangs on the inbox item that tells the owner about that work.
import type { DatabaseSync } from 'node:sqlite';
import type { Receipt, ReceiptLine } from '../../shared/receipt.js';

const toReceipt = (row: Record<string, unknown>): Receipt => ({
  messageId: String(row.messageId),
  lines: JSON.parse(String(row.lines)) as ReceiptLine[],
});

export class ReceiptStore {
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS receipts(messageId TEXT PRIMARY KEY, threadId TEXT NOT NULL,
      open INTEGER NOT NULL, inboxItemId TEXT, lines TEXT NOT NULL, createdAt INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS receipts_thread ON receipts(threadId, createdAt);
      CREATE INDEX IF NOT EXISTS receipts_item ON receipts(inboxItemId);`);
  }

  /**
   * A turn is over. `forInbox` marks work the owner did not watch: its receipt waits for the inbox
   * item about it. One that is still waiting then belongs to a turn that never got an item.
   */
  finish(turn: Receipt & { threadId: string; forInbox: boolean }) {
    this.db
      .prepare('UPDATE receipts SET open=0 WHERE threadId=? AND open=1')
      .run(turn.threadId);
    if (!turn.lines.length) return;
    this.db
      .prepare(
        'INSERT OR REPLACE INTO receipts(messageId, threadId, open, lines, createdAt) VALUES (?,?,?,?,?)',
      )
      .run(
        turn.messageId,
        turn.threadId,
        +turn.forInbox,
        JSON.stringify(turn.lines),
        this.now(),
      );
  }

  /** The newest receipts of a chat. */
  list(threadId: string, limit = 200): Receipt[] {
    return this.db
      .prepare(
        'SELECT * FROM receipts WHERE threadId=? ORDER BY createdAt DESC, rowid DESC LIMIT ?',
      )
      .all(threadId, limit)
      .map(toReceipt);
  }

  /** Hangs the receipt of finished background work on the inbox item about it. */
  attach(threadId: string, inboxItemId: string) {
    this.db
      .prepare(
        'UPDATE receipts SET inboxItemId=?, open=0 WHERE threadId=? AND open=1',
      )
      .run(inboxItemId, threadId);
  }

  /** What was done in the work an inbox item is about. */
  ofItem(inboxItemId: string): ReceiptLine[] | undefined {
    const row = this.db
      .prepare('SELECT * FROM receipts WHERE inboxItemId=?')
      .get(inboxItemId);
    return row && toReceipt(row).lines;
  }
}
