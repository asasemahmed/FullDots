// What a run of a task usually costs, from its own earlier runs, and the limit that ends one early.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
import { api } from '../src/client/api';
import { limitFrom, RunCostCard } from '../src/client/costs/RunCostCard';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  forecastText,
  runCostText,
  type RunLimit,
  type TaskCosts,
} from '../src/shared/costs.js';
import { completion } from './fixtures/model-stream.js';
import { used } from './fixtures/usage.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const MINUTE = 60_000;
const PRICE = { input: 1, cachedInput: null, output: 10 };

function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'first-key',
    model: 'fake',
    baseUrl: 'https://model.invalid/v1',
    voiceName: 'marin',
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const dot = workspace.dots()[0]!;
  workspace.bindThread('chat', dot.id, 'Prices');
  const task = store.createTask('Check the prices.', { intervalSeconds: 60 });
  workspace.bindTask(task.id, 'chat');
  let now = Date.now();
  /** One finished run that took this long, with what its models used. */
  const ran = (minutes: number, ...tokens: Parameters<typeof used>[]) => {
    now += 60 * MINUTE;
    const claim = store.claim(now, 60 * MINUTE)!;
    platform.runCosts.record(
      task.id,
      tokens.flatMap((one) => used(...one)),
    );
    now += minutes * MINUTE;
    store.finish(claim, { text: 'Done.', sources: [], sample: false }, now);
  };
  const config = { mode: 'live' as const, baseUrl: 'https://model.invalid' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  const put = (limit: unknown, id = task.id) =>
    app.request(`/api/tasks/${id}/cost`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ limit }),
    });
  const costs = () => platform.runCosts.of(task.id)!;
  const events = () => store.detail(task.id)!.events.map(({ text }) => text);
  return { store, workspace, platform, task, ran, app, put, costs, events };
}

describe('the estimate', () => {
  it('says that there is no history before the first run', () => {
    const { costs } = install();
    expect(costs()).toEqual({ forecast: null, last: null, limit: null });
    expect(forecastText(costs().forecast)).toMatch(/^No history yet\./);
  });

  it('takes the middle and the high end of the runs of this task', () => {
    const t = install();
    const [model] = used(0, 0);
    t.workspace.prices.set(model!.providerId, model!.model, PRICE);
    // $0.10 to $1.00, and 1 to 10 minutes; the order does not matter.
    for (const n of [7, 1, 10, 4, 2, 9, 5, 3, 8, 6]) t.ran(n, [n * 100_000, 0]);
    const { forecast, last } = t.costs();
    expect(forecast).toMatchObject({
      runs: 10,
      usual: { ms: 5 * MINUTE, tokens: 500_000 },
      high: { ms: 9 * MINUTE, tokens: 900_000 },
      unpriced: [],
    });
    expect(forecast!.usual.dollars).toBeCloseTo(0.5);
    expect(last).toMatchObject({ ms: 6 * MINUTE, tokens: 600_000 });
    expect(forecastText(forecast)).toBe(
      'Usually about $0.50 and 5 min, at the high end about $0.90 and 9 min. From its last 10 runs.',
    );
  });

  it('follows a task that has changed: only the last 20 runs count', () => {
    const t = install();
    for (let n = 0; n < 5; n++) t.ran(50, [900_000, 0]);
    for (let n = 0; n < 20; n++) t.ran(1, [1000, 0]);
    expect(t.costs().forecast).toMatchObject({
      runs: 20,
      high: { ms: MINUTE, tokens: 1000 },
    });
  });

  it('shows tokens and never zero when a model has no price', () => {
    const t = install();
    t.ran(2, [12_000, 0]);
    const { forecast, last } = t.costs();
    expect(last!.dollars).toBeNull();
    expect(forecast!.usual.dollars).toBeNull();
    expect(forecastText(forecast)).toBe(
      `Usually 12k tokens and 2 min. From its only run so far. To see dollars, enter a price for ${used(0, 0)[0]!.model} under Model prices.`,
    );
  });

  it('gives only the time when no provider said what it used', () => {
    const t = install();
    t.ran(3);
    expect(forecastText(t.costs().forecast)).toBe(
      'Usually 3 min. From its only run so far. What it uses is not known, because the provider did not say.',
    );
    // One run that is known says more than those that are not.
    t.ran(4, [5000, 0]);
    expect(t.costs().forecast).toMatchObject({
      runs: 1,
      usual: { tokens: 5000, ms: 4 * MINUTE },
    });
  });

  it('writes amounts and times to read at a glance', () => {
    const text = (dollars: number, ms: number) =>
      runCostText({ dollars, ms, tokens: 1 });
    expect(text(0.004, 20_000)).toBe('under $0.01 and under a minute');
    expect(text(0, 60 * MINUTE)).toBe('no cost and 1 hr');
    expect(text(2, 75 * MINUTE)).toBe('about $2.00 and 1 hr 15 min');
  });
});

describe('the limit of a run', () => {
  /** Runs the task with a model that reads the Space again and again until it has no tools. */
  async function run(t: ReturnType<typeof install>, limit?: RunLimit) {
    if (limit) t.store.setRunLimit(t.task.id, limit);
    const calls: { tools: boolean; system: string }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      const body = JSON.parse(String(init!.body)) as {
        tools?: unknown[];
        messages: { role: string; content: string }[];
      };
      const tools = !!body.tools?.length;
      calls.push({ tools, system: JSON.stringify(body.messages) });
      const usage = { prompt_tokens: 100_000, completion_tokens: 0 };
      if (!tools || calls.length === 5)
        return completion(
          { role: 'assistant', content: 'This is what I found.' },
          'stop',
          usage,
        );
      return completion(
        {
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: `call_${calls.length}`,
              type: 'function',
              function: {
                name: 'create_space_page',
                arguments: JSON.stringify({
                  title: `Page ${calls.length}`,
                  content: 'Text',
                }),
              },
            },
          ],
        },
        'tool_calls',
        usage,
      );
    });
    const claim = t.store.claim()!;
    const text = await t.platform.turn(
      'chat',
      t.task.prompt,
      new AbortController().signal,
      { source: 'task', ref: t.task.id },
    );
    t.store.finish(claim, { text, sources: [], sample: false });
    return { calls, text };
  }

  it('lets a run without a limit work to the end, and keeps what it used', async () => {
    const t = install();
    expect((await run(t)).calls).toHaveLength(5);
    expect(t.costs().last).toMatchObject({ tokens: 500_000 });
  });

  it('ends with a summary while there is still room for it', async () => {
    const t = install();
    const { calls, text } = await run(t, { unit: 'tokens', amount: 450_000 });
    // A fourth call with tools would leave no room for the summary.
    expect(calls.map(({ tools }) => tools)).toEqual([true, true, true, false]);
    expect(calls.at(-1)!.system).toContain('reached the limit the owner set');
    expect(text).toContain('This is what I found.');
    expect(t.costs().last).toMatchObject({ tokens: 400_000 });
    expect(t.events()).toContain(
      'Ended early with a summary, to stay within 450,000 tokens.',
    );
  });

  it('counts dollars with the prices of the owner', async () => {
    const t = install();
    t.workspace.prices.set('env', 'fake', PRICE);
    const { calls } = await run(t, { unit: 'dollars', amount: 0.35 });
    expect(calls).toHaveLength(3);
    expect(t.costs().last!.dollars).toBeCloseTo(0.3);
  });

  it('says so when it cannot be checked', async () => {
    const t = install();
    const { calls } = await run(t, { unit: 'dollars', amount: 0.3 });
    expect(calls).toHaveLength(5);
    expect(
      t.events().filter((text) => text.includes('was not checked')),
    ).toEqual(['The limit of $0.30 was not checked: fake has no price.']);
  });
});

describe('setting the limit', () => {
  it('refuses dollars for a model without a price', async () => {
    const t = install();
    const dollars = { unit: 'dollars', amount: 1 };
    const refused = await t.put(dollars);
    expect(refused.status).toBe(400);
    expect(await refused.json()).toEqual({
      error: expect.stringContaining('fake has no price yet'),
    });
    expect(t.costs().limit).toBeNull();
    t.workspace.prices.set('env', 'fake', PRICE);
    expect(await (await t.put(dollars)).json()).toMatchObject({
      limit: dollars,
    });
    expect(t.events()).toContain('A run may now use up to $1.00.');
    expect(await (await t.put(null)).json()).toMatchObject({ limit: null });
  });

  it('refuses what is no limit, and a task that does not exist', async () => {
    const t = install();
    for (const limit of [
      { unit: 'dollars', amount: 0 },
      { unit: 'tokens', amount: 10 },
      { unit: 'tokens', amount: 1000.5 },
      { unit: 'euros', amount: 5 },
      undefined,
    ])
      expect((await t.put(limit)).status).toBe(400);
    expect((await t.put(null, 'gone')).status).toBe(404);
    expect((await t.app.request('/api/tasks/gone/cost')).status).toBe(404);
  });

  it('reads what the owner types', () => {
    expect(limitFrom(' 1,50 ', 'dollars')).toEqual({
      unit: 'dollars',
      amount: 1.5,
    });
    expect(limitFrom('20,000', 'tokens')).toEqual({
      unit: 'tokens',
      amount: 20_000,
    });
    expect(limitFrom('', 'tokens')).toBeNull();
    for (const text of ['0', '-1', 'one'])
      expect(limitFrom(text, 'dollars')).toBeUndefined();
  });

  it('shows the estimate on the task and saves the limit there', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const run = { ms: 5 * MINUTE, tokens: 9000, dollars: 0.35 };
    const costs: TaskCosts = {
      forecast: { runs: 14, usual: run, high: run, unpriced: [] },
      last: { ...run, dollars: 0.31 },
      limit: null,
    };
    vi.mocked(api).mockImplementation(async (_path, method, body) =>
      method ? { ...costs, ...(body as object) } : costs,
    );
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(<RunCostCard taskId="t1" runCount={14} />);
    });
    const text = () => JSON.stringify(view.toJSON());
    expect(text()).toContain('Usually about $0.35 and 5 min.');
    expect(text()).toContain('about $0.31 and 5 min');
    const { root } = view;
    act(() =>
      root.findByType('input').props.onChange({ target: { value: '1' } }),
    );
    await act(async () =>
      root.findByType('form').props.onSubmit({ preventDefault: () => {} }),
    );
    expect(api).toHaveBeenLastCalledWith('/tasks/t1/cost', 'PUT', {
      limit: { unit: 'dollars', amount: 1 },
    });
    expect(root.findByType('button').props.disabled).toBe(true);
    act(() => view.unmount());
  });
});
