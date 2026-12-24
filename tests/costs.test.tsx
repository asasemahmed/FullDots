// What model use costs: from the owner's prices, and never a guess for what is not known.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelPrices, priceFrom } from '../src/client/costs/ModelPrices';
import { createApp } from '../src/server/app.js';
import { Costs } from '../src/server/costs/costs.js';
import { PriceStore } from '../src/server/costs/price-store.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { UsageStore } from '../src/server/usage-store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  costOf,
  costText,
  tokenText,
  type ModelSpend,
} from '../src/shared/costs.js';
import type { DotSpend } from '../src/shared/types.js';
import { completion } from './fixtures/model-stream.js';
import { used } from './fixtures/usage.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const DAY = 86_400_000;
const NOON = Date.UTC(2026, 9, 11, 12);
const million = 1_000_000;

function ledger(db = new DatabaseSync(':memory:')) {
  const usage = new UsageStore(db);
  const prices = new PriceStore(db);
  return { usage, prices, costs: new Costs(usage, prices) };
}

describe('what use costs', () => {
  it('counts cached input at its own price, or as other input without one', () => {
    const tokens = {
      input: 3 * million,
      cachedInput: million,
      output: million,
    };
    expect(costOf(tokens, { input: 2, cachedInput: 0.5, output: 8 })).toBe(
      12.5,
    );
    expect(costOf(tokens, { input: 2, cachedInput: null, output: 8 })).toBe(14);
  });

  it('is right for a Dot that changed models during the month', () => {
    const { usage, prices, costs } = ledger();
    prices.set('openai', 'big', { input: 10, cachedInput: null, output: 40 });
    prices.set('openai', 'small', { input: 1, cachedInput: null, output: 4 });
    usage.record('scout', used(million, 100_000), NOON - 3 * DAY);
    usage.record('scout', used(million, 0, { model: 'small' }), NOON);
    usage.record('other', used(million, 0), NOON);
    const { today, month } = costs.ofDot('scout', NOON);
    expect(today).toEqual({ amount: 1, unpricedTokens: 0, unreportedTurns: 0 });
    expect(month.amount).toBe(15);
  });

  it('is the same model at another provider only with its own price', () => {
    const { usage, prices, costs } = ledger();
    prices.set('openai', 'big', { input: 10, cachedInput: null, output: 40 });
    usage.record('scout', used(million, 0, { providerId: 'other' }), NOON);
    expect(costs.ofDot('scout', NOON).today.amount).toBeNull();
  });

  it('follows a price that is entered or corrected later, and forgets a removed one', () => {
    const { usage, prices, costs } = ledger();
    usage.record('scout', used(million, 0), NOON);
    const today = () => costs.ofDot('scout', NOON).today.amount;
    expect(today()).toBeNull();
    prices.set('openai', 'big', { input: 5, cachedInput: null, output: 1 });
    expect(today()).toBe(5);
    prices.set('openai', 'big', { input: 6, cachedInput: null, output: 1 });
    expect(today()).toBe(6);
    prices.set('openai', 'big', null);
    expect(today()).toBeNull();
  });

  it('says what it does not know instead of counting it as zero', () => {
    const { usage, prices, costs } = ledger();
    prices.set('openai', 'big', { input: 5, cachedInput: null, output: 1 });
    usage.record('scout', used(million, 0), NOON);
    usage.record('scout', used(700, 300, { model: 'new' }), NOON);
    usage.record('scout', [], NOON);
    expect(costs.ofDot('scout', NOON).today).toEqual({
      amount: 5,
      unpricedTokens: 1000,
      unreportedTurns: 1,
    });
    expect(costs.ofDot('idle', NOON).today.amount).toBe(0);
  });

  it('knows that a model on the own computer costs nothing, unless it has a price', () => {
    const { usage, prices, costs } = ledger();
    const local = { providerId: 'ollama', model: 'llama', local: true };
    usage.record('scout', used(million, 0, local), NOON);
    expect(costs.ofDot('scout', NOON).today.amount).toBe(0);
    prices.set('ollama', 'llama', { input: 2, cachedInput: null, output: 2 });
    expect(costs.ofDot('scout', NOON).today.amount).toBe(2);
  });

  it('lists the models of the last 30 days, the most used first', () => {
    const { usage, prices, costs } = ledger();
    prices.set('openai', 'big', { input: 5, cachedInput: 1, output: 1 });
    usage.record('scout', used(10, 0, { model: 'gone' }), NOON - 30 * DAY);
    usage.record('scout', used(1000, 0, { model: 'small' }), NOON);
    usage.record(
      'scout',
      used(million, 0, { cachedInput: million }),
      NOON - DAY,
    );
    usage.record('other', used(million, 0, { providerName: 'Renamed' }), NOON);
    expect(costs.models(NOON)).toEqual([
      {
        providerId: 'openai',
        providerName: 'Renamed',
        model: 'big',
        local: false,
        tokens: { input: 2 * million, cachedInput: million, output: 0 },
        price: { input: 5, cachedInput: 1, output: 1 },
        cost: 6,
      },
      expect.objectContaining({ model: 'small', price: null, cost: null }),
    ]);
  });

  it('keeps use from before the model was recorded, without a cost', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE dot_usage(dotId TEXT NOT NULL, day TEXT NOT NULL,
      inputTokens INTEGER NOT NULL DEFAULT 0, outputTokens INTEGER NOT NULL DEFAULT 0,
      turns INTEGER NOT NULL DEFAULT 0, unreportedTurns INTEGER NOT NULL DEFAULT 0,
      warnedAt INTEGER, PRIMARY KEY(dotId, day));
      INSERT INTO dot_usage VALUES('scout', '2026-10-11', 900, 100, 3, 0, NULL);`);
    const { usage, prices, costs } = ledger(db);
    prices.set('openai', 'big', { input: 5, cachedInput: null, output: 1 });
    expect(costs.ofDot('scout', NOON).today).toEqual({
      amount: null,
      unpricedTokens: 1000,
      unreportedTurns: 0,
    });
    expect(usage.record('scout', used(million, 0), NOON)).toBe(million + 1000);
    expect(costs.ofDot('scout', NOON).today).toMatchObject({
      amount: 5,
      unpricedTokens: 1000,
    });
  });

  it('is put in words that do not claim too much', () => {
    const say = (amount: number | null, unpricedTokens = 0, turns = 0) =>
      costText({ amount, unpricedTokens, unreportedTurns: turns });
    expect([
      say(1234.5),
      say(1.2, 10),
      say(1.2, 0, 1),
      say(0.004),
      say(0.004, 10),
      say(0),
      say(null, 10),
    ]).toEqual([
      'about $1,234.50',
      'at least $1.20',
      'at least $1.20',
      'under $0.01',
      'cost unknown',
      'no cost',
      'cost unknown',
    ]);
    expect([950, 12_400, 1_500_000, 12_300_000].map(tokenText)).toEqual([
      '950',
      '12k',
      '1.5M',
      '12M',
    ]);
  });
});

describe('a turn', () => {
  function install() {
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
    const dot = workspace.dots()[0]!;
    workspace.bindThread('chat', dot.id, 'Costs');
    const config = { mode: 'live' as const, baseUrl: 'https://unused.invalid' };
    const app = createApp({
      store,
      runner: new Runner(store, config),
      config,
      platform,
    });
    return { workspace, platform, dot, app };
  }
  const step = (index: number) =>
    completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call-${index}`,
            type: 'function',
            function: { name: 'list_authorized_spaces', arguments: '{}' },
          },
        ],
      },
      'tool_calls',
      {
        prompt_tokens: 1000,
        completion_tokens: 10,
        prompt_tokens_details: { cached_tokens: 400 },
      },
    );

  it('adds up its model calls, with cached input apart', async () => {
    const t = install();
    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(step(1))
      .mockResolvedValueOnce(step(2))
      .mockResolvedValueOnce(
        completion({ role: 'assistant', content: 'Done.' }, 'stop', {
          prompt_tokens: 1500,
          completion_tokens: 30,
        }),
      );
    await t.platform.turn('chat', 'Look.', new AbortController().signal);
    expect(t.workspace.costs.models()).toMatchObject([
      {
        providerId: 'env',
        model: 'custom-model',
        tokens: { input: 3500, cachedInput: 800, output: 50 },
      },
    ]);
    expect(t.workspace.usage.summary(t.dot.id).days[0]!.turns).toBe(1);
  });

  it('that was stopped counts what it had used until then', async () => {
    const t = install();
    const stop = new AbortController();
    let calls = 0;
    vi.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      if (++calls === 1) return Promise.resolve(step(1));
      queueMicrotask(() => stop.abort());
      return new Promise((_resolve, reject) =>
        init!.signal!.addEventListener('abort', () =>
          reject(new DOMException('Stopped', 'AbortError')),
        ),
      );
    });
    await t.platform.turn('chat', 'Look.', stop.signal).catch(() => {});
    await vi.waitFor(() =>
      expect(t.workspace.usage.summary(t.dot.id).today).toBe(1010),
    );
    expect(t.workspace.usage.summary(t.dot.id).days[0]!.unreportedTurns).toBe(
      0,
    );
  });

  it('is listed with its cost once there is a price', async () => {
    const t = install();
    t.workspace.usage.record(t.dot.id, used(million, 0));
    const put = (body: unknown) =>
      t.app.request('/api/usage/prices', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    const model = { providerId: 'openai', model: 'big' };
    const price = { input: 2.5, cachedInput: null, output: 10 };
    expect((await put({ ...model, price })).status).toBe(200);
    for (const wrong of [
      { ...model, price: { ...price, input: -1 } },
      { ...model, price: { ...price, output: null } },
      { ...model, price: { ...price, currency: 'EUR' } },
      { model: 'big', price },
      null,
    ])
      expect((await put(wrong)).status).toBe(400);
    const body = (await (await t.app.request('/api/usage')).json()) as {
      dots: DotSpend[];
      models: ModelSpend[];
    };
    expect(body.dots[0]!.cost.month.amount).toBe(2.5);
    expect(body.models).toMatchObject([{ model: 'big', price, cost: 2.5 }]);
  });
});

describe('the price list', () => {
  it('reads what the owner typed', () => {
    const read = (input: string, cachedInput: string, output: string) =>
      priceFrom({ input, cachedInput, output });
    expect(read('2,50', '', ' 10 ')).toEqual({
      input: 2.5,
      cachedInput: null,
      output: 10,
    });
    expect(read('0', '0', '0')).toEqual({
      input: 0,
      cachedInput: 0,
      output: 0,
    });
    expect(read('', ' ', '')).toBeNull();
    for (const wrong of [
      read('2', '', ''),
      read('', '1', '2'),
      read('-1', '', '2'),
      read('two', '', '2'),
    ])
      expect(wrong).toBeUndefined();
  });

  it('shows which models have no price, and saves one', async () => {
    const requests: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        requests.push([path, JSON.parse(String(init?.body))]);
        return Response.json({ ok: true });
      }),
    );
    const spend: ModelSpend = {
      providerId: 'openai',
      providerName: 'OpenAI',
      model: 'big',
      local: false,
      tokens: { input: 340_000, cachedInput: 0, output: 0 },
      price: null,
      cost: null,
    };
    const saved = vi.fn();
    let view!: ReactTestRenderer;
    act(() => {
      view = create(
        <ModelPrices
          models={[
            spend,
            { ...spend, providerId: 'ollama', local: true, cost: 0 },
          ]}
          onSaved={saved}
        />,
      );
    });
    const text = JSON.stringify(view.toJSON());
    expect(text).toContain('1 model without a price');
    expect(text).toContain('cost unknown');
    expect(text).toContain('runs on your computer');
    const row = view.root.findAllByType('form')[0]!;
    const type = (index: number, value: string) =>
      act(() =>
        row
          .findAllByType('input')
          .at(index)!
          .props.onChange({ target: { value } }),
      );
    const submit = () =>
      act(async () => row.props.onSubmit({ preventDefault: () => {} }));
    type(0, '2.5');
    await submit();
    expect(requests).toEqual([]);
    expect(row.findByProps({ role: 'alert' }).children).toEqual([
      'Enter a price for input and one for output.',
    ]);
    type(2, '10');
    await submit();
    expect(requests).toEqual([
      [
        '/api/usage/prices',
        {
          providerId: 'openai',
          model: 'big',
          price: { input: 2.5, cachedInput: null, output: 10 },
        },
      ],
    ]);
    expect(saved).toHaveBeenCalledOnce();
  });
});
