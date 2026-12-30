// Job times: what a job was expected to take, what it took, and what that says about the next one.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { hasWorkTimes, pastJobTimes } from '../src/server/work-time-tools.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  compareWork,
  formatDuration,
  formatRange,
  parseDuration,
  workTimesCsv,
  workTypes,
  type WorkTime,
} from '../src/shared/work-times.js';
import { parseCsv } from '../src/client/csv';
import { WorkTimes } from '../src/client/work-times/WorkTimes';
import { completion } from './fixtures/model-stream.js';

// The test renderer has no page to draw the panel on.
vi.mock('react-dom', () => ({ createPortal: (children: unknown) => children }));

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

let made = 0;
const job = (
  type: string,
  expected: number,
  took: number | null,
  name = '',
): WorkTime => {
  made += 1;
  return {
    id: `j${made}`,
    spaceId: 's',
    type,
    name,
    expectedMinutes: expected * 60,
    tookMinutes: took === null ? null : took * 60,
    createdAt: made,
    finishedAt: took === null ? null : made,
  };
};

describe('times as people write them', () => {
  it.each([
    ['6', 360],
    [' 1.5 ', 90],
    ['1,5', 90],
    ['1:30', 90],
    ['2h', 120],
    ['1h30m', 90],
    ['1 h 30 min', 90],
    ['2 hours', 120],
    ['45 min', 45],
    ['45m', 45],
    ['0:20', 20],
  ])('reads %j', (text, minutes) => {
    expect(parseDuration(text)).toBe(minutes);
  });
  it.each([
    '',
    ' ',
    '0',
    '0 min',
    '-3',
    'soon',
    '1:75',
    '6 6',
    '3 days',
    '1e3',
  ])('does not guess at %j', (text) =>
    expect(parseDuration(text)).toBeUndefined(),
  );
  it('writes them short', () => {
    expect([45, 360, 390].map(formatDuration)).toEqual([
      '45 min',
      '6 h',
      '6 h 30 min',
    ]);
    expect(formatRange({ from: 60, to: 60 })).toBe('1 h');
    expect(formatRange({ from: 540, to: 840 })).toBe('9 h to 14 h');
  });
});

describe('the comparison', () => {
  const pages = [
    job('Landing page', 6, 9),
    job('landing  page', 6, 14),
    job('Landing page', 5, 10),
  ];

  it('gives the range of finished jobs of one type', () => {
    const others = [job('Logo', 2, 3), job('Landing page', 6, null)];
    expect(compareWork([...pages, ...others], 'LANDING PAGE')).toMatchObject({
      type: 'Landing page',
      finished: 3,
      took: { from: 540, to: 840 },
      expected: { from: 300, to: 360 },
    });
  });

  it('gives no range below three finished jobs', () => {
    const result = compareWork(
      [...pages.slice(0, 2), job('Landing page', 6, null)],
      'Landing page',
    );
    expect(result.finished).toBe(2);
    expect(result.jobs).toHaveLength(2);
    expect(result).not.toHaveProperty('took');
  });

  it('looks at the newest ten', () => {
    const many = [
      job('Logo', 1, 90),
      ...Array.from({ length: 10 }, () => job('Logo', 1, 2)),
    ];
    const result = compareWork(many, 'logo');
    expect(result).toMatchObject({
      finished: 11,
      took: { from: 120, to: 120 },
    });
    expect(result.jobs).toHaveLength(10);
  });

  it('lists each type once', () => {
    expect(workTypes([...pages, job('Logo', 1, 1)])).toEqual([
      'Logo',
      'Landing page',
    ]);
  });

  it('writes a table that a spreadsheet reads as text', () => {
    const csv = workTimesCsv([
      { ...job('=1+1', 1.5, 2, 'Daniel, "the shop"'), createdAt: 0 },
      { ...job('Logo', 1, null), createdAt: 0 },
    ]);
    const { rows } = parseCsv(csv);
    expect(rows[0]).toEqual([
      'Type',
      'Job',
      'Expected hours',
      'Took hours',
      'Started',
      'Finished',
    ]);
    expect(rows[1]!.slice(0, 5)).toEqual([
      "'=1+1",
      'Daniel, "the shop"',
      '1.5',
      '2',
      '1970-01-01',
    ]);
    expect(rows[2]!.slice(3)).toEqual(['', '1970-01-01', '']);
  });
});

function rig() {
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
  const research = { mode: 'sample' as const, baseUrl: '' };
  const app = createApp({
    store,
    runner: new Runner(store, research),
    config: research,
    platform,
  });
  const request = (path: string, method = 'GET', body?: unknown) =>
    app.request(`/api${path}`, {
      method,
      ...(method === 'GET'
        ? {}
        : {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body ?? {}),
          }),
    });
  const dot = workspace.dots()[0]!;
  return { workspace, platform, request, dot, spaceId: dot.spaceId };
}

describe('the list of a Space', () => {
  it('starts, finishes, corrects and removes a job', async () => {
    const r = rig();
    const base = `/spaces/${r.spaceId}/work-times`;
    const response = await r.request(base, 'POST', {
      type: ' Landing   page ',
      expectedMinutes: 360,
    });
    expect(response.status).toBe(201);
    const { id, ...started } = (await response.json()) as WorkTime;
    expect(started).toMatchObject({
      type: 'Landing page',
      name: '',
      expectedMinutes: 360,
      tookMinutes: null,
      finishedAt: null,
    });
    const finish = async (tookMinutes: number) =>
      (await (
        await r.request(`/work-times/${id}/finish`, 'POST', { tookMinutes })
      ).json()) as WorkTime;
    const first = await finish(600);
    expect(first).toMatchObject({ tookMinutes: 600 });
    expect(await finish(660)).toEqual({ ...first, tookMinutes: 660 });
    const csv = await r.request(`${base}.csv`);
    expect(csv.headers.get('Content-Disposition')).toContain('job times.csv');
    expect(await csv.text()).toContain('Landing page,,6,11,');
    expect((await r.request(`/work-times/${id}`, 'DELETE')).status).toBe(200);
    expect(await (await r.request(base)).json()).toEqual({ jobs: [] });
    expect((await r.request(`/work-times/${id}`, 'DELETE')).status).toBe(404);
    expect(
      (await r.request(`/work-times/${id}/finish`, 'POST', { tookMinutes: 1 }))
        .status,
    ).toBe(404);
  });

  it('refuses what is not a job', async () => {
    const r = rig();
    const base = `/spaces/${r.spaceId}/work-times`;
    for (const body of [
      {},
      { type: '  ', expectedMinutes: 60 },
      { type: 'Logo', expectedMinutes: 0 },
      { type: 'Logo', expectedMinutes: 1.5 },
      { type: 'x'.repeat(61), expectedMinutes: 60 },
    ])
      expect((await r.request(base, 'POST', body)).status).toBe(400);
    expect((await r.request('/spaces/none/work-times')).status).toBe(404);
    expect((await r.request('/spaces/none/work-times.csv')).status).toBe(404);
  });
});

describe('what a Dot sees', () => {
  const fill = (workspace: WorkspaceStore, spaceId: string, count: number) => {
    for (let n = 0; n < count; n++)
      workspace.workTimes.add({
        spaceId,
        type: 'Landing page',
        name: `Client ${n + 1}`,
        expectedMinutes: 360,
        tookMinutes: 540 + n * 150,
      });
  };

  it('gets the range and the jobs behind it, or that there are too few', () => {
    const r = rig();
    fill(r.workspace, r.spaceId, 2);
    const few = pastJobTimes(r.workspace, r.dot.id, 'landing page');
    expect(few.types[0]).toMatchObject({ finishedJobs: 2 });
    expect(few.types[0]).toHaveProperty('tooFew');
    expect(few.types[0]).not.toHaveProperty('took');
    fill(r.workspace, r.spaceId, 1);
    expect(
      pastJobTimes(r.workspace, r.dot.id, 'a new landing page').types[0],
    ).toMatchObject({
      type: 'Landing page',
      took: '9 h to 11 h 30 min',
      expected: '6 h',
      jobs: [{ took: '9 h' }, { took: '11 h 30 min' }, { took: '9 h' }],
    });
    // Another word for it: the Dot sees what there is instead of nothing.
    expect(pastJobTimes(r.workspace, r.dot.id, 'homepage')).toMatchObject({
      types: [],
      otherTypes: ['Landing page'],
    });
  });

  it('sees only the Spaces it may use', () => {
    const r = rig();
    const closed = r.workspace.createSpace('Private', '');
    fill(r.workspace, closed.id, 3);
    expect(hasWorkTimes(r.workspace, r.dot.id)).toBe(false);
    expect(pastJobTimes(r.workspace, r.dot.id)).toMatchObject({
      types: [],
      otherTypes: [],
    });
  });

  it('is offered the tool only when there is a list', async () => {
    const r = rig();
    const bodies: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(String(init?.body));
      return completion({ role: 'assistant', content: 'All right.' });
    });
    r.workspace.bindThread('chat', r.dot.id, 'Quote');
    const { signal } = new AbortController();
    await r.platform.turn('chat', 'Quote a landing page.', signal);
    expect(bodies[0]).not.toContain('past_job_times');
    fill(r.workspace, r.spaceId, 1);
    await r.platform.turn('chat', 'And now?', signal);
    expect(bodies[1]).toContain('past_job_times');
    expect(bodies[1]).toContain('never one exact number');
  });
});

describe('the panel', () => {
  let view: ReactTestRenderer;
  beforeEach(() => vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true));
  const text = () => JSON.stringify(view.toJSON());
  const show = async (jobs: WorkTime[]) => {
    const sent: { url: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal('document', {
      activeElement: null,
      body: { style: {} },
      addEventListener() {},
      removeEventListener() {},
    });
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return Response.json({ jobs });
      sent.push({
        url: `${init!.method} ${url}`,
        body: JSON.parse(String(init!.body)) as Record<string, unknown>,
      });
      return Response.json({});
    });
    await act(async () => {
      view = create(
        <WorkTimes space={{ id: 's', name: 'Studio' }} onClose={() => {}} />,
        {
          createNodeMock: () => ({
            focus() {},
            contains: () => false,
            querySelectorAll: () => [],
            querySelector: () => null,
          }),
        },
      );
    });
    cleanups.push(() => act(async () => view.unmount()));
    const field = (id: string) =>
      view.root.find(
        (item) =>
          item.type === 'input' &&
          (String(item.props.id ?? '').endsWith(`-${id}`) ||
            item.props['aria-label'] === id),
      );
    const type = (id: string, value: string) =>
      act(async () => field(id).props.onChange({ target: { value } }));
    const submit = (nth: number) =>
      act(async () =>
        view.root.findAllByType('form')[nth]!.props.onSubmit({
          preventDefault() {},
        }),
      );
    return { sent, type, submit };
  };

  it('shows how long the last ones took while a new job is typed', async () => {
    const page = await show([
      job('Landing page', 6, 9, 'Bakery'),
      job('Landing page', 6, 14),
      job('Landing page', 6, 10),
    ]);
    await page.type('type', 'landing page');
    await page.type('expected', '6');
    expect(text()).toContain('9 h to 14 h');
    expect(text()).toContain('less than any of them took');
    expect(text()).toContain('Bakery');
    await page.type('expected', '10');
    expect(text()).not.toContain('less than any of them took');
    await page.submit(0);
    expect(page.sent).toEqual([
      {
        url: 'POST /api/spaces/s/work-times',
        body: {
          type: 'landing page',
          name: '',
          expectedMinutes: 600,
          tookMinutes: null,
        },
      },
    ]);
  });

  it('says that two jobs are not enough', async () => {
    const page = await show([job('Logo', 1, 2), job('Logo', 1, 3)]);
    await page.type('type', 'Logo');
    expect(text()).toContain('enough to compare');
    expect(text()).not.toContain('2 h to 3 h');
  });

  it('finishes a started job, and only with a time it understands', async () => {
    const page = await show([job('Logo', 1, null, 'Bakery')]);
    await page.type('How long Logo, Bakery took', 'long');
    await page.submit(1);
    expect(page.sent).toEqual([]);
    await page.type('How long Logo, Bakery took', '1:30');
    await page.submit(1);
    expect(page.sent).toMatchObject([
      { url: expect.stringContaining('/finish'), body: { tookMinutes: 90 } },
    ]);
  });
});
