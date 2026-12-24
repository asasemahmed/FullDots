// Writes the morning brief when its time comes. It covers what finished since the last brief the owner
// closed, so one that nobody opened is not lost: the next one takes its place and holds it too.
import type { MorningBrief } from '../../shared/brief.js';
import {
  nextClockRun,
  type ClockSchedule,
} from '../../shared/clock-schedule.js';
import type { Notify } from '../notify.js';
import type { BriefStore } from './store.js';
import { briefText, writeBrief, type BriefRecords } from './write.js';

const CHECK_EVERY_MS = 15_000;
const DAY_MS = 86_400_000;
/** After a long absence the Inbox itself is the better list. */
const DAYS_BACK = 7;

export interface BriefServiceDeps {
  store: BriefStore;
  records: () => BriefRecords;
  /** How many things wait for the owner now. */
  needsYou: () => number;
  notify: Notify;
  /** Called after every change; the platform emits `inbox.changed`. */
  changed: () => void;
  now?: () => number;
  log?: (line: string) => void;
}

export class BriefService {
  private readonly now: () => number;
  private readonly log: (line: string) => void;
  private timer?: ReturnType<typeof setInterval>;

  constructor(private deps: BriefServiceDeps) {
    this.now = deps.now ?? Date.now;
    this.log = deps.log ?? ((line) => console.error(line));
  }

  start() {
    if (this.timer) return;
    this.tick();
    this.timer = setInterval(() => this.tick(), CHECK_EVERY_MS);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
    this.timer = undefined;
  }

  get(): MorningBrief {
    const { clock, latest } = this.deps.store.get();
    return { clock, latest };
  }

  /** Sets the days and the time, or switches it off with null. The first brief comes at once, as an example. */
  schedule(clock: ClockSchedule | null): MorningBrief {
    const { store } = this.deps;
    const wasOff = !store.get().clock;
    store.setClock(clock, clock && nextClockRun(clock, this.now()));
    if (clock && wasOff) this.write(clock);
    this.deps.changed();
    return this.get();
  }

  /** The owner has read the latest brief. */
  close(): MorningBrief {
    const { latest } = this.deps.store.get();
    if (latest) {
      this.deps.store.setLatest(null, latest.at);
      this.deps.changed();
    }
    return this.get();
  }

  /** Writes the brief when it is due. Never throws: it runs on a timer. */
  tick() {
    try {
      const { clock, nextAt } = this.deps.store.get();
      const now = this.now();
      if (!clock || nextAt === null || nextAt > now) return;
      // Moved first: a brief that cannot be written is not tried again every few seconds.
      this.deps.store.setClock(clock, nextClockRun(clock, now));
      const text = this.write(clock);
      this.deps.changed();
      if (text)
        this.deps
          .notify({ title: 'Your morning brief', text, url: '/#/inbox' })
          .catch((error: unknown) => this.failed(error));
    } catch (error) {
      this.failed(error);
    }
  }

  /** Stores the brief and returns it in short; undefined on a day with nothing to say. */
  private write({ timeZone }: ClockSchedule): string | undefined {
    const { store, records, needsYou } = this.deps;
    const { latest, coveredTo } = store.get();
    const now = this.now();
    const since = Math.max(
      latest?.since ?? coveredTo ?? now - DAY_MS,
      now - DAYS_BACK * DAY_MS,
    );
    const brief = writeBrief(records(), { now, since, timeZone });
    const text = briefText(brief, needsYou(), timeZone);
    store.setLatest(text ? brief : null, text ? coveredTo : now);
    return text || undefined;
  }

  private failed(error: unknown) {
    this.log(
      `The morning brief failed: ${error instanceof Error ? error.message : 'unknown error'}`,
    );
  }
}
