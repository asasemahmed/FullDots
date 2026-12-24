import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type { OutsideSource } from '../../shared/outside-text.js';
import type { UnseenFact } from '../../shared/types.js';
import type { NewFact } from '../../shared/whats-new.js';
import { factsOf } from '../whats-new/action-facts.js';
import { ApprovedBefore } from '../whats-new/approved-before.js';

/**
 * held: waits for the owner. signed: the owner signed it and the Dot's next turn does it. running: that
 * turn has started it, so nothing starts it again. discarded: the owner threw it away. renewed: it got
 * too old, and the Dot looks at it again.
 */
export type HeldStatus =
  'held' | 'signed' | 'running' | 'done' | 'failed' | 'discarded' | 'renewed';

export interface HeldRow {
  id: string;
  runId: string;
  threadId: string;
  dotId: string;
  tool: string;
  args: Record<string, unknown>;
  /** Of the tool and its arguments, as in an approval: what the owner signs is this and nothing else. */
  hash: string;
  summary: string;
  hardToUndo: boolean;
  unseen?: UnseenFact[];
  outside?: OutsideSource[];
  changed: boolean;
  status: HeldStatus;
  /** The signing it belongs to. */
  batch: string | null;
  createdAt: number;
  expiresAt: number;
}

export type NewHeldRow = Omit<
  HeldRow,
  'id' | 'changed' | 'status' | 'batch' | 'createdAt' | 'expiresAt'
> & { ttlMs: number };

const toRow = (row: Record<string, unknown>): HeldRow => {
  const { args, unseen, outside, hardToUndo, changed, ...rest } = row;
  return {
    ...rest,
    args: JSON.parse(String(args)) as Record<string, unknown>,
    ...(typeof unseen === 'string'
      ? { unseen: JSON.parse(unseen) as UnseenFact[] }
      : {}),
    ...(typeof outside === 'string'
      ? { outside: JSON.parse(outside) as OutsideSource[] }
      : {}),
    hardToUndo: !!hardToUndo,
    changed: !!changed,
  } as HeldRow;
};
const marks = (list: readonly unknown[]) => list.map(() => '?').join(',');

export class SigningStore {
  private before: ApprovedBefore;

  /** `now` is injectable for tests. */
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS held_actions(id TEXT PRIMARY KEY, runId TEXT NOT NULL, threadId TEXT NOT NULL,
      dotId TEXT NOT NULL, tool TEXT NOT NULL, args TEXT NOT NULL, hash TEXT NOT NULL, summary TEXT NOT NULL,
      hardToUndo INTEGER NOT NULL, unseen TEXT, changed INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL,
      batch TEXT, createdAt INTEGER NOT NULL, expiresAt INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS held_actions_status ON held_actions(status, threadId);`);
    if (
      !db
        .prepare('PRAGMA table_info(held_actions)')
        .all()
        .some((column) => column.name === 'outside')
    )
      db.exec('ALTER TABLE held_actions ADD COLUMN outside TEXT');
    this.before = new ApprovedBefore(db);
  }

  /** Keeps a call. The same call that already waits in this chat stays the one it was. */
  add(input: NewHeldRow): { row: HeldRow; isNew: boolean } {
    const now = this.now();
    const waiting = this.db
      .prepare(
        "SELECT * FROM held_actions WHERE threadId=? AND hash=? AND status='held' AND expiresAt>?",
      )
      .get(input.threadId, input.hash, now);
    if (waiting) return { row: toRow(waiting), isNew: false };
    const row = this.db
      .prepare(
        `INSERT INTO held_actions(id, runId, threadId, dotId, tool, args, hash, summary, hardToUndo, unseen, outside, status, createdAt, expiresAt)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'held', ?, ?) RETURNING *`,
      )
      .get(
        randomUUID(),
        input.runId,
        input.threadId,
        input.dotId,
        input.tool,
        JSON.stringify(input.args),
        input.hash,
        input.summary,
        input.hardToUndo ? 1 : 0,
        input.unseen?.length ? JSON.stringify(input.unseen) : null,
        input.outside?.length ? JSON.stringify(input.outside) : null,
        now,
        now + input.ttlMs,
      );
    return { row: toRow(row!), isNew: true };
  }

  get(id: string): HeldRow | undefined {
    const row = this.db
      .prepare('SELECT * FROM held_actions WHERE id=?')
      .get(id);
    return row ? toRow(row) : undefined;
  }

  /** What waits for the owner, oldest first. */
  held(threadId?: string): HeldRow[] {
    return this.db
      .prepare(
        `SELECT * FROM held_actions WHERE status='held' AND (?1 IS NULL OR threadId=?1) ORDER BY createdAt, rowid`,
      )
      .all(threadId ?? null)
      .map(toRow);
  }

  /** What the owner threw away in this chat, newest first. */
  discarded(threadId: string, limit: number): HeldRow[] {
    return this.db
      .prepare(
        "SELECT * FROM held_actions WHERE status='discarded' AND threadId=? ORDER BY createdAt DESC, rowid DESC LIMIT ?",
      )
      .all(threadId, limit)
      .map(toRow);
  }

  ofBatch(batch: string): HeldRow[] {
    return this.db
      .prepare(
        'SELECT * FROM held_actions WHERE batch=? ORDER BY createdAt, rowid',
      )
      .all(batch)
      .map(toRow);
  }

  isExpired = (row: Pick<HeldRow, 'expiresAt'>) => row.expiresAt <= this.now();

  /** What no action of this tool had that the owner signed or approved for this Dot. */
  whatsNew = ({ dotId, tool, args }: HeldRow): NewFact[] =>
    this.before.whatsNew(dotId, tool, factsOf(tool, args));

  /** False when it does not wait any more, or is too old. */
  change(id: string, next: Pick<HeldRow, 'args' | 'hash' | 'unseen'>): boolean {
    return !!this.db
      .prepare(
        "UPDATE held_actions SET args=?, hash=?, unseen=?, changed=1 WHERE id=? AND status='held' AND expiresAt>?",
      )
      .run(
        JSON.stringify(next.args),
        next.hash,
        next.unseen?.length ? JSON.stringify(next.unseen) : null,
        id,
        this.now(),
      ).changes;
  }

  /** All of them or none: false when one does not wait any more, or is too old. */
  sign(ids: readonly string[], batch: string): boolean {
    this.db.exec('SAVEPOINT signing');
    const { changes } = this.db
      .prepare(
        `UPDATE held_actions SET status='signed', batch=? WHERE status='held' AND expiresAt>? AND id IN (${marks(ids)})`,
      )
      .run(batch, this.now(), ...ids);
    const all = Number(changes) === ids.length;
    if (all)
      for (const { dotId, tool, args } of this.ofBatch(batch))
        this.before.add(dotId, tool, factsOf(tool, args));
    this.db.exec(
      all ? 'RELEASE signing' : 'ROLLBACK TO signing; RELEASE signing',
    );
    return all;
  }

  /** The turn for a signing is over. What it did not get to waits for the owner again. */
  settle(batch: string) {
    this.db
      .prepare(
        `UPDATE held_actions SET batch=CASE status WHEN 'signed' THEN NULL ELSE batch END,
         status=CASE status WHEN 'signed' THEN 'held' ELSE 'failed' END
         WHERE batch=? AND status IN ('signed', 'running')`,
      )
      .run(batch);
  }

  /** Takes them out of the folder without doing them. */
  drop(ids: readonly string[], status: 'discarded' | 'renewed') {
    this.db
      .prepare(
        `UPDATE held_actions SET status=?, args='{}' WHERE status='held' AND id IN (${marks(ids)})`,
      )
      .run(status, ...ids);
  }

  /** True once: from here on nothing does it a second time, also after a restart. */
  start(id: string): boolean {
    return !!this.db
      .prepare(
        "UPDATE held_actions SET status='running' WHERE id=? AND status='signed'",
      )
      .run(id).changes;
  }

  /** What it was called with is no longer needed; the chat has it. */
  finish(id: string, ok: boolean) {
    this.db
      .prepare(
        "UPDATE held_actions SET status=?, args='{}' WHERE id=? AND status IN ('signed', 'running')",
      )
      .run(ok ? 'done' : 'failed', id);
  }
}
