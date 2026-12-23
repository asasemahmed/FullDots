// A repeating task goes on after a failed run, tells the owner once, and stops after ten in a row.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InboxService } from '../src/server/inbox-service.js';
import { InboxStore } from '../src/server/inbox-store.js';
import { Platform } from '../src/server/platform.js';
import { FAILED_RUNS_MAX, Store } from '../src/server/store.js';
import { createBackgroundRunner } from '../src/server/task-executor.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  runTimeText,
  type ClockSchedule,
} from '../src/shared/clock-schedule.js';
import { DatabaseSync } from 'node:sqlite';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
const START = Date.parse('2026-06-01T06:00:00Z'); // A Monday, 08:00 in Berlin.
const MINUTE = 60_000;
const daily: ClockSchedule = {
  time: '08:00',
  days: [1, 2, 3, 4, 5, 6, 7],
  timeZone: 'Europe/Berlin',
};
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: START });
});
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

function rig() {
  const store = new Store(':memory:');
  cleanups.push(() => store.close());
  /** Claims what is due at `at` and lets the run fail. */
  const failAt = (at: number) => {
    vi.setSystemTime(at);
    const claim = store.claim(at);
    return claim
      ? store.fail(claim, 'The provider did not answer.')
      : undefined;
  };
  return { store, failAt };
}

describe('the schedule after a failed run', () => {
  it('keeps a time of day', () => {
    const { store, failAt } = rig();
    const task = store.createTask('Weekday brief', { clock: daily });
    const first = store.task(task.id)!.nextRunAt!;
    expect(failAt(first)).toMatchObject({
      status: 'failed',
      error: 'The provider did not answer.',
      nextRunAt: first + 24 * 60 * MINUTE,
      failures: 1,
      runCount: 0,
    });
    // Not before its time, and then it runs.
    expect(store.claim(first + 23 * 60 * MINUTE)).toBeNull();
    expect(store.claim(first + 24 * 60 * MINUTE)?.id).toBe(task.id);
  });

  it('waits longer after each failure on a short interval, and never less than the interval', () => {
    const { store, failAt } = rig();
    const waits = (seconds: number, runs: number) => {
      store.createTask('Watch the page', seconds);
      const list: number[] = [];
      let at = START;
      for (let n = 0; n < runs; n++) {
        const next = failAt(at)!.nextRunAt!;
        list.push((next - at) / MINUTE);
        at = next;
      }
      return list;
    };
    expect(waits(60, 6)).toEqual([1, 2, 4, 8, 16, 32]);
    store.action(store.tasks()[0]!.id, 'cancel');
    expect(waits(600, 5)).toEqual([10, 10, 10, 10, 16]);
  });

  it('is switched off after ten failures in a row, and a retry starts the count again', () => {
    const { store, failAt } = rig();
    const task = store.createTask('Weekday brief', { clock: daily });
    for (let n = 1; n <= FAILED_RUNS_MAX; n++)
      failAt(store.task(task.id)!.nextRunAt!);
    expect(store.task(task.id)).toMatchObject({
      status: 'failed',
      nextRunAt: null,
      failures: 10,
    });
    expect(store.claim(START + 365 * 24 * 60 * MINUTE)).toBeNull();
    expect(store.detail(task.id)!.events.at(-1)!.text).toBe(
      'Schedule switched off after 10 failed runs in a row.',
    );
    store.action(task.id, 'run');
    expect(failAt(Date.now())).toMatchObject({ failures: 1 });
    expect(store.task(task.id)!.nextRunAt).not.toBeNull();
  });

  it('starts the count again after a run that worked', () => {
    const { store, failAt } = rig();
    const task = store.createTask('Watch the page', 600);
    failAt(START);
    const claim = store.claim(store.task(task.id)!.nextRunAt!)!;
    store.finish(claim, { text: 'Done.', sources: [], sample: false });
    expect(store.task(task.id)).toMatchObject({
      status: 'completed',
      failures: 0,
      runCount: 1,
      error: null,
    });
  });

  it('goes on with a goal, but not with one that is achieved', () => {
    const { store, failAt } = rig();
    const goal = store.createTask('Find a venue', {
      kind: 'goal',
      intervalSeconds: 600,
    });
    expect(failAt(START)!.nextRunAt).not.toBeNull();
    const at = store.task(goal.id)!.nextRunAt!;
    const claim = store.claim(at)!;
    store.completeGoal(goal.id, 'Booked.');
    expect(store.fail(claim, 'Cut off.')).toMatchObject({
      nextRunAt: null,
      failures: 0,
    });
  });

  it('leaves a single task and an interrupted run to the owner', () => {
    const { store, failAt } = rig();
    store.createTask('Once');
    expect(failAt(START)).toMatchObject({ nextRunAt: null, failures: 0 });

    const repeat = store.createTask('Weekday brief', 60);
    const claim = store.claim(START)!;
    expect(claim.id).toBe(repeat.id);
    store.interrupt(claim, 'Server stopped during this run.');
    expect(store.task(repeat.id)).toMatchObject({
      status: 'interrupted',
      nextRunAt: null,
    });
    expect(store.claim(START + 60 * MINUTE)).toBeNull();
  });

  it('follows a schedule that is edited or paused while it waits', () => {
    const { store, failAt } = rig();
    const task = store.createTask('Watch the page', 60);
    failAt(START);
    expect(store.schedule(task.id, 1800)!.nextRunAt).toBe(START + 30 * MINUTE);
    store.action(task.id, 'pause');
    expect(store.claim(START + 60 * MINUTE)).toBeNull();
  });
});

describe('what the owner hears', () => {
  it('gets one inbox item for a row of failures, and one when the schedule is off', async () => {
    const store = new Store(':memory:');
    const workspace = new WorkspaceStore(':memory:', 'owner');
    const platform = new Platform(store, workspace, {
      apiKey: 'fixture',
      model: 'custom-model',
      baseUrl: 'https://unused.invalid/v1',
      voiceName: 'marin',
    });
    cleanups.push(async () => {
      await platform.stop();
      store.close();
      workspace.close();
    });
    let up = false;
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      up
        ? completion({ role: 'assistant', content: 'The brief.' })
        : new Response('{"error":{"message":"Not available"}}', {
            status: 400,
          }),
    );
    const dot = workspace.dots()[0]!;
    workspace.bindThread('news', dot.id, 'Morning news');
    const task = store.createTask('Weekday brief', { clock: daily });
    workspace.bindTask(task.id, 'news');
    const runner = createBackgroundRunner(platform, {
      mode: 'sample',
      baseUrl: '',
    });
    const run = async () => {
      vi.setSystemTime(store.task(task.id)!.nextRunAt!);
      await runner.tick();
    };
    const titles = () =>
      workspace.inbox.list('result').map((item) => item.title);

    await run();
    expect(store.task(task.id)).toMatchObject({
      status: 'failed',
      failures: 1,
    });
    expect(titles()).toEqual([`${dot.name} could not run a scheduled task`]);
    const [item] = workspace.inbox.list('result');
    expect(item).toMatchObject({ threadId: 'news', dotId: dot.id });
    expect(item!.text).toContain('Weekday brief');
    expect(item!.text).toContain('at 08:00 (Europe/Berlin)');
    await run();
    await run();
    expect(titles()).toHaveLength(1);

    // It works again: the result, and the next failure is news once more.
    up = true;
    await run();
    expect(titles()).toHaveLength(2);
    up = false;
    for (let n = 1; n < FAILED_RUNS_MAX; n++) await run();
    expect(titles()).toHaveLength(3);
    await run();
    expect(titles()).toHaveLength(4);
    expect(titles()).toContain(
      `${dot.name} stopped a scheduled task after 10 failed runs`,
    );
  });

  it('keeps the task and the error out of the notification, and secrets out of the item', () => {
    const db = new DatabaseSync(':memory:');
    cleanups.push(() => db.close());
    const notify = vi.fn();
    const service = new InboxService({
      inbox: new InboxStore(db),
      resumes: { enqueue: vi.fn() },
      dotName: () => 'Scout',
      notify,
      redact: (text) => text.replaceAll('sk-secret', '***'),
    });
    const item = service.failed({
      dotId: 'd1',
      threadId: 't1',
      now: START,
      task: {
        kind: 'goal',
        prompt: 'Find a venue\nfor Daniel',
        error: 'Bad key sk-secret',
        failures: 1,
        nextRunAt: START + 5 * MINUTE,
        clock: null,
      },
    });
    expect(item.title).toBe('Scout could not run its standing goal');
    expect(item.text).toBe(
      'Find a venue\n\nBad key ***\n\nNext try: in 5 minutes. You will not get this message again until a run has worked.',
    );
    expect(notify).toHaveBeenCalledExactlyOnceWith({
      title: 'Scout could not run its standing goal',
      text: 'The reason is in your Inbox.',
      url: '/#/inbox',
    });
  });

  it('writes the next run in words', () => {
    expect(runTimeText(START, daily, START)).toBe(
      'Monday 1 June at 08:00 (Europe/Berlin)',
    );
    expect(runTimeText(START + MINUTE, null, START)).toBe('in 1 minute');
    expect(runTimeText(START + 60 * MINUTE, null, START)).toBe(
      'in about 1 hour',
    );
    expect(runTimeText(START + 256 * MINUTE, null, START)).toBe(
      'in about 4 hours',
    );
  });
});
