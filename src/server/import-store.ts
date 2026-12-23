import type { DatabaseSync } from 'node:sqlite';
import type { ImportSource } from '../shared/chat-import.js';

/** Which chats came from another assistant. Rows go with their conversation (deleteThread). */
export class ImportStore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS imported_chats(source TEXT NOT NULL, sourceId TEXT NOT NULL,
      threadId TEXT NOT NULL UNIQUE, importedAt INTEGER NOT NULL, PRIMARY KEY(source, sourceId));`);
  }

  /** The chat an earlier import made from this one. */
  thread(source: ImportSource, sourceId: string): string | undefined {
    const row = this.db
      .prepare(
        'SELECT threadId FROM imported_chats WHERE source=? AND sourceId=?',
      )
      .get(source, sourceId);
    return row && String(row.threadId);
  }

  ids(source: ImportSource): string[] {
    return this.db
      .prepare('SELECT sourceId FROM imported_chats WHERE source=?')
      .all(source)
      .map((row) => String(row.sourceId));
  }

  add(source: ImportSource, sourceId: string, threadId: string) {
    this.db
      .prepare(
        'INSERT INTO imported_chats(source, sourceId, threadId, importedAt) VALUES (?, ?, ?, ?)',
      )
      .run(source, sourceId, threadId, Date.now());
  }
}
