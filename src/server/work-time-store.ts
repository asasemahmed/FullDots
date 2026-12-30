import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { WorkTime } from '../shared/work-times.js';

/** What jobs in a Space were expected to take and what they took. Only the owner writes here. */
export class WorkTimeStore {
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS work_times(id TEXT PRIMARY KEY, spaceId TEXT NOT NULL, type TEXT NOT NULL,
      name TEXT NOT NULL, expectedMinutes INTEGER NOT NULL, tookMinutes INTEGER, createdAt INTEGER NOT NULL, finishedAt INTEGER);
      CREATE INDEX IF NOT EXISTS work_times_space ON work_times(spaceId, createdAt);`);
  }

  /** Newest first. */
  list(spaceId: string): WorkTime[] {
    return this.db
      .prepare(
        'SELECT * FROM work_times WHERE spaceId=? ORDER BY createdAt DESC, rowid DESC',
      )
      .all(spaceId) as unknown as WorkTime[];
  }

  get(id: string): WorkTime | undefined {
    return this.db.prepare('SELECT * FROM work_times WHERE id=?').get(id) as
      WorkTime | undefined;
  }

  add(
    job: Pick<
      WorkTime,
      'spaceId' | 'type' | 'name' | 'expectedMinutes' | 'tookMinutes'
    >,
  ): WorkTime {
    const id = randomUUID();
    const now = this.now();
    this.db
      .prepare(
        'INSERT INTO work_times(id,spaceId,type,name,expectedMinutes,tookMinutes,createdAt,finishedAt) VALUES (?,?,?,?,?,?,?,?)',
      )
      .run(
        id,
        job.spaceId,
        job.type,
        job.name,
        job.expectedMinutes,
        job.tookMinutes,
        now,
        job.tookMinutes === null ? null : now,
      );
    return this.get(id)!;
  }

  /** Finishes a job, or corrects how long a finished one took. */
  finish(id: string, tookMinutes: number): WorkTime | undefined {
    this.db
      .prepare(
        'UPDATE work_times SET tookMinutes=?, finishedAt=COALESCE(finishedAt, ?) WHERE id=?',
      )
      .run(tookMinutes, this.now(), id);
    return this.get(id);
  }

  remove(id: string): boolean {
    return (
      Number(
        this.db.prepare('DELETE FROM work_times WHERE id=?').run(id).changes,
      ) > 0
    );
  }
}
