// Voice messages with something in them that the owner has not decided yet. They go with their
// conversation (WorkspaceStore.deleteThread).
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { VoiceItem, VoiceNote } from '../../shared/voice-notes.js';

const toNote = (row: Record<string, unknown>): VoiceNote => ({
  id: String(row.id),
  threadId: String(row.threadId),
  dotId: String(row.dotId),
  text: String(row.text),
  items: JSON.parse(String(row.items)) as VoiceItem[],
  started: row.started === 1,
  createdAt: Number(row.createdAt),
});

export class VoiceNoteStore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS voice_notes(id TEXT PRIMARY KEY, threadId TEXT NOT NULL, dotId TEXT NOT NULL,
      text TEXT NOT NULL, items TEXT NOT NULL, started INTEGER NOT NULL DEFAULT 0, createdAt INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS voice_notes_thread ON voice_notes(threadId);`);
  }

  create(input: Omit<VoiceNote, 'id' | 'started'>): VoiceNote {
    const note: VoiceNote = { id: randomUUID(), started: false, ...input };
    this.db
      .prepare(
        'INSERT INTO voice_notes(id,threadId,dotId,text,items,createdAt) VALUES (?,?,?,?,?,?)',
      )
      .run(
        note.id,
        note.threadId,
        note.dotId,
        note.text,
        JSON.stringify(note.items),
        note.createdAt,
      );
    return note;
  }

  get(id: string): VoiceNote | undefined {
    const row = this.db.prepare('SELECT * FROM voice_notes WHERE id=?').get(id);
    return row ? toNote(row) : undefined;
  }

  /** The newest first. */
  list(): VoiceNote[] {
    return this.db
      .prepare('SELECT * FROM voice_notes ORDER BY createdAt DESC, rowid DESC')
      .all()
      .map(toNote);
  }

  save({ id, text, items, started }: VoiceNote) {
    this.db
      .prepare('UPDATE voice_notes SET text=?, items=?, started=? WHERE id=?')
      .run(text, JSON.stringify(items), started ? 1 : 0, id);
  }

  delete(id: string): boolean {
    return (
      this.db.prepare('DELETE FROM voice_notes WHERE id=?').run(id).changes > 0
    );
  }
}
