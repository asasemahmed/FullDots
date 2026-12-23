import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { pageAccess } from '../src/server/page-tools.js';
import type { Weekday } from '../src/shared/clock-schedule.js';

const resources: { store: Store; dir: string }[] = [];
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'opendots-'));
  const path = join(dir, 'test.sqlite');
  const store = new Store(path);
  resources.push({ store, dir });
  return { store, path };
}
afterEach(() => {
  vi.useRealTimers();
  resources.splice(0).forEach(({ store, dir }) => {
    store.close();
    rmSync(dir, { recursive: true, force: true });
  });
});
describe('durable task lifecycle', () => {
  // A real file on purpose; file writes are slow on Windows CI runners.
  it(
    'persists tasks and settings across connections',
    { timeout: 30_000 },
    () => {
      const { store, path } = fixture();
      const task = store.createTask('Compare the sample notebooks', 60);
      store.updateSettings({ name: 'Sam' });
      const reopened = new Store(path);
      expect(reopened.task(task.id)?.prompt).toBe(task.prompt);
      expect(reopened.settings().name).toBe('Sam');
      reopened.close();
    },
  );
  it('claims each due job once even through separate database connections', () => {
    const { store, path } = fixture();
    store.createTask('Research one');
    const second = new Store(path);
    const firstClaim = store.claim(1000);
    expect(firstClaim).toBeTruthy();
    expect(second.claim(1000)).toBeNull();
    second.close();
  });
  it('never overwrites a cancellation with a late result', () => {
    const { store } = fixture();
    const task = store.createTask('Research one');
    const claim = store.claim(Date.now())!;
    store.action(task.id, 'cancel');
    expect(
      store.finish(claim, { text: 'Late result', sources: [], sample: true }),
    ).toBe(false);
    expect(store.task(task.id)?.status).toBe('cancelled');
  });
  it('keeps recurring history and schedules only after completion', () => {
    const { store } = fixture();
    const task = store.createTask('Recurring research', 60);
    const now = Date.now();
    const claim = store.claim(now)!;
    store.finish(
      claim,
      { text: 'First result', sources: [], sample: true },
      now,
    );
    expect(store.claim(now + 59_000)).toBeNull();
    expect(store.claim(now + 60_001)?.id).toBe(task.id);
    expect(store.detail(task.id)?.runs).toHaveLength(2);
  });
  it('plans the next run again when the interval of a repeat changes', () => {
    const { store } = fixture();
    const task = store.createTask('Recurring research', 60);
    store.finish(store.claim()!, { text: 'One', sources: [], sample: true });
    const before = Date.now();
    const next = store.schedule(task.id, 600)!.nextRunAt!;
    expect(next).toBeGreaterThanOrEqual(before + 600_000);
    expect(store.schedule(task.id, null)).toMatchObject({
      intervalSeconds: null,
      nextRunAt: null,
    });
  });
  it('keeps a repeat at its run limit finished when its interval changes', () => {
    const { store } = fixture();
    const task = store.createTask('Check twice', {
      intervalSeconds: 60,
      maxRuns: 2,
    });
    const run = (at: number) =>
      store.finish(
        store.claim(at)!,
        { text: 'Done', sources: [], sample: true },
        at,
      );
    const now = Date.now();
    run(now);
    // One run is left, so a new interval still plans it.
    expect(store.schedule(task.id, 120)!.nextRunAt).not.toBeNull();
    run(now + 3_600_000);
    expect(store.schedule(task.id, 300)).toMatchObject({
      intervalSeconds: 300,
      nextRunAt: null,
    });
    expect(store.claim(now + 86_400_000)).toBeNull();
    expect(store.detail(task.id)!.events.at(-1)!.text).toBe(
      'Interval set to 5 minutes. No run is planned: the run limit is reached.',
    );
  });
  it('keeps an achieved goal finished when its interval changes', () => {
    const { store } = fixture();
    const goal = store.createTask('Get ten signups', {
      kind: 'goal',
      intervalSeconds: 60,
    });
    const claim = store.claim()!;
    store.completeGoal(goal.id, 'Ten people signed up.');
    store.finish(claim, { text: 'Done', sources: [], sample: true });
    expect(store.schedule(goal.id, 300)).toMatchObject({
      intervalSeconds: 300,
      nextRunAt: null,
    });
    expect(store.claim(Date.now() + 86_400_000)).toBeNull();
  });
  it('runs a task at its time of day however long each run takes', () => {
    const { store } = fixture();
    vi.useFakeTimers({ now: Date.parse('2026-01-05T12:00:00Z') });
    const clock = {
      time: '08:00',
      days: [1, 2, 3, 4, 5] as Weekday[],
      timeZone: 'Europe/Berlin',
    };
    const task = store.createTask('Prepare my day', { clock });
    // Added on Monday at noon: nothing runs before Tuesday 08:00 in Berlin.
    expect(task).toMatchObject({
      kind: 'repeat',
      intervalSeconds: null,
      clock,
      runCount: 0,
      nextRunAt: Date.parse('2026-01-06T07:00:00Z'),
    });
    expect(store.claim()).toBeNull();
    const starts: string[] = [];
    // Four runs that take 10, 40, 70 and 100 minutes.
    for (const minutes of [10, 40, 70, 100]) {
      const due = store.task(task.id)!.nextRunAt!;
      expect(store.claim(due - 1)).toBeNull();
      const claim = store.claim(due)!;
      starts.push(new Date(due).toISOString());
      store.finish(
        claim,
        { text: 'Done', sources: [], sample: true },
        due + minutes * 60_000,
      );
    }
    expect(starts).toEqual([
      '2026-01-06T07:00:00.000Z',
      '2026-01-07T07:00:00.000Z',
      '2026-01-08T07:00:00.000Z',
      '2026-01-09T07:00:00.000Z',
    ]);
    // Over the weekend to Monday.
    expect(store.task(task.id)!.nextRunAt).toBe(
      Date.parse('2026-01-12T07:00:00Z'),
    );
  });
  it('makes up for missed runs of a time of day with one run', () => {
    const { store } = fixture();
    vi.useFakeTimers({ now: Date.parse('2026-01-05T12:00:00Z') });
    const task = store.createTask('Prepare my day', {
      clock: {
        time: '08:00',
        days: [1, 2, 3, 4, 5, 6, 7],
        timeZone: 'UTC',
      },
      maxRuns: 2,
    });
    // FullDots was off for three days and starts on Friday at 10:20.
    const back = Date.parse('2026-01-09T10:20:00Z');
    const result = { text: 'Done', sources: [], sample: true };
    store.finish(store.claim(back)!, result, back + 60_000);
    expect(store.claim(back + 120_000)).toBeNull();
    const next = store.task(task.id)!.nextRunAt!;
    expect(next).toBe(Date.parse('2026-01-10T08:00:00Z'));
    // The run limit holds here as well.
    store.finish(store.claim(next)!, result, next);
    expect(store.task(task.id)!.nextRunAt).toBeNull();
  });
  it('goes back to waiting for its time when it is resumed, and can still run now', () => {
    const { store } = fixture();
    vi.useFakeTimers({ now: Date.parse('2026-01-05T12:00:00Z') });
    const clock = { time: '08:00', days: [1 as const], timeZone: 'UTC' };
    const task = store.createTask('Weekly review', { clock });
    expect(store.action(task.id, 'pause')).toMatchObject({
      status: 'paused',
      nextRunAt: null,
    });
    const monday = Date.parse('2026-01-12T08:00:00Z');
    expect(store.action(task.id, 'run')).toMatchObject({
      status: 'completed',
      nextRunAt: monday,
    });
    expect(store.claim()).toBeNull();
    expect(store.action(task.id, 'run')).toMatchObject({ status: 'queued' });
    const now = Date.now();
    store.finish(
      store.claim()!,
      { text: 'Done', sources: [], sample: true },
      now,
    );
    expect(store.task(task.id)!.nextRunAt).toBe(monday);
  });
  it('changes a repeat between an interval and a time of day', () => {
    const { store } = fixture();
    vi.useFakeTimers({ now: Date.parse('2026-01-05T12:00:00Z') });
    const task = store.createTask('Recurring research', 60);
    store.finish(store.claim()!, { text: 'One', sources: [], sample: true });
    const clock = { time: '18:30', days: [1 as const], timeZone: 'UTC' };
    expect(store.schedule(task.id, clock)).toMatchObject({
      intervalSeconds: null,
      clock,
      nextRunAt: Date.parse('2026-01-05T18:30:00Z'),
    });
    expect(store.detail(task.id)!.events.at(-1)!.text).toBe(
      'Runs every Monday at 18:30 (UTC).',
    );
    expect(store.schedule(task.id, 600)).toMatchObject({
      intervalSeconds: 600,
      clock: null,
      nextRunAt: Date.now() + 600_000,
    });
  });
  it('keeps the intervals of a database from before the time of day', () => {
    const { store, path } = fixture();
    const task = store.createTask('Recurring research', 60);
    const raw = new DatabaseSync(path);
    raw.exec('ALTER TABLE tasks DROP COLUMN clock');
    raw.close();
    const upgraded = new Store(path);
    expect(upgraded.task(task.id)).toMatchObject({
      intervalSeconds: 60,
      clock: null,
    });
    const claim = upgraded.claim()!;
    const now = Date.now();
    upgraded.finish(claim, { text: 'One', sources: [], sample: true }, now);
    expect(upgraded.task(task.id)!.nextRunAt).toBe(now + 60_000);
    upgraded.close();
  });
  it('honours every excluded task id, however long the list', () => {
    // In memory: 550 inserts into a file database take over 10 seconds on Windows CI.
    const store = new Store(':memory:');
    const ids = Array.from(
      { length: 550 },
      (_, i) => store.createTask(`Job ${i}`).id,
    );
    const padding = Array.from({ length: 50 }, (_, i) => `other-${i}`);
    expect(store.claim(Date.now(), 180_000, [...ids, ...padding])).toBeNull();
    expect(store.claim(Date.now(), 180_000, ids.slice(0, 549))?.id).toBe(
      ids[549],
    );
    store.close();
  });
  it('filters in JS when the exclusion list is too long to bind', () => {
    const { store } = fixture();
    const first = store.createTask('First').id;
    const second = store.createTask('Second').id;
    const padding = Array.from({ length: 31_000 }, (_, i) => `other-${i}`);
    expect(store.claim(Date.now(), 180_000, [first, ...padding])?.id).toBe(
      second,
    );
    expect(
      store.claim(Date.now(), 180_000, [first, second, ...padding]),
    ).toBeNull();
  });
  it('global pause invalidates running leases and blocks queued jobs', () => {
    const { store } = fixture();
    const task = store.createTask('Research one');
    const claim = store.claim(Date.now())!;
    store.updateSettings({ paused: true });
    expect(store.claim(Date.now())).toBeNull();
    expect(
      store.finish(claim, { text: 'Late result', sources: [], sample: true }),
    ).toBe(false);
    store.updateSettings({ paused: false });
    expect(store.claim(Date.now())).toBeNull();
    expect(store.task(task.id)?.status).toBe('interrupted');
    store.action(task.id, 'run');
    expect(store.claim(Date.now())?.id).toBe(task.id);
  });
  it('holds expired work until the owner retries it', () => {
    const { store, path } = fixture();
    store.createTask('Recover me');
    const now = Date.now();
    const old = store.claim(now)!;
    const restarted = new Store(path);
    try {
      expect(restarted.claim(now + 180_001)).toBeNull();
      expect(restarted.task(old.id)?.status).toBe('interrupted');
      expect(restarted.detail(old.id)?.runs[0].status).toBe('interrupted');
      restarted.action(old.id, 'run');
      const recovered = restarted.claim(now + 180_001)!;
      expect(recovered.id).toBe(old.id);
      expect(recovered.lease).not.toBe(old.lease);
      expect(
        store.finish(old, { text: 'Old', sources: [], sample: true }),
      ).toBe(false);
      expect(
        restarted.finish(recovered, {
          text: 'New',
          sources: [],
          sample: true,
        }),
      ).toBe(true);
    } finally {
      restarted.close();
    }
  });
  it('claims other queued work while an expired run waits for review', () => {
    const { store } = fixture();
    const interrupted = store.createTask('Create the first page');
    const now = Date.now();
    const old = store.claim(now)!;
    const next = store.createTask('Research another topic');

    expect(store.claim(now + 180_001)?.id).toBe(next.id);
    expect(store.task(interrupted.id)?.status).toBe('interrupted');
    expect(store.detail(interrupted.id)?.runs[0].status).toBe('interrupted');
    expect(store.finish(old, { text: 'Late', sources: [], sample: true })).toBe(
      false,
    );
  });
  it('holds an expired run for review after a local page effect', () => {
    const { store, path } = fixture();
    const workspace = new WorkspaceStore(path, 'synthetic-owner');
    try {
      const dot = workspace.dots()[0];
      const thread = workspace.bindThread(
        'scheduled-thread',
        dot.id,
        'Scheduled work',
      );
      const task = store.createTask('Create the sample page once');
      workspace.bindTask(task.id, thread.id);
      const now = Date.now();
      const old = store.claim(now)!;
      const pages = pageAccess(workspace, dot.spaceId, thread.id, () => {});
      pages.create({ title: 'Sample', content: 'Synthetic fixture body' });

      expect(store.claim(now + 180_001)).toBeNull();
      expect(store.task(task.id)?.status).toBe('interrupted');
      expect(store.detail(task.id)?.runs[0].status).toBe('interrupted');
      expect(workspace.pages.list(dot.spaceId)).toHaveLength(1);
      expect(
        store.finish(old, { text: 'Late', sources: [], sample: true }),
      ).toBe(false);

      store.action(task.id, 'run');
      expect(store.claim(now + 180_002)?.id).toBe(task.id);
    } finally {
      workspace.close();
    }
  });
});
describe('claim exclusions', () => {
  it('skips an excluded task and claims another claimable one', () => {
    const { store } = fixture();
    const first = store.createTask('First');
    const second = store.createTask('Second');
    expect(store.claim(Date.now(), 180_000, [first.id])?.id).toBe(second.id);
    expect(store.task(first.id)?.status).toBe('queued');
  });
  it('returns null when the only claimable task is excluded', () => {
    const { store } = fixture();
    const task = store.createTask('Only');
    expect(store.claim(Date.now(), 180_000, [task.id])).toBeNull();
    expect(store.claim(Date.now())?.id).toBe(task.id);
  });
  it('does not recover or claim an excluded task whose lease expired', () => {
    const { store } = fixture();
    const task = store.createTask('Live elsewhere');
    const now = Date.now();
    store.claim(now);
    expect(store.claim(now + 180_001, 180_000, [task.id])).toBeNull();
    expect(store.task(task.id)?.status).toBe('running');
    // Once it is no longer excluded, the expired run is held for an explicit retry.
    expect(store.claim(now + 180_001)).toBeNull();
    expect(store.task(task.id)?.status).toBe('interrupted');
  });
});
