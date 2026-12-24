// The one row of the morning brief: when it comes, and the latest one until its owner closes it.
import type { DatabaseSync } from 'node:sqlite';
import type { Brief, BriefList, MorningBrief } from '../../shared/brief.js';
import type { ClockSchedule } from '../../shared/clock-schedule.js';

export interface BriefRow extends MorningBrief {
  nextAt: number | null;
  /** What finished before this has been in a brief that is closed. */
  coveredTo: number | null;
}

const parsed = <T>(text: unknown): T | null =>
  typeof text === 'string' ? (JSON.parse(text) as T) : null;

export class BriefStore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS morning_brief(id INTEGER PRIMARY KEY CHECK(id=1), clock TEXT, nextAt INTEGER,
      coveredTo INTEGER, latest TEXT);
      INSERT OR IGNORE INTO morning_brief(id) VALUES (1);`);
  }

  get(): BriefRow {
    const row = this.db.prepare('SELECT * FROM morning_brief').get()!;
    return {
      clock: parsed<ClockSchedule>(row.clock),
      latest: parsed<Brief>(row.latest),
      nextAt: row.nextAt === null ? null : Number(row.nextAt),
      coveredTo: row.coveredTo === null ? null : Number(row.coveredTo),
    };
  }

  setClock(clock: ClockSchedule | null, nextAt: number | null) {
    this.db
      .prepare('UPDATE morning_brief SET clock=?, nextAt=?')
      .run(clock && JSON.stringify(clock), nextAt);
  }

  /** Takes the lines of a deleted conversation out of the latest brief. */
  forgetThread(threadId: string) {
    const { latest, coveredTo } = this.get();
    if (!latest) return;
    const without = ({ lines, count }: BriefList): BriefList => {
      const kept = lines.filter((line) => line.threadId !== threadId);
      return { lines: kept, count: count - (lines.length - kept.length) };
    };
    this.setLatest(
      {
        ...latest,
        finished: without(latest.finished),
        today: without(latest.today),
      },
      coveredTo,
    );
  }

  setLatest(latest: Brief | null, coveredTo: number | null) {
    this.db
      .prepare('UPDATE morning_brief SET latest=?, coveredTo=?')
      .run(latest && JSON.stringify(latest), coveredTo);
  }
}
