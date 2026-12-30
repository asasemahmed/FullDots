// Reminders, until the owner is done with them. A conversation that is deleted leaves its reminders
// behind (WorkspaceStore.deleteThread): the owner still wants to hear them.
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Reminder } from '../../shared/reminders.js';

const toReminder = (row: Record<string, unknown>): Reminder => ({
  id: String(row.id),
  text: String(row.text),
  at: Number(row.at),
  dotId: row.dotId === null ? null : String(row.dotId),
  threadId: row.threadId === null ? null : String(row.threadId),
  createdAt: Number(row.createdAt),
  toldAt: row.toldAt === null ? null : Number(row.toldAt),
});

export class ReminderStore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS reminders(id TEXT PRIMARY KEY, text TEXT NOT NULL, at INTEGER NOT NULL,
      dotId TEXT, threadId TEXT, createdAt INTEGER NOT NULL, toldAt INTEGER);
      CREATE INDEX IF NOT EXISTS reminders_time ON reminders(toldAt, at);`);
  }

  create(input: Omit<Reminder, 'id' | 'toldAt'>): Reminder {
    const reminder: Reminder = { id: randomUUID(), toldAt: null, ...input };
    this.db
      .prepare(
        'INSERT INTO reminders(id,text,at,dotId,threadId,createdAt,toldAt) VALUES (?,?,?,?,?,?,NULL)',
      )
      .run(
        reminder.id,
        reminder.text,
        reminder.at,
        reminder.dotId,
        reminder.threadId,
        reminder.createdAt,
      );
    return reminder;
  }

  get(id: string): Reminder | undefined {
    const row = this.db.prepare('SELECT * FROM reminders WHERE id=?').get(id);
    return row ? toReminder(row) : undefined;
  }

  /** Said and not done yet, the newest first. */
  due(): Reminder[] {
    return this.db
      .prepare(
        'SELECT * FROM reminders WHERE toldAt IS NOT NULL ORDER BY at DESC, rowid DESC',
      )
      .all()
      .map(toReminder);
  }

  /** Still to come, the next one first. */
  coming(): Reminder[] {
    return this.db
      .prepare(
        'SELECT * FROM reminders WHERE toldAt IS NULL ORDER BY at, rowid',
      )
      .all()
      .map(toReminder);
  }

  count(): number {
    return Number(
      this.db.prepare('SELECT COUNT(*) AS n FROM reminders').get()?.n ?? 0,
    );
  }

  setText(id: string, text: string) {
    this.db.prepare('UPDATE reminders SET text=? WHERE id=?').run(text, id);
  }

  /** Gives it a new time. One that was already said will be said again. */
  move(id: string, at: number) {
    this.db
      .prepare('UPDATE reminders SET at=?, toldAt=NULL WHERE id=?')
      .run(at, id);
  }

  delete(id: string): boolean {
    return (
      this.db.prepare('DELETE FROM reminders WHERE id=?').run(id).changes > 0
    );
  }

  /** The reminders whose time has come, the earliest first. Each one is handed out once. */
  takeDue(now: number): Reminder[] {
    return this.db
      .prepare(
        'UPDATE reminders SET toldAt=? WHERE toldAt IS NULL AND at<=? RETURNING *',
      )
      .all(now, now)
      .map(toReminder)
      .sort((a, b) => a.at - b.at);
  }
}
