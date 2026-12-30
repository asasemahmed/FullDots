import { DatabaseSync } from 'node:sqlite';
import { CodingSessions } from './agents/coding-sessions.js';
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { redactForStorage } from './redaction.js';
import {
  clockText,
  nextClockRun,
  type ClockSchedule,
} from '../shared/clock-schedule.js';
import { limitText, type RunLimit } from '../shared/costs.js';
import type { OutsideSource } from '../shared/outside-text.js';
import type {
  Action,
  Detail,
  Memory,
  Result,
  Run,
  RunMark,
  Settings,
  Task,
  TaskEvent,
  TaskKind,
} from '../shared/types.js';

export type Claim = Task & { lease: string };
export interface NewTask {
  kind?: TaskKind;
  intervalSeconds?: number | null;
  /** Runs at a time of day instead of on an interval; the first run waits for that time. */
  clock?: ClockSchedule | null;
  maxRuns?: number | null;
  triggerId?: string | null;
  holdOutgoing?: boolean;
  /** The Dot that made it. */
  createdBy?: string | null;
  wroteAfter?: OutsideSource[] | null;
}
/** A task as it was set up, without its runs: enough to put it back. */
export type TaskSetup = Pick<
  Task,
  | 'prompt'
  | 'kind'
  | 'intervalSeconds'
  | 'clock'
  | 'maxRuns'
  | 'holdOutgoing'
  | 'runLimit'
  | 'createdBy'
  | 'wroteAfter'
  | 'runCount'
  | 'summary'
> & { state: 'on' | 'paused' | 'stopped' | 'cancelled' };
export const setupOf = (task: Task): TaskSetup => ({
  prompt: task.prompt,
  kind: task.kind,
  intervalSeconds: task.intervalSeconds,
  clock: task.clock,
  maxRuns: task.maxRuns,
  holdOutgoing: task.holdOutgoing,
  runLimit: task.runLimit,
  createdBy: task.createdBy,
  wroteAfter: task.wroteAfter,
  runCount: task.runCount,
  summary: task.summary,
  state:
    task.status === 'paused' || task.status === 'cancelled'
      ? task.status
      : task.nextRunAt !== null || isActive(task)
        ? 'on'
        : 'stopped',
});
const isActive = ({ status }: Pick<Task, 'status'>) =>
  status === 'running' || status === 'queued';
const isOver = ({ status }: Pick<Task, 'status'>) =>
  status === 'failed' || status === 'interrupted';
/** How a task repeats: seconds after each run, a time of day, or not at all. */
export type Repeat = number | ClockSchedule | null;
/** The next run of a repeating task whose run ended at `now`. */
const nextRun = (
  task: Pick<Task, 'intervalSeconds' | 'clock'>,
  now: number,
): number | null =>
  task.clock
    ? nextClockRun(task.clock, now)
    : task.intervalSeconds
      ? now + task.intervalSeconds * 1000
      : null;
/** This many failed runs in a row switch a schedule off. */
export const FAILED_RUNS_MAX = 10;
/**
 * The next run after a failed one. A time of day keeps its time. An interval waits at least 1, 2, 4,
 * 8 … minutes, so an outage of an hour does not use up a schedule that runs every minute.
 */
const nextTry = (
  task: Pick<Task, 'intervalSeconds' | 'clock'>,
  failures: number,
  now: number,
): number | null =>
  task.clock
    ? nextRun(task, now)
    : task.intervalSeconds
      ? now +
        Math.max(task.intervalSeconds * 1000, 2 ** (failures - 1) * 60_000)
      : null;
const toTask = (row: unknown): Task => {
  const task = row as Omit<
    Task,
    'clock' | 'holdOutgoing' | 'runLimit' | 'wroteAfter'
  > & {
    clock: string | null;
    holdOutgoing: number;
    runLimit: string | null;
    wroteAfter: string | null;
  };
  return {
    ...task,
    clock: task.clock ? (JSON.parse(task.clock) as ClockSchedule) : null,
    holdOutgoing: !!task.holdOutgoing,
    runLimit: task.runLimit ? (JSON.parse(task.runLimit) as RunLimit) : null,
    wroteAfter: task.wroteAfter
      ? (JSON.parse(task.wroteAfter) as OutsideSource[])
      : null,
  };
};
/** A goal its Dot marked done has no next run. */
const achieved = (task: Pick<Task, 'kind' | 'summary'>) =>
  task.kind === 'goal' && !!task.summary;
/** The task runs again after this run. */
const goesOn = (
  task: Pick<Task, 'intervalSeconds' | 'clock' | 'kind' | 'summary'>,
) => (!!task.intervalSeconds || !!task.clock) && !achieved(task);
/** The task ran as often as its owner allowed ("Stop after"). */
const limitReached = (task: Pick<Task, 'maxRuns' | 'runCount'>) =>
  task.maxRuns !== null && task.runCount >= task.maxRuns;
/** Work planned for one moment, such as tomorrow at nine: a week later it would be the same run again. */
const oneMoment = (task: Pick<Task, 'clock' | 'maxRuns'>) =>
  !!task.clock && task.maxRuns === 1;
const MAX_BOUND_EXCLUDES = 30_000;
// Columns added after the first release; ALTER TABLE keeps existing rows and their ids.
const TASK_COLUMNS: [string, string][] = [
  ['kind', "TEXT NOT NULL DEFAULT 'once'"],
  ['runCount', 'INTEGER NOT NULL DEFAULT 0'],
  ['maxRuns', 'INTEGER'],
  ['lastRunAt', 'INTEGER'],
  ['triggerId', 'TEXT'],
  ['summary', 'TEXT'],
  ['clock', 'TEXT'],
  ['failures', 'INTEGER NOT NULL DEFAULT 0'],
  ['holdOutgoing', 'INTEGER NOT NULL DEFAULT 0'],
  ['runLimit', 'TEXT'],
  ['createdBy', 'TEXT'],
  ['wroteAfter', 'TEXT'],
];
const defaults: Settings = {
  name: 'Dot',
  paused: false,
  researchAllowed: true,
  memoryAllowed: true,
};
export class Store {
  private db: DatabaseSync;
  readonly codingSessions: CodingSessions;
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY CHECK(id=1), value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, prompt TEXT NOT NULL, status TEXT NOT NULL, intervalSeconds INTEGER, nextRunAt INTEGER, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, error TEXT, lease TEXT, leaseUntil INTEGER,
        kind TEXT NOT NULL DEFAULT 'once', runCount INTEGER NOT NULL DEFAULT 0, maxRuns INTEGER, lastRunAt INTEGER, triggerId TEXT, summary TEXT, clock TEXT, failures INTEGER NOT NULL DEFAULT 0, holdOutgoing INTEGER NOT NULL DEFAULT 0, runLimit TEXT,
        createdBy TEXT, wroteAfter TEXT);
      CREATE TABLE IF NOT EXISTS runs (id TEXT PRIMARY KEY, taskId TEXT NOT NULL, status TEXT NOT NULL, startedAt INTEGER NOT NULL, finishedAt INTEGER, result TEXT, error TEXT);
      CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY AUTOINCREMENT, taskId TEXT NOT NULL, runId TEXT, text TEXT NOT NULL, createdAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS memories (id TEXT PRIMARY KEY, text TEXT NOT NULL, createdAt INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS tasks_due ON tasks(status, nextRunAt);
      CREATE INDEX IF NOT EXISTS runs_task ON runs(taskId, startedAt);
      CREATE INDEX IF NOT EXISTS events_task ON events(taskId, id);`);
    this.db
      .prepare('INSERT OR IGNORE INTO settings VALUES (1, ?)')
      .run(JSON.stringify(defaults));
    this.migrateTasks();
    this.codingSessions = new CodingSessions(this.db);
  }
  private migrateTasks() {
    const present = new Set(
      (
        this.db.prepare('PRAGMA table_info(tasks)').all() as {
          name: string;
        }[]
      ).map((column) => column.name),
    );
    const missing = TASK_COLUMNS.filter(([name]) => !present.has(name));
    if (!missing.length) return;
    // A database from before these columns: add them in one write.
    this.transaction(() => {
      for (const [name, type] of missing)
        this.db.exec(`ALTER TABLE tasks ADD COLUMN ${name} ${type}`);
      if (!present.has('kind'))
        this.db.exec(
          "UPDATE tasks SET kind='repeat' WHERE intervalSeconds IS NOT NULL",
        );
    });
  }
  close() {
    this.db.close();
  }
  private transaction<T>(fn: () => T): T {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = fn();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  settings(): Settings {
    const row = this.db
      .prepare('SELECT value FROM settings WHERE id=1')
      .get() as { value: string };
    return JSON.parse(row.value) as Settings;
  }
  updateSettings(patch: Partial<Settings>): Settings {
    return this.transaction(() => {
      const previous = this.settings();
      const settings = { ...previous, ...patch };
      this.db
        .prepare('UPDATE settings SET value=? WHERE id=1')
        .run(JSON.stringify(settings));
      if (
        (!previous.paused && settings.paused) ||
        (previous.researchAllowed && !settings.researchAllowed) ||
        (previous.memoryAllowed && !settings.memoryAllowed) ||
        !!previous.composioAllowed !== !!settings.composioAllowed
      ) {
        const running = this.tasks().filter((t) => t.status === 'running');
        for (const task of running) {
          this.cutOff(
            task.id,
            'Run interrupted because settings changed. Review completed effects before retrying.',
          );
        }
      }
      return settings;
    });
  }
  tasks(): Task[] {
    return this.db
      .prepare('SELECT * FROM tasks ORDER BY createdAt DESC')
      .all()
      .map(toTask);
  }
  task(id: string): Task | undefined {
    const row = this.db.prepare('SELECT * FROM tasks WHERE id=?').get(id);
    return row ? toTask(row) : undefined;
  }
  createTask(prompt: string, options: number | null | NewTask = null): Task {
    const input: NewTask =
      typeof options === 'number' || options === null
        ? { intervalSeconds: options }
        : options;
    const clock = input.clock ?? null;
    const intervalSeconds = clock ? null : (input.intervalSeconds ?? null);
    const kind: TaskKind =
      input.kind ?? (intervalSeconds || clock ? 'repeat' : 'once');
    if ((kind === 'goal' || kind === 'check') && !intervalSeconds && !clock)
      throw new Error(`A ${kind} needs an interval or a time of day.`);
    const now = Date.now();
    // An interval counts from the first run, which starts now. A time of day is waited for, in the
    // state a repeat has between two runs.
    const status = clock ? 'completed' : 'queued';
    const id = randomUUID();
    this.db
      .prepare(
        `INSERT INTO tasks (id, prompt, status, intervalSeconds, clock, nextRunAt, createdAt, updatedAt, kind, maxRuns, triggerId, holdOutgoing, createdBy, wroteAfter)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        prompt,
        status,
        intervalSeconds,
        clock ? JSON.stringify(clock) : null,
        clock ? nextClockRun(clock, now) : null,
        now,
        now,
        kind,
        input.maxRuns ?? null,
        input.triggerId ?? null,
        input.holdOutgoing ? 1 : 0,
        input.createdBy ?? null,
        input.wroteAfter ? JSON.stringify(input.wroteAfter) : null,
      );
    this.event(
      id,
      null,
      kind === 'goal'
        ? 'Goal added. The Dot works on it until it is achieved.'
        : kind === 'event'
          ? 'Started by a trigger.'
          : clock
            ? `Scheduled: ${clockText(clock)}.`
            : 'Task added to the queue.',
    );
    return this.task(id)!;
  }
  /** The newest runs of every task, the oldest first, without what they found. */
  recentRuns(each = 12): RunMark[] {
    return this.db
      .prepare(
        `SELECT id, taskId, status, startedAt, finishedAt FROM (
           SELECT *, ROW_NUMBER() OVER (PARTITION BY taskId ORDER BY startedAt DESC, rowid DESC) AS place FROM runs
         ) WHERE place<=? ORDER BY startedAt, id`,
      )
      .all(each) as unknown as RunMark[];
  }
  /** Every run since then, the newest first, with the task it belongs to. */
  runsSince(
    since: number,
  ): (Pick<Run, 'taskId' | 'status' | 'error'> &
    Pick<Task, 'prompt' | 'kind'>)[] {
    return this.db
      .prepare(
        `SELECT r.taskId, r.status, r.error, t.prompt, t.kind FROM runs r JOIN tasks t ON t.id=r.taskId
         WHERE r.startedAt>=? ORDER BY r.startedAt DESC, r.rowid DESC`,
      )
      .all(since) as never;
  }
  detail(id: string): Detail | undefined {
    const task = this.task(id);
    if (!task) return undefined;
    const rows = this.db
      .prepare(
        'SELECT * FROM runs WHERE taskId=? ORDER BY startedAt DESC, rowid DESC',
      )
      .all(id) as unknown as (Omit<Run, 'result'> & {
      result: string | null;
    })[];
    return {
      task,
      runs: rows.map((row) => ({
        ...row,
        result: row.result ? (JSON.parse(row.result) as Result) : null,
      })),
      events: this.db
        .prepare('SELECT * FROM events WHERE taskId=? ORDER BY id')
        .all(id) as unknown as TaskEvent[],
    };
  }
  event(taskId: string, runId: string | null, text: string) {
    this.db
      .prepare(
        'INSERT INTO events (taskId, runId, text, createdAt) VALUES (?, ?, ?, ?)',
      )
      .run(taskId, runId, text, Date.now());
  }
  private invalidate(task: Task, status: string, reason: string) {
    const now = Date.now();
    if (task.lease)
      this.db
        .prepare(
          "UPDATE runs SET status='interrupted', finishedAt=?, error=? WHERE id=? AND status='running'",
        )
        .run(now, reason, task.lease);
    this.db
      .prepare(
        'UPDATE tasks SET status=?, lease=NULL, leaseUntil=NULL, updatedAt=?, error=? WHERE id=?',
      )
      .run(status, now, status === 'interrupted' ? reason : null, task.id);
    this.event(task.id, task.lease, reason);
  }
  /**
   * Ends a run in the middle. Some of its work may be done already, so this run is never repeated by
   * itself, but a repeating task runs again at its next regular time. `stopped`: FullDots itself stopped.
   * That counts as a failed run, so that a task that ends FullDots each time is switched off like others.
   */
  private cutOff(
    id: string,
    reason: string,
    stopped = false,
    now = Date.now(),
  ): Task {
    const task = this.task(id)!;
    this.invalidate(task, 'interrupted', reason);
    const repeats = goesOn(task) && !limitReached(task);
    const failures = repeats ? task.failures + (stopped ? 1 : 0) : 0;
    const next =
      !repeats || oneMoment(task) || failures >= FAILED_RUNS_MAX
        ? null
        : stopped
          ? nextTry(task, failures, now)
          : nextRun(task, now);
    this.db
      .prepare('UPDATE tasks SET nextRunAt=?, failures=? WHERE id=?')
      .run(next, failures, id);
    if (repeats) this.afterBadRun(id, next, failures);
    return this.task(id)!;
  }
  /** Says in the history of a repeating task what becomes of its schedule. */
  private afterBadRun(id: string, next: number | null, failures: number) {
    this.event(
      id,
      null,
      next
        ? 'The schedule goes on with the next run.'
        : failures < FAILED_RUNS_MAX
          ? 'It was planned for one time, so it waits for you.'
          : `Schedule switched off after ${failures} failed runs in a row.`,
    );
  }
  action(id: string, action: Action): Task | undefined {
    return this.transaction(() => {
      const task = this.task(id);
      if (!task) return undefined;
      if (action === 'run' && task.status === 'running') return task;
      // A paused task that runs at a time of day goes back to waiting for it, not to work now.
      const resumed =
        action === 'run' &&
        task.status === 'paused' &&
        !!task.clock &&
        !achieved(task) &&
        !limitReached(task);
      const status = resumed
        ? 'completed'
        : action === 'run'
          ? 'queued'
          : action === 'pause'
            ? 'paused'
            : 'cancelled';
      this.invalidate(
        task,
        status,
        resumed
          ? `Schedule resumed: ${clockText(task.clock!)}.`
          : action === 'run'
            ? 'Task queued for a new run.'
            : `Task ${status}.`,
      );
      this.db
        .prepare(
          'UPDATE tasks SET error=NULL, failures=0, nextRunAt=? WHERE id=?',
        )
        .run(resumed ? nextRun(task, Date.now()) : null, id);
      return this.task(id);
    });
  }
  schedule(id: string, repeat: Repeat): Task | undefined {
    const task = this.task(id);
    if (!task) return undefined;
    const now = Date.now();
    const intervalSeconds = typeof repeat === 'number' ? repeat || null : null;
    const clock = typeof repeat === 'number' ? null : repeat;
    // A goal that is achieved, or a task at its run limit, keeps the new schedule but stays finished.
    const over = achieved(task) || limitReached(task);
    // A schedule goes on after a failed or cut-off run, unless too many in a row switched it off.
    const waiting =
      task.status === 'completed' || (isOver(task) && task.nextRunAt !== null);
    const next =
      waiting && !over ? nextRun({ intervalSeconds, clock }, now) : null;
    this.db
      .prepare(
        'UPDATE tasks SET intervalSeconds=?, clock=?, nextRunAt=?, updatedAt=? WHERE id=?',
      )
      .run(
        intervalSeconds,
        clock ? JSON.stringify(clock) : null,
        next,
        now,
        id,
      );
    const what = clock
      ? `Runs ${clockText(clock)}`
      : `Repeats every ${(intervalSeconds ?? 0) / 60} minutes after a run`;
    this.event(
      id,
      null,
      !clock && !intervalSeconds
        ? 'Repeat schedule removed.'
        : over
          ? `${clock ? `Set to ${clockText(clock)}` : `Interval set to ${intervalSeconds! / 60} minutes`}. No run is planned: ${achieved(task) ? 'the goal is achieved' : 'the run limit is reached'}.`
          : `${what}.`,
    );
    return this.task(id);
  }
  /**
   * Sets a task up like this in one write: how a change of a Dot is made, and how it is undone. A run
   * that is under way goes on, and the task then continues as it is set up now. A task that was
   * deleted is there again, without its runs.
   */
  setUp(id: string, setup: TaskSetup, why: string): Task {
    return this.transaction(() => {
      const now = Date.now();
      const { state } = setup;
      let current = this.task(id);
      if (current?.lease && state !== 'on') {
        this.invalidate(current, 'interrupted', why);
        current = this.task(id);
      }
      if (!current)
        this.db
          .prepare(
            "INSERT INTO tasks (id, prompt, status, createdAt, updatedAt) VALUES (?, '', 'completed', ?, ?)",
          )
          .run(id, now, now);
      const runCount = current?.runCount ?? setup.runCount;
      const busy = state === 'on' && !!current && isActive(current);
      const over = achieved(setup) || limitReached({ ...setup, runCount });
      const when = (task: Pick<Task, 'intervalSeconds' | 'clock'>) =>
        JSON.stringify([task.intervalSeconds, task.clock]);
      const next =
        state !== 'on' || busy || over
          ? null
          : current?.nextRunAt && when(current) === when(setup)
            ? current.nextRunAt
            : nextRun(setup, now);
      const status =
        state === 'paused' || state === 'cancelled'
          ? state
          : busy
            ? current!.status
            : state === 'on' && !next && !over
              ? 'queued'
              : state === 'stopped' && current && isOver(current)
                ? current.status
                : 'completed';
      this.db
        .prepare(
          `UPDATE tasks SET prompt=?, kind=?, intervalSeconds=?, clock=?, maxRuns=?, holdOutgoing=?, runLimit=?,
           createdBy=?, wroteAfter=?, runCount=?, summary=?, status=?, nextRunAt=?, failures=0, updatedAt=? WHERE id=?`,
        )
        .run(
          setup.prompt,
          setup.kind,
          setup.intervalSeconds,
          setup.clock && JSON.stringify(setup.clock),
          setup.maxRuns,
          setup.holdOutgoing ? 1 : 0,
          setup.runLimit && JSON.stringify(setup.runLimit),
          setup.createdBy,
          setup.wroteAfter && JSON.stringify(setup.wroteAfter),
          runCount,
          setup.summary,
          status,
          next,
          now,
          id,
        );
      this.event(id, null, why);
      return this.task(id)!;
    });
  }
  /** What the task is asked to do, in the owner's own words from now on. */
  setText(id: string, prompt: string): Task | undefined {
    const { changes } = this.db
      .prepare(
        'UPDATE tasks SET prompt=?, wroteAfter=NULL, updatedAt=? WHERE id=?',
      )
      .run(prompt, Date.now(), id);
    if (changes) this.event(id, null, 'You changed what to do.');
    return this.task(id);
  }
  /** The owner has read what a Dot wrote here, and it stands. */
  confirmText(id: string): Task | undefined {
    this.db
      .prepare('UPDATE tasks SET wroteAfter=NULL, updatedAt=? WHERE id=?')
      .run(Date.now(), id);
    return this.task(id);
  }
  /** Removes a task with its runs and its history. */
  deleteTask(id: string): boolean {
    return this.transaction(() => {
      this.db.prepare('DELETE FROM events WHERE taskId=?').run(id);
      this.db.prepare('DELETE FROM runs WHERE taskId=?').run(id);
      return (
        this.db.prepare('DELETE FROM tasks WHERE id=?').run(id).changes > 0
      );
    });
  }
  /** The most a run may use; null removes the limit. A run that is under way ends as it began. */
  setRunLimit(id: string, limit: RunLimit | null) {
    const { changes } = this.db
      .prepare('UPDATE tasks SET runLimit=?, updatedAt=? WHERE id=?')
      .run(limit && JSON.stringify(limit), Date.now(), id);
    if (changes)
      this.event(
        id,
        null,
        limit
          ? `A run may now use up to ${limitText(limit)}.`
          : 'A run no longer has a limit.',
      );
  }
  /** The latest runs that came to an end by themselves, the newest first, with how long they took. */
  finishedRuns(taskId: string, limit: number): { id: string; ms: number }[] {
    return this.db
      .prepare(
        `SELECT id, finishedAt - startedAt AS ms FROM runs WHERE taskId=? AND status='completed'
         ORDER BY startedAt DESC, rowid DESC LIMIT ?`,
      )
      .all(taskId, limit)
      .map((row) => ({ id: String(row.id), ms: Number(row.ms) }));
  }
  /** Whether what goes out waits for the owner's signature. A run that is under way ends as it began. */
  setHoldOutgoing(id: string, hold: boolean): Task | undefined {
    const { changes } = this.db
      .prepare('UPDATE tasks SET holdOutgoing=?, updatedAt=? WHERE id=?')
      .run(hold ? 1 : 0, Date.now(), id);
    if (!changes) return undefined;
    this.event(
      id,
      null,
      hold
        ? 'What goes out now waits for your signature.'
        : 'What goes out no longer waits in the signing folder.',
    );
    return this.task(id);
  }
  /**
   * Cuts off the runs whose lease ran out: the process that ran them is gone. Returns the ids of the tasks.
   * `excluded` tasks have a live turn in this process and keep their row as it is.
   */
  recoverExpired(now: number, excluded: ReadonlySet<string>): string[] {
    const expired = () =>
      (
        this.db
          .prepare(
            "SELECT * FROM tasks WHERE status='running' AND leaseUntil<=?",
          )
          .all(now) as unknown as Task[]
      ).filter((task) => !excluded.has(task.id));
    if (!expired().length) return [];
    return this.transaction(() =>
      expired().map(({ id }) => {
        this.cutOff(
          id,
          'FullDots stopped during this run. Look at what is done already before you retry it.',
          true,
          now,
        );
        return id;
      }),
    );
  }
  /**
   * Claims the next due task. `excludeTaskIds` are skipped this tick: they are neither
   * claimed nor lease-recovered (a task whose turn is live in this process keeps its row as is).
   */
  claim(
    now = Date.now(),
    /** A number, or the lease for the task about to be claimed (it depends on the task's kind). */
    leaseMs: number | ((task: Task) => number) = 180_000,
    excludeTaskIds: string[] = [],
  ): Claim | null {
    const excludedSet = new Set(excludeTaskIds);
    // SQLite binds at most 32766 variables; a longer list is filtered in JS instead.
    const bound = excludeTaskIds.length <= MAX_BOUND_EXCLUDES;
    const notExcluded =
      bound && excludeTaskIds.length
        ? ` AND id NOT IN (${excludeTaskIds.map(() => '?').join(', ')})`
        : '';
    const blocked = () => {
      const settings = this.settings();
      return settings.paused || !settings.researchAllowed;
    };
    if (blocked()) return null;
    // On its own, before the claim: whoever waits for these tasks hears about them even when there
    // is nothing to claim.
    this.recoverExpired(now, excludedSet);
    return this.transaction(() => {
      if (blocked()) return null;
      const due = this.db.prepare(
        `SELECT * FROM tasks WHERE (status='queued' OR (status IN ('completed','failed','interrupted') AND nextRunAt IS NOT NULL AND nextRunAt<=?))${notExcluded} ORDER BY createdAt${bound ? ' LIMIT 1' : ''}`,
      );
      const task = (bound
        ? due.get(now, ...excludeTaskIds)
        : due
            .all(now)
            .find((row) => !excludedSet.has(String(row.id)))) as unknown as
        Task | undefined;
      if (!task) return null;
      const lease = randomUUID();
      this.db
        .prepare(
          "UPDATE tasks SET status='running', lease=?, leaseUntil=?, nextRunAt=NULL, error=NULL, updatedAt=? WHERE id=?",
        )
        .run(
          lease,
          now + (typeof leaseMs === 'number' ? leaseMs : leaseMs(task)),
          now,
          task.id,
        );
      this.db
        .prepare(
          "INSERT INTO runs VALUES (?, ?, 'running', ?, NULL, NULL, NULL)",
        )
        .run(lease, task.id, now);
      this.event(task.id, lease, 'Run started.');
      return { ...this.task(task.id)!, lease };
    });
  }
  owns(claim: Claim): boolean {
    const task = this.task(claim.id);
    return task?.status === 'running' && task.lease === claim.lease;
  }
  /** Keeps a claim whose run is still going. */
  renew(claim: Claim, leaseUntil: number) {
    this.db
      .prepare(
        "UPDATE tasks SET leaseUntil=? WHERE id=? AND lease=? AND status='running'",
      )
      .run(leaseUntil, claim.id, claim.lease);
  }
  finish(claim: Claim, result: Result, now = Date.now()): boolean {
    return this.transaction(() => {
      if (!this.owns(claim)) return false;
      const task = this.task(claim.id)!;
      this.db
        .prepare(
          "UPDATE runs SET status='completed', finishedAt=?, result=? WHERE id=?",
        )
        .run(now, JSON.stringify(result), claim.lease);
      const runCount = task.runCount + 1;
      const repeats = goesOn(task);
      const limited = limitReached({ ...task, runCount });
      this.db
        .prepare(
          "UPDATE tasks SET status='completed', lease=NULL, leaseUntil=NULL, updatedAt=?, nextRunAt=?, runCount=?, lastRunAt=?, failures=0 WHERE id=?",
        )
        .run(
          now,
          repeats && !limited ? nextRun(task, now) : null,
          runCount,
          now,
          claim.id,
        );
      this.event(
        claim.id,
        claim.lease,
        result.sample ? 'Fictional sample brief ready.' : 'Run completed.',
      );
      if (repeats && limited)
        this.event(
          claim.id,
          null,
          `Stopped after ${runCount} ${runCount === 1 ? 'run' : 'runs'}, its run limit.`,
        );
      return true;
    });
  }
  /**
   * Marks a goal achieved. Called by the Dot on the goal's own running turn; the run itself
   * finishes normally and then schedules nothing more.
   */
  completeGoal(taskId: string, summary: string): Task | undefined {
    return this.transaction(() => {
      const task = this.task(taskId);
      if (!task || task.kind !== 'goal') return undefined;
      const text = summary.trim().slice(0, 2000) || 'Goal achieved.';
      this.db
        .prepare(
          'UPDATE tasks SET summary=?, nextRunAt=NULL, updatedAt=? WHERE id=?',
        )
        .run(text, Date.now(), taskId);
      this.event(taskId, task.lease, `Goal achieved: ${text}`);
      return this.task(taskId);
    });
  }
  /**
   * Cuts a run off. `stopped`: because FullDots itself stops, and not because its owner wanted that.
   * Returns the task as it is now, or undefined when the run was over already.
   */
  interrupt(claim: Claim, reason: string, stopped = false): Task | undefined {
    return this.transaction(() =>
      this.owns(claim) ? this.cutOff(claim.id, reason, stopped) : undefined,
    );
  }
  /** Puts a claim back in the queue when nothing ran, for example when the Dot was busy. */
  release(claim: Claim, reason: string) {
    this.transaction(() => {
      if (this.owns(claim)) this.invalidate(claim, 'queued', reason);
    });
  }
  /**
   * Marks a run failed. A repeating task keeps its schedule and is due again, until
   * FAILED_RUNS_MAX runs in a row have failed; work planned for one moment waits for the owner.
   * Returns the task as it is now.
   */
  fail(claim: Claim, error: string, now = Date.now()): Task | undefined {
    return this.transaction(() => {
      if (!this.owns(claim)) return undefined;
      const task = this.task(claim.id)!;
      const repeats = goesOn(task);
      const failures = repeats ? task.failures + 1 : 0;
      const next =
        repeats && !oneMoment(task) && failures < FAILED_RUNS_MAX
          ? nextTry(task, failures, now)
          : null;
      this.db
        .prepare(
          "UPDATE runs SET status='failed', finishedAt=?, error=? WHERE id=?",
        )
        .run(now, error, claim.lease);
      this.db
        .prepare(
          "UPDATE tasks SET status='failed', lease=NULL, leaseUntil=NULL, error=?, updatedAt=?, nextRunAt=?, failures=? WHERE id=?",
        )
        .run(error, now, next, failures, claim.id);
      this.event(claim.id, claim.lease, error);
      if (repeats) this.afterBadRun(claim.id, next, failures);
      return this.task(claim.id);
    });
  }
  memories(): Memory[] {
    return this.db
      .prepare('SELECT * FROM memories ORDER BY createdAt DESC')
      .all() as unknown as Memory[];
  }
  saveMemory(rawText: string, id: string = randomUUID()): Memory {
    const text = redactForStorage(rawText, (count) =>
      console.warn(
        `Redacted ${count} secret-like value${count === 1 ? '' : 's'} before saving a memory.`,
      ),
    );
    this.db
      .prepare(
        'INSERT INTO memories VALUES (?, ?, ?) ON CONFLICT(id) DO UPDATE SET text=excluded.text',
      )
      .run(id, text, Date.now());
    return this.db
      .prepare('SELECT * FROM memories WHERE id=?')
      .get(id) as unknown as Memory;
  }
  deleteMemory(id: string): boolean {
    return (
      this.db.prepare('DELETE FROM memories WHERE id=?').run(id).changes > 0
    );
  }
}
