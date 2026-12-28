// What Dots changed in FullDots itself, with how it was before, so that the owner can undo it. The rows
// stay when the chat or the Dot is deleted: the change is still there.
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CHANGES_KEPT_DAYS,
  type ChangeRow,
  type ManageArea,
} from '../../shared/managing.js';

/** How many a Dot is told about. */
const TOLD_MAX = 10;

export interface StoredChange {
  id: string;
  dotId: string;
  dotName: string;
  threadId: string;
  turnId: string;
  area: ManageArea;
  targetId: string;
  text: string;
  rows: ChangeRow[];
  /** Missing when there is no way back. */
  before?: unknown;
  /** How the change left it. */
  stamp: string;
  changedAt: number;
  undoneAt: number | null;
}

const toChange = (row: Record<string, unknown>): StoredChange => {
  const { before, rows, ...rest } = row;
  return {
    ...(rest as unknown as Omit<StoredChange, 'rows' | 'before'>),
    rows: JSON.parse(String(rows)) as ChangeRow[],
    ...(typeof before === 'string'
      ? { before: JSON.parse(before) as unknown }
      : {}),
  };
};

export class ManagedChangeStore {
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS managed_changes(id TEXT PRIMARY KEY, dotId TEXT NOT NULL, dotName TEXT NOT NULL,
      threadId TEXT NOT NULL, turnId TEXT NOT NULL, area TEXT NOT NULL, targetId TEXT NOT NULL, text TEXT NOT NULL,
      rows TEXT NOT NULL, before TEXT, stamp TEXT NOT NULL, changedAt INTEGER NOT NULL, undoneAt INTEGER);
      CREATE INDEX IF NOT EXISTS managed_changes_turn ON managed_changes(turnId);`);
  }

  add(change: Omit<StoredChange, 'id' | 'changedAt' | 'undoneAt'>): string {
    const now = this.now();
    this.db
      .prepare('DELETE FROM managed_changes WHERE changedAt<?')
      .run(now - CHANGES_KEPT_DAYS * 86_400_000);
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO managed_changes(id, dotId, dotName, threadId, turnId, area, targetId, text, rows, before, stamp, changedAt)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        id,
        change.dotId,
        change.dotName,
        change.threadId,
        change.turnId,
        change.area,
        change.targetId,
        change.text,
        JSON.stringify(change.rows),
        change.before === undefined ? null : JSON.stringify(change.before),
        change.stamp,
        now,
      );
    return id;
  }

  get(id: string): StoredChange | undefined {
    const row = this.db
      .prepare('SELECT * FROM managed_changes WHERE id=?')
      .get(id);
    return row && toChange(row);
  }

  /** Newest first, of one turn or of all. */
  list(turnId?: string, limit = 200): StoredChange[] {
    return this.db
      .prepare(
        `SELECT * FROM managed_changes WHERE changedAt>=? AND (? IS NULL OR turnId=?)
         ORDER BY changedAt DESC, rowid DESC LIMIT ?`,
      )
      .all(
        this.now() - CHANGES_KEPT_DAYS * 86_400_000,
        turnId ?? null,
        turnId ?? null,
        limit,
      )
      .map(toChange);
  }

  /** How many changes of a turn can still be undone. */
  count(turnId: string): number {
    return this.list(turnId).filter(
      ({ before, undoneAt }) => before !== undefined && undoneAt === null,
    ).length;
  }

  /** How many things Dots made in one part, undone or not. */
  madeSince(area: ManageArea, since: number): number {
    return Number(
      this.db
        .prepare(
          "SELECT count(*) AS n FROM managed_changes WHERE area=? AND before='null' AND changedAt>=?",
        )
        .get(area, since)!.n,
    );
  }

  setUndone(id: string) {
    this.db
      .prepare('UPDATE managed_changes SET undoneAt=? WHERE id=?')
      .run(this.now(), id);
  }

  /** What the owner undid in this chat, newest first: the Dot should not do it again. */
  undone(threadId: string): string[] {
    return this.db
      .prepare(
        'SELECT text FROM managed_changes WHERE threadId=? AND undoneAt IS NOT NULL ORDER BY undoneAt DESC LIMIT ?',
      )
      .all(threadId, TOLD_MAX)
      .map(({ text }) => String(text));
  }
}
