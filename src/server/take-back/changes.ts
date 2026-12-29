// What each turn of a Dot changed in a Space, with the state from before. Taking a change back swaps the
// two: the state that goes away is kept in place of the other one, so it can be brought back the same way.
import type { DatabaseSync } from 'node:sqlite';
import type {
  ChangeCount,
  ChangedKind,
  SpaceChange,
  TakeBackRequest,
} from '../../shared/take-back.js';
import type { Shelf, Snapshot } from './shelf.js';

export const KEEP_DAYS = 30;
/** For all turns together. The oldest go first, and the newest turn always stays. */
export const KEEP_BYTES = 100 * 1024 * 1024;
/** No thing has this stamp: somebody else changed it while the turn was running. */
const MIXED = 'mixed';
/** How many a Dot is told about. */
const TOLD_MAX = 10;

export interface Turn {
  turnId: string;
  threadId: string;
}

/** Does `write`, and remembers how the page or file was before. `id` is null for a new one. */
export type Recorder = <T extends { id: string; spaceId: string }>(
  kind: ChangedKind,
  spaceId: string,
  id: string | null,
  write: () => T,
) => T;

interface Row {
  turnId: string;
  kind: ChangedKind;
  itemId: string;
  spaceId: string;
  name: string;
  created: number;
  /** How the turn, or the last swap, left it. */
  stamp: string;
  /** The other state without its content, as JSON; null when it did not exist in that state. */
  other: string | null;
  takenBackAt: number | null;
}
const COLUMNS =
  'turnId, kind, itemId, spaceId, name, created, stamp, other, takenBackAt';

export class SpaceChanges {
  constructor(
    private db: DatabaseSync,
    private shelves: Record<ChangedKind, Shelf>,
    private spaceName: (id: string) => string,
    private now: () => number = Date.now,
    private keepBytes = KEEP_BYTES,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS space_changes(
      turnId TEXT NOT NULL, kind TEXT NOT NULL, itemId TEXT NOT NULL, spaceId TEXT NOT NULL,
      threadId TEXT NOT NULL, name TEXT NOT NULL, created INTEGER NOT NULL, stamp TEXT NOT NULL,
      other TEXT, data BLOB, size INTEGER NOT NULL, changedAt INTEGER NOT NULL, takenBackAt INTEGER,
      PRIMARY KEY(turnId, kind, itemId));
      CREATE INDEX IF NOT EXISTS space_changes_thread ON space_changes(threadId);
      CREATE INDEX IF NOT EXISTS space_changes_item ON space_changes(kind, itemId);`);
  }

  forTurn(turn: Turn): Recorder {
    return (kind, spaceId, id, write) => {
      const shelf = this.shelves[kind];
      const before = id === null ? undefined : shelf.snapshot(spaceId, id);
      const stamp = id === null ? '' : shelf.stamp(spaceId, id);
      const written = write();
      try {
        this.note(turn, kind, written, stamp, before);
      } catch (error) {
        // The change itself is saved, and the Dot has to hear that.
        console.error(
          'A change could not be noted, so it cannot be taken back:',
          error instanceof Error ? error.message : 'unknown error',
        );
      }
      return written;
    };
  }

  private note(
    { turnId, threadId }: Turn,
    kind: ChangedKind,
    { id, spaceId }: { id: string; spaceId: string },
    stampBefore: string,
    before: Snapshot | undefined,
  ) {
    const shelf = this.shelves[kind];
    const stamp = shelf.stamp(spaceId, id);
    if (stamp === stampBefore) return;
    const name = shelf.snapshot(spaceId, id)!.name;
    const earlier = this.rows(turnId).find(
      (row) => row.kind === kind && row.itemId === id,
    );
    if (earlier) {
      this.db
        .prepare(
          'UPDATE space_changes SET stamp=?, name=? WHERE turnId=? AND kind=? AND itemId=?',
        )
        .run(
          earlier.stamp === stampBefore ? stamp : MIXED,
          name,
          turnId,
          kind,
          id,
        );
      return;
    }
    this.db
      .prepare(
        `INSERT INTO space_changes(turnId, kind, itemId, spaceId, threadId, name, created, stamp, other, data, size, changedAt)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
      )
      .run(
        turnId,
        kind,
        id,
        spaceId,
        threadId,
        name,
        +!before,
        stamp,
        ...stored(before),
        this.now(),
      );
    this.prune();
  }

  private prune() {
    this.db
      .prepare('DELETE FROM space_changes WHERE changedAt<?')
      .run(this.now() - KEEP_DAYS * 86_400_000);
    const turns = this.db
      .prepare(
        'SELECT turnId, SUM(size) AS size FROM space_changes GROUP BY turnId ORDER BY MAX(rowid) DESC',
      )
      .all();
    let total = 0;
    turns.forEach(({ turnId, size }, index) => {
      total += Number(size);
      if (index && total > this.keepBytes)
        this.db
          .prepare('DELETE FROM space_changes WHERE turnId=?')
          .run(String(turnId));
    });
  }

  /** The chats in which Dots wrote this page or file. What was taken back is not in it any more. */
  writtenIn(kind: ChangedKind, id: string): string[] {
    return this.db
      .prepare(
        'SELECT DISTINCT threadId FROM space_changes WHERE kind=? AND itemId=? AND takenBackAt IS NULL',
      )
      .all(kind, id)
      .map(({ threadId }) => String(threadId));
  }

  private rows(turnId: string): Row[] {
    return this.db
      .prepare(
        `SELECT ${COLUMNS} FROM space_changes WHERE turnId=? ORDER BY rowid`,
      )
      .all(turnId) as unknown as Row[];
  }

  private asLeft({ kind, spaceId, itemId, stamp }: Row) {
    return this.shelves[kind].stamp(spaceId, itemId) === stamp;
  }

  list(turnId: string): SpaceChange[] {
    return this.rows(turnId).map((row) => ({
      kind: row.kind,
      id: row.itemId,
      spaceId: row.spaceId,
      space: this.spaceName(row.spaceId),
      name: row.name,
      created: !!row.created,
      takenBack: row.takenBackAt !== null,
      changedSince: !this.asLeft(row),
    }));
  }

  count(turnId: string): ChangeCount {
    const row = this.db
      .prepare(
        'SELECT COUNT(*) AS total, COUNT(takenBackAt) AS takenBack FROM space_changes WHERE turnId=?',
      )
      .get(turnId)!;
    return { total: Number(row.total), takenBack: Number(row.takenBack) };
  }

  /** Takes changes back, or brings them back. What somebody changed since stays, unless it is named. */
  move(turnId: string, { back, ids, anyway }: TakeBackRequest) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const rows = this.rows(turnId);
      // Looked at before anything moves: removing a page also moves the pages under it.
      const asLeft = new Set(rows.filter((row) => this.asLeft(row)));
      const chosen = rows.filter(
        (row) =>
          (row.takenBackAt === null) === back &&
          (!ids || ids.includes(row.itemId)) &&
          (asLeft.has(row) || (anyway && ids)),
      );
      const moved = new Set<Row>();
      const put = (row: Row) => {
        if (moved.has(row)) return;
        moved.add(row);
        const parentId =
          row.other && (JSON.parse(row.other) as Snapshot).parentId;
        // A page has to be there before what stands under it.
        const parent = chosen.find(({ itemId }) => itemId === parentId);
        if (parent) put(parent);
        this.swap(row, back);
      };
      chosen.forEach(put);
      for (const row of rows)
        if (moved.has(row) || asLeft.has(row))
          this.db
            .prepare(
              'UPDATE space_changes SET stamp=? WHERE turnId=? AND kind=? AND itemId=?',
            )
            .run(
              this.shelves[row.kind].stamp(row.spaceId, row.itemId),
              turnId,
              row.kind,
              row.itemId,
            );
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private swap({ turnId, kind, itemId, spaceId, other }: Row, back: boolean) {
    const shelf = this.shelves[kind];
    const current = shelf.snapshot(spaceId, itemId);
    const key = [turnId, kind, itemId];
    const { data } = this.db
      .prepare(
        'SELECT data FROM space_changes WHERE turnId=? AND kind=? AND itemId=?',
      )
      .get(...key) as { data: Uint8Array | null };
    shelf.putBack(
      spaceId,
      itemId,
      other && data
        ? { ...(JSON.parse(other) as Omit<Snapshot, 'data'>), data }
        : null,
    );
    this.db
      .prepare(
        'UPDATE space_changes SET other=?, data=?, size=?, takenBackAt=? WHERE turnId=? AND kind=? AND itemId=?',
      )
      .run(...stored(current), back ? this.now() : null, ...key);
  }

  /** What the owner took back in this chat, newest first: the Dot should not do it again. */
  takenBack(threadId: string): string[] {
    return this.db
      .prepare(
        'SELECT kind, name, created FROM space_changes WHERE threadId=? AND takenBackAt IS NOT NULL ORDER BY takenBackAt DESC LIMIT ?',
      )
      .all(threadId, TOLD_MAX)
      .map(
        ({ kind, name, created }) =>
          `${created ? 'new' : 'changed'} ${String(kind)} ${JSON.stringify(name)}`,
      );
  }

  /** The owner deleted it for good, so no copy stays either. */
  forget(kind: ChangedKind, id: string) {
    this.db
      .prepare('DELETE FROM space_changes WHERE kind=? AND itemId=?')
      .run(kind, id);
  }
}

/** A state as its columns: `other`, `data` and `size`. */
function stored(
  state: Snapshot | undefined,
): [string | null, Uint8Array | null, number] {
  if (!state) return [null, null, 0];
  const { data, ...other } = state;
  return [JSON.stringify(other), data, data.byteLength];
}
