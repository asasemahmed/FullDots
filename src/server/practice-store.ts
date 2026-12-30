// Practice jobs and their tries. A try's text is written once and never changes afterwards, so the
// owner compares what the Dot wrote without having seen their version.
import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  PRACTICE_GOOD_IN_A_ROW,
  PRACTICE_TRIES_NEEDED,
  type PracticeJob,
  type PracticeStatus,
  type PracticeTry,
  type PracticeVerdict,
} from '../shared/practice.js';

type Row = Record<string, unknown>;
const toTry = (row: Row): PracticeTry =>
  ({ ...row, noteIds: JSON.parse(String(row.noteIds)) }) as PracticeTry;

export class PracticeStore {
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS practice_jobs(id TEXT PRIMARY KEY, spaceId TEXT NOT NULL, dotId TEXT NOT NULL, name TEXT NOT NULL, instructions TEXT NOT NULL, status TEXT NOT NULL, provenSince INTEGER NOT NULL DEFAULT 0, createdAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS practice_tries(id TEXT PRIMARY KEY, jobId TEXT NOT NULL, pageId TEXT NOT NULL, pageTitle TEXT NOT NULL, noteIds TEXT NOT NULL, status TEXT NOT NULL, attempt TEXT NOT NULL DEFAULT '', ownerText TEXT, verdict TEXT, comment TEXT NOT NULL DEFAULT '', changedLines INTEGER, error TEXT, createdAt INTEGER NOT NULL, judgedAt INTEGER);
      CREATE INDEX IF NOT EXISTS practice_tries_job ON practice_tries(jobId, createdAt);`);
    // The model call lives in this process, so a try that was being written died with the last one.
    db.prepare(
      "UPDATE practice_tries SET status='failed', error='FullDots restarted while the Dot was writing.' WHERE status='writing'",
    ).run();
  }

  private toJob(row: Row): PracticeJob {
    return {
      id: String(row.id),
      spaceId: String(row.spaceId),
      dotId: String(row.dotId),
      name: String(row.name),
      instructions: String(row.instructions),
      status: row.status as PracticeStatus,
      createdAt: Number(row.createdAt),
      tries: this.db
        .prepare(
          'SELECT * FROM practice_tries WHERE jobId=? ORDER BY createdAt DESC, rowid DESC',
        )
        .all(String(row.id))
        .map(toTry),
    };
  }

  list(spaceId: string): PracticeJob[] {
    return this.db
      .prepare('SELECT * FROM practice_jobs WHERE spaceId=? ORDER BY createdAt')
      .all(spaceId)
      .map((row) => this.toJob(row));
  }

  job(id: string): PracticeJob | undefined {
    const row = this.db
      .prepare('SELECT * FROM practice_jobs WHERE id=?')
      .get(id);
    return row && this.toJob(row);
  }

  create(input: {
    spaceId: string;
    dotId: string;
    name: string;
    instructions: string;
  }): PracticeJob {
    const id = randomUUID();
    this.db
      .prepare(
        "INSERT INTO practice_jobs(id,spaceId,dotId,name,instructions,status,createdAt) VALUES (?,?,?,?,?,'practising',?)",
      )
      .run(
        id,
        input.spaceId,
        input.dotId,
        input.name,
        input.instructions,
        this.now(),
      );
    return this.job(id)!;
  }

  delete(id: string): boolean {
    this.db.prepare('DELETE FROM practice_tries WHERE jobId=?').run(id);
    return (
      this.db.prepare('DELETE FROM practice_jobs WHERE id=?').run(id).changes >
      0
    );
  }

  try(id: string): PracticeTry | undefined {
    const row = this.db
      .prepare('SELECT * FROM practice_tries WHERE id=?')
      .get(id);
    return row && toTry(row);
  }

  /** Tries a Dot started since a time, for its daily limit. */
  triesSince(dotId: string, since: number): number {
    return Number(
      this.db
        .prepare(
          'SELECT count(*) AS n FROM practice_tries t JOIN practice_jobs j ON j.id=t.jobId WHERE j.dotId=? AND t.createdAt>=?',
        )
        .get(dotId, since)!.n,
    );
  }

  start(input: {
    jobId: string;
    pageId: string;
    pageTitle: string;
    noteIds: string[];
  }): PracticeTry {
    const id = randomUUID();
    this.db
      .prepare(
        "INSERT INTO practice_tries(id,jobId,pageId,pageTitle,noteIds,status,createdAt) VALUES (?,?,?,?,?,'writing',?)",
      )
      .run(
        id,
        input.jobId,
        input.pageId,
        input.pageTitle,
        JSON.stringify(input.noteIds),
        this.now(),
      );
    return this.try(id)!;
  }

  /** Stores what the Dot wrote. Only once: a try that is not being written stays as it is. */
  seal(id: string, attempt: string) {
    this.db
      .prepare(
        "UPDATE practice_tries SET attempt=?, status='ready' WHERE id=? AND status='writing'",
      )
      .run(attempt, id);
  }

  fail(id: string, error: string) {
    this.db
      .prepare(
        "UPDATE practice_tries SET error=?, status='failed' WHERE id=? AND status='writing'",
      )
      .run(error, id);
  }

  /** Records the owner's verdict, and lets the Dot ask for the job once it has the proof. */
  judge(
    id: string,
    input: {
      ownerText: string;
      changedLines: number;
      verdict: PracticeVerdict;
      comment: string;
    },
  ): PracticeJob {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const item = this.try(id)!;
      this.db
        .prepare(
          "UPDATE practice_tries SET ownerText=?, changedLines=?, verdict=?, comment=?, judgedAt=?, status='judged' WHERE id=?",
        )
        .run(
          input.ownerText,
          input.changedLines,
          input.verdict,
          input.comment,
          this.now(),
          id,
        );
      if (this.proven(item.jobId))
        this.db
          .prepare(
            "UPDATE practice_jobs SET status='offered' WHERE id=? AND status='practising'",
          )
          .run(item.jobId);
      this.db.exec('COMMIT');
      return this.job(item.jobId)!;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Enough judged tries on different pages since the last time the job was taken back, the latest all good. */
  proven(jobId: string): boolean {
    const rows = this.db
      .prepare(
        "SELECT pageId, verdict FROM practice_tries WHERE jobId=? AND status='judged' AND judgedAt>(SELECT provenSince FROM practice_jobs WHERE id=?) ORDER BY judgedAt DESC, rowid DESC",
      )
      .all(jobId, jobId);
    // Trying the same page again proves nothing new: its latest try counts.
    const pages = new Map<string, unknown>();
    for (const row of rows)
      if (!pages.has(String(row.pageId)))
        pages.set(String(row.pageId), row.verdict);
    const verdicts = [...pages.values()];
    return (
      verdicts.length >= PRACTICE_TRIES_NEEDED &&
      verdicts
        .slice(0, PRACTICE_GOOD_IN_A_ROW)
        .every((verdict) => verdict === 'good')
    );
  }

  decide(id: string, accept: boolean): PracticeJob {
    this.db
      .prepare('UPDATE practice_jobs SET status=? WHERE id=?')
      .run(accept ? 'accepted' : 'declined', id);
    return this.job(id)!;
  }

  /** Back to practice. The Dot needs new proof before it may ask again. */
  takeBack(id: string): PracticeJob {
    this.db
      .prepare(
        "UPDATE practice_jobs SET status='practising', provenSince=? WHERE id=?",
      )
      .run(this.now(), id);
    return this.job(id)!;
  }
}
