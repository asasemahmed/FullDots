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

  it('leaves a single task to the owner', () => {
    const { store, failAt } = rig();
    store.createTask('Once');
    expect(failAt(START)).toMatchObject({ nextRunAt: null, failures: 0 });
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

describe('the schedule after a run that was cut off', () => {
  const LEASE_OVER = 120 * MINUTE;
  const NOTHING: ReadonlySet<string> = new Set();

  it('goes on at the next regular time, and never repeats the run by itself', () => {
    const { store } = rig();
    const task = store.createTask('Weekday brief', { clock: daily });
    const first = store.task(task.id)!.nextRunAt!;
    store.claim(first);
    const at = first + LEASE_OVER;
    expect(store.recoverExpired(at, NOTHING)).toEqual([task.id]);
    expect(store.task(task.id)).toMatchObject({
      status: 'interrupted',
      error: expect.stringContaining('FullDots stopped during this run'),
      nextRunAt: first + 24 * 60 * MINUTE,
      failures: 1,
      runCount: 0,
    });
    expect(store.detail(task.id)!.events.at(-1)!.text).toBe(
      'The schedule goes on with the next run.',
    );
    expect(store.claim(first + 23 * 60 * MINUTE)).toBeNull();
    const claim = store.claim(first + 24 * 60 * MINUTE)!;
    expect(claim.id).toBe(task.id);
    store.finish(claim, { text: 'Done.', sources: [], sample: false });
    expect(store.task(task.id)).toMatchObject({
      status: 'completed',
      failures: 0,
      runCount: 1,
    });
  });

  it('can be retried before that, and changed or paused while it waits', () => {
    const { store } = rig();
    const task = store.createTask('Watch the page', 3600);
    const cutOff = () => store.interrupt(store.claim(START)!, 'Stopped.')!;
    expect(cutOff()).toMatchObject({ status: 'interrupted' });
    expect(store.schedule(task.id, 1800)!.nextRunAt).toBe(START + 30 * MINUTE);
    store.action(task.id, 'run');
    expect(store.task(task.id)!.status).toBe('queued');
    expect(cutOff().nextRunAt).toBe(START + 30 * MINUTE);
    store.action(task.id, 'pause');
    expect(store.claim(START + 60 * MINUTE)).toBeNull();
  });

  it('counts only when FullDots itself stopped, and is switched off after ten', () => {
    const { store } = rig();
    const task = store.createTask('Weekday brief', { clock: daily });
    const run = () => store.claim(store.task(task.id)!.nextRunAt!)!;
    for (let n = 0; n < FAILED_RUNS_MAX; n++)
      expect(store.interrupt(run(), 'The Dot was paused.')).toMatchObject({
        failures: 0,
        nextRunAt: expect.any(Number),
      });
    run();
    store.updateSettings({ ...store.settings(), paused: true });
    expect(store.task(task.id)).toMatchObject({
      status: 'interrupted',
      failures: 0,
      nextRunAt: expect.any(Number),
    });
    store.updateSettings({ ...store.settings(), paused: false });

    for (let n = 1; n <= FAILED_RUNS_MAX; n++) {
      const at = store.task(task.id)!.nextRunAt!;
      // Either the server says that it stops, or it is just gone.
      if (n % 2) store.interrupt(run(), 'Server stopped.', true);
      else {
        run();
        store.recoverExpired(at + LEASE_OVER, NOTHING);
      }
      expect(store.task(task.id)!.failures).toBe(n);
    }
    expect(store.task(task.id)).toMatchObject({
      status: 'interrupted',
      nextRunAt: null,
    });
    expect(store.claim(START + 365 * 24 * 60 * MINUTE)).toBeNull();
    expect(store.detail(task.id)!.events.at(-1)!.text).toBe(
      'Schedule switched off after 10 failed runs in a row.',
    );
  });

  it('leaves a single task, a reached goal and a run limit alone', () => {
    const { store } = rig();
    const once = store.createTask('Once');
    expect(
      store.interrupt(store.claim(START)!, 'Stopped.', true),
    ).toMatchObject({ id: once.id, nextRunAt: null, failures: 0 });

    const goal = store.createTask('Find a venue', {
      kind: 'goal',
      intervalSeconds: 600,
    });
    const claim = store.claim(START)!;
    store.completeGoal(goal.id, 'Booked.');
    expect(store.interrupt(claim, 'Stopped.', true)!.nextRunAt).toBeNull();

    const last = store.createTask('Two times', {
      intervalSeconds: 600,
      maxRuns: 1,
    });
    store.finish(store.claim(START)!, {
      text: 'Done.',
      sources: [],
      sample: false,
    });
    store.action(last.id, 'run');
    expect(
      store.interrupt(store.claim(START)!, 'Stopped.', true),
    ).toMatchObject({ id: last.id, nextRunAt: null });
    expect(store.claim(START + 60 * MINUTE)).toBeNull();
  });

  it('leaves work that was planned for one time to the owner, also after a failed run', () => {
    const { store, failAt } = rig();
    const task = store.createTask('Send the invoice', {
      clock: { ...daily, days: [2] },
      maxRuns: 1,
    });
    const at = store.task(task.id)!.nextRunAt!;
    expect(store.interrupt(store.claim(at)!, 'Stopped.', true)).toMatchObject({
      status: 'interrupted',
      nextRunAt: null,
      failures: 1,
    });
    expect(store.detail(task.id)!.events.at(-1)!.text).toBe(
      'It was planned for one time, so it waits for you.',
    );
    expect(store.claim(at + 30 * 24 * 60 * MINUTE)).toBeNull();
    store.action(task.id, 'run');
    expect(failAt(at)).toMatchObject({ status: 'failed', nextRunAt: null });
    expect(store.claim(at + 30 * 24 * 60 * MINUTE)).toBeNull();
  });

  it('is what it was when the run was over already', () => {
    const { store } = rig();
    store.createTask('Weekday brief', 3600);
    const claim = store.claim(START)!;
    store.fail(claim, 'No answer.');
    expect(store.interrupt(claim, 'Stopped.', true)).toBeUndefined();
    expect(store.tasks()[0]).toMatchObject({ status: 'failed', failures: 1 });
  });
});

describe('what the owner hears', () => {
  /** A Dot with a routine every day at eight, and the model behind it. */
  function office() {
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
    const model = vi.spyOn(globalThis, 'fetch');
    const dot = workspace.dots()[0]!;
    workspace.bindThread('news', dot.id, 'Morning news');
    const task = store.createTask('Weekday brief', { clock: daily });
    workspace.bindTask(task.id, 'news');
    const runner = createBackgroundRunner(platform, {
      mode: 'sample',
      baseUrl: '',
    });
    return { store, workspace, platform, model, dot, task, runner };
  }

  it('gets one inbox item for runs that were cut off by a restart, and none for a pause', async () => {
    const { store, workspace, platform, model, dot, task, runner } = office();
    // It never answers.
    model.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) =>
          init!.signal!.addEventListener('abort', () =>
            reject(init!.signal!.reason),
          ),
        ),
    );
    const results = () => workspace.inbox.list('result');
    const begin = async () => {
      vi.setSystemTime(store.task(task.id)!.nextRunAt!);
      void runner.tick();
      await vi.waitFor(() => expect(model).toHaveBeenCalled());
      expect(store.task(task.id)!.status).toBe('running');
      model.mockClear();
    };
    const idle = () =>
      vi.waitFor(() => expect(platform.turns.isDotBusy(dot.id)).toBe(false));

    await begin();
    store.updateSettings({ ...store.settings(), paused: true });
    runner.abortAll();
    await idle();
    expect(store.task(task.id)!.status).toBe('interrupted');
    expect(results()).toEqual([]);
    store.updateSettings({ ...store.settings(), paused: false });

    await begin();
    runner.stop();
    expect(store.task(task.id)).toMatchObject({
      status: 'interrupted',
      failures: 1,
    });
    expect(results()).toMatchObject([
      {
        title: `${dot.name} was cut off during a scheduled task`,
        threadId: 'news',
      },
    ]);
    expect(results()[0]!.text).toMatch(
      /^Weekday brief\n\nFullDots stopped in the middle of this run\..*\n\nNext run: .* at 08:00 \(Europe\/Berlin\)\./,
    );

    // The next one is lost without a word from the process that ran it.
    await idle();
    const at = store.task(task.id)!.nextRunAt!;
    vi.setSystemTime(at);
    store.claim(at);
    vi.setSystemTime(at + 120 * MINUTE);
    await runner.tick();
    expect(store.task(task.id)!.failures).toBe(2);
    expect(results()).toHaveLength(1);
  });

  it('hears of a run whose process is gone', async () => {
    const { store, workspace, dot, task, runner } = office();
    const at = store.task(task.id)!.nextRunAt!;
    store.claim(at);
    vi.setSystemTime(at + 120 * MINUTE);
    await runner.tick();
    expect(workspace.inbox.list('result').map(({ title }) => title)).toEqual([
      `${dot.name} was cut off during a scheduled task`,
    ]);
  });

  it('hears that work for one time did not get done, and that it waits', async () => {
    const { store, workspace, model, dot, task, runner } = office();
    store.deleteTask(task.id);
    const once = store.createTask('Collect the news', {
      clock: daily,
      maxRuns: 1,
    });
    workspace.bindTask(once.id, 'news');
    model.mockImplementation(
      async () =>
        new Response('{"error":{"message":"Not available"}}', { status: 400 }),
    );
    vi.setSystemTime(once.nextRunAt!);
    await runner.tick();
    const [item, ...more] = workspace.inbox.list('result');
    expect(more).toEqual([]);
    expect(item!.title).toBe(`${dot.name} could not run a scheduled task`);
    expect(item!.text).toMatch(
      /It was planned for one time, .* You can retry it in Flows\.$/,
    );
  });

  it('gets one inbox item for a row of failures, and one when the schedule is off', async () => {
    const { store, workspace, model, dot, task, runner } = office();
    let up = false;
    model.mockImplementation(async () =>
      up
        ? completion({ role: 'assistant', content: 'The brief.' })
        : new Response('{"error":{"message":"Not available"}}', {
            status: 400,
          }),
    );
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
        status: 'failed',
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
