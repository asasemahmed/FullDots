// What Dots had to guess, and what the owner said about it. Rows belong to a thread and go with it
// (WorkspaceStore.deleteThread). Guesses from background work also hang on the inbox item that tells
// the owner about that work.
import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import {
  ASSUMPTION_ABOUT,
  type Assumption,
  type AssumptionAbout,
} from '../shared/assumptions.js';
import { redactForStorage } from './redaction.js';

const toAssumption = (row: Record<string, unknown>): Assumption => ({
  id: String(row.id),
  threadId: String(row.threadId),
  dotId: String(row.dotId),
  about: ASSUMPTION_ABOUT.find((about) => about === row.about) ?? 'other',
  guess: String(row.guess),
  reason: String(row.reason),
  answer:
    row.answer === 'right' || row.answer === 'changed' ? row.answer : null,
  changedTo: row.changedTo === null ? null : String(row.changedTo),
  createdAt: Number(row.createdAt),
});

export class AssumptionStore {
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS assumptions(id TEXT PRIMARY KEY, threadId TEXT NOT NULL, dotId TEXT NOT NULL,
      background INTEGER NOT NULL, inboxItemId TEXT, about TEXT NOT NULL, guess TEXT NOT NULL, reason TEXT NOT NULL,
      answer TEXT, changedTo TEXT, createdAt INTEGER NOT NULL, answeredAt INTEGER);
      CREATE INDEX IF NOT EXISTS assumptions_thread ON assumptions(threadId, createdAt);
      CREATE INDEX IF NOT EXISTS assumptions_item ON assumptions(inboxItemId);`);
  }

  /** Stores the guesses of one call, the ones about money, dates and people first. */
  add(input: {
    threadId: string;
    dotId: string;
    /** From work the owner did not watch: it also shows in the inbox. */
    background: boolean;
    assumptions: readonly {
      about: AssumptionAbout;
      guess: string;
      reason: string;
    }[];
  }): Assumption[] {
    const clean = (text: string) =>
      redactForStorage(text.replace(/\s+/g, ' ').trim(), () => {});
    const createdAt = this.now();
    const insert = this.db.prepare(
      'INSERT INTO assumptions(id,threadId,dotId,background,about,guess,reason,createdAt) VALUES (?,?,?,?,?,?,?,?)',
    );
    return input.assumptions
      .toSorted(
        (a, b) =>
          ASSUMPTION_ABOUT.indexOf(a.about) - ASSUMPTION_ABOUT.indexOf(b.about),
      )
      .map(({ about, guess, reason }) => {
        const row: Assumption = {
          id: randomUUID(),
          threadId: input.threadId,
          dotId: input.dotId,
          about,
          guess: clean(guess),
          reason: clean(reason),
          answer: null,
          changedTo: null,
          createdAt,
        };
        insert.run(
          row.id,
          row.threadId,
          row.dotId,
          +input.background,
          row.about,
          row.guess,
          row.reason,
          row.createdAt,
        );
        return row;
      });
  }

  get(id: string): Assumption | undefined {
    const row = this.db.prepare('SELECT * FROM assumptions WHERE id=?').get(id);
    return row ? toAssumption(row) : undefined;
  }

  list(threadId: string, limit = 200): Assumption[] {
    return this.db
      .prepare(
        'SELECT * FROM assumptions WHERE threadId=? ORDER BY createdAt DESC, rowid LIMIT ?',
      )
      .all(threadId, limit)
      .map(toAssumption);
  }

  /** The owner can change their mind, so the latest answer counts. */
  answer(id: string, answer: 'right' | 'changed', changedTo?: string) {
    this.db
      .prepare(
        'UPDATE assumptions SET answer=?, changedTo=?, answeredAt=? WHERE id=?',
      )
      .run(answer, changedTo ?? null, this.now(), id);
    return this.get(id);
  }

  /** Hangs the guesses of finished background work on the inbox item about it. */
  attach(threadId: string, inboxItemId: string) {
    this.db
      .prepare(
        'UPDATE assumptions SET inboxItemId=? WHERE threadId=? AND background=1 AND inboxItemId IS NULL',
      )
      .run(inboxItemId, threadId);
  }

  /** The guesses of an inbox item, in the order they were shown. */
  ofItem(inboxItemId: string): Assumption[] {
    return this.db
      .prepare('SELECT * FROM assumptions WHERE inboxItemId=? ORDER BY rowid')
      .all(inboxItemId)
      .map(toAssumption);
  }
}
