import type { DatabaseSync } from 'node:sqlite';
import type { BookmarkLines } from '../shared/bookmarks.js';
import { redactForStorage } from './redaction.js';

export type StoredBookmark = BookmarkLines & {
  threadId: string;
  parkedAt: number;
};

const toBookmark = (row: Record<string, unknown>): StoredBookmark => ({
  threadId: String(row.threadId),
  stopped: String(row.stopped),
  next: String(row.next),
  open: String(row.open),
  parkedAt: Number(row.parkedAt),
});

/** Parked chats, one bookmark each. Rows go with their conversation (deleteThread). */
export class BookmarkStore {
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS bookmarks(threadId TEXT PRIMARY KEY, stopped TEXT NOT NULL,
      next TEXT NOT NULL, open TEXT NOT NULL, parkedAt INTEGER NOT NULL);`);
  }

  get(threadId: string): StoredBookmark | undefined {
    const row = this.db
      .prepare('SELECT * FROM bookmarks WHERE threadId=?')
      .get(threadId);
    return row ? toBookmark(row) : undefined;
  }

  /** Newest first. */
  list(): StoredBookmark[] {
    return this.db
      .prepare('SELECT * FROM bookmarks ORDER BY parkedAt DESC, rowid DESC')
      .all()
      .map(toBookmark);
  }

  /** Parks a chat. Parking it again keeps the bookmark that is there. */
  park(threadId: string) {
    this.db
      .prepare(
        "INSERT OR IGNORE INTO bookmarks(threadId,stopped,next,open,parkedAt) VALUES (?,'','','',?)",
      )
      .run(threadId, this.now());
  }

  /** False when the chat is not parked (any more). */
  write(threadId: string, lines: BookmarkLines): boolean {
    const clean = (text: string) =>
      redactForStorage(text.replace(/\s+/g, ' ').trim(), () => {});
    const result = this.db
      .prepare(
        'UPDATE bookmarks SET stopped=?, next=?, open=? WHERE threadId=?',
      )
      .run(
        clean(lines.stopped),
        clean(lines.next),
        clean(lines.open),
        threadId,
      );
    return Number(result.changes) > 0;
  }

  remove(threadId: string) {
    this.db.prepare('DELETE FROM bookmarks WHERE threadId=?').run(threadId);
  }
}
