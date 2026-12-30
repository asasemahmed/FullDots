// By heart: the reading steps that every run of a repeating task begins with are done without the model.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import {
  ByHeart,
  FRESH_AFTER,
  onlyReads,
  STRIKES,
} from '../src/server/by-heart/service.js';
import {
  coversTime,
  describeInput,
  inputFor,
  learn,
  seenCall,
  waitsFor,
  type Trace,
} from '../src/server/by-heart/steps.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { ByHeartStatus } from '../src/shared/types.js';
import { ByHeartCard } from '../src/client/by-heart/ByHeartCard';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const day = (date: string) => Date.parse(`${date}T08:00:00Z`);

describe('learning steps', () => {
  /** Runs of one call each, on the given days. */
  const runs = (inputs: [date: string, args: unknown][]): Trace[] =>
    inputs.map(([date, args]) => ({
      at: day(date),
      calls: [seenCall('search_web', args, [])],
    }));

  it('needs three runs that agree', () => {
    const same = runs([
      ['2026-12-01', { query: 'prices' }],
      ['2026-12-02', { query: 'prices' }],
      ['2026-12-03', { query: 'prices' }],
    ]);
    expect(learn(same.slice(1))).toEqual([]);
    const [step] = learn(same);
    expect(inputFor(step!, [], day('2026-12-04'))).toEqual({
      args: { query: 'prices' },
    });
    const other = runs([
      ['2026-12-01', { query: 'prices' }],
      ['2026-12-02', { query: 'prices' }],
      ['2026-12-03', { query: 'price list' }],
    ]);
    expect(learn(other)).toEqual([]);
  });

  it('moves dates with the day, across a month', () => {
    const [step] = learn(
      runs([
        ['2026-12-28', { query: 'orders from 2026-12-27 to 2026-12-28' }],
        ['2026-12-29', { query: 'orders from 2026-12-28 to 2026-12-29' }],
        ['2026-12-30', { query: 'orders from 2026-12-29 to 2026-12-30' }],
      ]),
    );
    expect(inputFor(step!, [], day('2027-01-01'))).toEqual({
      args: { query: 'orders from 2026-12-31 to 2027-01-01' },
    });
    expect(describeInput(step!)).toContain('moves with the date');
  });

  it('leaves a step to the model while it cannot tell a fixed date from a moving one', () => {
    const at = day('2026-12-24');
    const [step] = learn(
      [0, 1, 2].map((hour) => ({
        at: at + hour * 3_600_000,
        calls: [seenCall('search_web', { query: 'news 2026-12-24' }, [])],
      })),
    );
    expect(inputFor(step!, [], at + 2.5 * 3_600_000)).toBeDefined();
    expect(inputFor(step!, [], at + 86_400_000)).toBeUndefined();
  });

  it('uses a date only at an hour at which every time zone that fits agrees', () => {
    // 06:00 in Hanoi is 23:00 of the day before in UTC.
    const early = (date: string) => Date.parse(`${date}T23:00:00Z`);
    const [step] = learn(
      ['2026-12-01', '2026-12-02', '2026-12-03'].map((date, index) => ({
        at: early(date),
        calls: [
          seenCall('search_web', { query: `news 2026-12-0${index + 2}` }, []),
        ],
      })),
    );
    expect(inputFor(step!, [], early('2026-12-04'))).toEqual({
      args: { query: 'news 2026-12-05' },
    });
    // "Run now" at 09:00 in Hanoi: the day of the run is another one in UTC than before.
    expect(
      inputFor(step!, [], Date.parse('2026-12-05T02:00:00Z')),
    ).toBeUndefined();
  });

  it('copies values from earlier results, also from JSON inside a text', () => {
    const listing = (id: string) => ({
      content: [{ type: 'text', text: JSON.stringify({ latest: { id } }) }],
    });
    const traces = ['page-aaa', 'page-bbb', 'page-ccc'].map((id, index) => ({
      at: day(`2026-12-0${index + 1}`),
      calls: [
        seenCall('list_space_pages', {}, []),
        seenCall('read_space_page', { id }, [{ call: 0, result: listing(id) }]),
      ],
    }));
    const steps = learn(traces);
    expect(steps).toHaveLength(2);
    expect(steps.map(waitsFor)).toEqual([-1, 0]);
    expect(
      inputFor(steps[1]!, [listing('page-ddd')], day('2026-12-04')),
    ).toEqual({ args: { id: 'page-ddd' } });
    // The result has another shape now: nothing is guessed.
    expect(
      inputFor(steps[1]!, [{ content: [] }], day('2026-12-04')),
    ).toBeUndefined();
    expect(describeInput(steps[1]!)).toBe('from step 1');
  });

  it('leaves a value to the model when it was always the same but is no longer in its place', () => {
    const traces = [1, 2, 3].map((date) => ({
      at: day(`2026-12-0${date}`),
      calls: [
        seenCall('list_space_pages', {}, []),
        seenCall('read_space_page', { id: 'suppliers' }, [
          { call: 0, result: [{ id: 'suppliers' }, { id: 'archive' }] },
        ]),
      ],
    }));
    const step = learn(traces)[1]!;
    const now = day('2026-12-04');
    expect(inputFor(step, [[{ id: 'suppliers' }]], now)).toEqual({
      args: { id: 'suppliers' },
    });
    expect(inputFor(step, [[{ id: 'new page' }]], now)).toBeUndefined();
  });

  it('stops at the first step that differs', () => {
    const traces = ['one', 'two', 'three'].map((word, index) => ({
      at: day(`2026-12-0${index + 1}`),
      calls: [
        seenCall('search_web', { query: 'prices' }, []),
        seenCall('search_web', { query: word }, []),
        seenCall('search_web', { query: 'prices' }, []),
      ],
    }));
    expect(learn(traces)).toHaveLength(1);
  });

  it('asks the model again when time moved further than the runs show', () => {
    const at = (...dates: string[]) =>
      dates.map((date) => ({ at: day(date), calls: [] }));
    const inDecember = at('2026-12-01', '2026-12-02', '2026-12-03');
    expect(coversTime(inDecember, day('2026-12-30'))).toBe(true);
    expect(coversTime(inDecember, day('2027-01-01'))).toBe(false);
    const overAMonth = at('2026-11-30', '2026-12-01', '2026-12-02');
    expect(coversTime(overAMonth, day('2026-12-31'))).toBe(true);
    const sameDay = at('2026-12-01', '2026-12-01', '2026-12-01');
    expect(coversTime(sameDay, day('2026-12-02'))).toBe(false);
  });
});

describe('which tools only read', () => {
  it('fails closed', () => {
    for (const tool of ['search_web', 'read_space_page', 'read_space_file'])
      expect(onlyReads(tool)).toBe(true);
    for (const tool of [
      'edit_space_page',
      'save_space_file',
      'ask_owner',
      'delegate_to_dot',
      'message_dot',
      'computer_navigate',
      'computer_exec',
      'made_up_tool',
      'mcp__crm__list',
    ])
      expect(onlyReads(tool)).toBe(false);
  });

  it('takes the word of a connector only while the owner has not said otherwise', () => {
    const read = { readOnly: true, destructive: false };
    expect(onlyReads('mcp__crm__list', read)).toBe(true);
    expect(onlyReads('mcp__crm__list', { ...read, override: 'allow' })).toBe(
      true,
    );
    for (const patch of [
      { readOnly: false },
      { destructive: true },
      { override: 'ask' as const },
      { override: 'deny' as const },
      { category: 'send_messages' as const },
    ])
      expect(onlyReads('mcp__crm__list', { ...read, ...patch })).toBe(false);
  });
});

interface Request {
  messages: {
    role: string;
    content: unknown;
    tool_calls?: { function: { name: string; arguments: string } }[];
  }[];
}
type Ask = [tool: string, args: Record<string, unknown>];

const newId = () => `model-${Math.random().toString(36).slice(2)}`;
const calls = (list: Ask[], id: (index: number) => string = newId) =>
  completion(
    {
      role: 'assistant',
      tool_calls: list.map(([name, args], index) => ({
        index,
        id: id(index),
        type: 'function',
        function: { name, arguments: JSON.stringify(args) },
      })),
    },
    'tool_calls',
  );
const says = (content: string) => completion({ role: 'assistant', content });

/** An install with one repeating task, and a model whose answers the test writes. */
function install(answer: (tools: number, request: Request) => Response) {
  vi.useFakeTimers({ toFake: ['Date'], now: day('2026-12-01') });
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
  const requests: Request[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const request = JSON.parse(String(init?.body)) as Request;
    requests.push(request);
    // The calls of this turn: everything after the last message to the Dot.
    const from = request.messages.findLastIndex(({ role }) => role === 'user');
    const done = request.messages
      .slice(from)
      .filter(({ role }) => role === 'tool').length;
    return answer(done, request);
  });
  const dot = workspace.dots()[0]!;
  workspace.bindThread('chat', dot.id, 'Suppliers');
  const task = store.createTask('Check the supplier pages.', {
    kind: 'repeat',
    intervalSeconds: 86_400,
  });
  workspace.bindTask(task.id, 'chat');
  const page = (title: string) =>
    workspace.pages.create(dot.spaceId, { title, content: `${title} text` });
  let date = day('2026-12-01');
  /** One scheduled run, on the next day. Returns how often the model was asked. */
  const run = async () => {
    vi.setSystemTime((date += 86_400_000));
    const before = requests.length;
    await platform.turn('chat', task.prompt, new AbortController().signal, {
      source: 'task',
      ref: task.id,
    });
    return requests.length - before;
  };
  const status = () => platform.byHeart.status(task.id)!;
  return { store, workspace, platform, requests, dot, task, page, run, status };
}

describe('a repeating task', () => {
  it('does its reading steps at once and leaves the rest to the model', async () => {
    const pages: { id: string }[] = [];
    const t = install((done) =>
      done < 2
        ? calls([['read_space_page', { id: pages[done]!.id }]])
        : done === 2
          ? calls([
              ['create_space_page', { title: 'Report', content: 'New price' }],
            ])
          : says('Report written.'),
    );
    pages.push(t.page('Supplier A'), t.page('Supplier B'));
    expect([await t.run(), await t.run()]).toEqual([4, 4]);
    expect(t.status()).toMatchObject({ steps: [], watched: 2, saving: null });
    expect(await t.run()).toBe(4);
    expect(t.status().steps).toEqual([
      { tool: 'read_space_page', input: 'Supplier A' },
      { tool: 'read_space_page', input: 'Supplier B' },
    ]);
    expect(t.platform.byHeart.known()).toEqual(new Set([t.task.id]));

    // Both pages are read before the model is asked once; writing is still its decision.
    expect(await t.run()).toBe(2);
    const asked = t.requests.at(-2)!.messages;
    const last = asked.findLastIndex(({ role }) => role === 'user');
    expect(
      asked
        .slice(last + 1)
        .map(({ role, tool_calls }) => [role, tool_calls?.length]),
    ).toEqual([
      ['assistant', 2],
      ['tool', undefined],
      ['tool', undefined],
    ]);
    expect(JSON.stringify(asked.slice(last))).toContain('Supplier B text');
    expect(
      t.workspace.pages
        .list(t.dot.spaceId)
        .filter(({ title }) => title === 'Report'),
    ).toHaveLength(4);
    expect(t.status().saving!.modelCalls).toEqual({ before: 4, now: 2 });
    // The chat shows the calls like any others.
    const stored = t.platform.runner.getThreadMessages('chat');
    expect(
      stored.filter(
        (message) => message.role === 'assistant' && message.toolCalls?.length,
      ).length,
    ).toBeGreaterThanOrEqual(4);
    expect(
      t.store.detail(t.task.id)!.events.map((event) => event.text),
    ).toContain(
      'Learned by heart: the first 2 steps of this job no longer need the model.',
    );
  });

  it('tells calls apart when the provider counts from zero in every reply', async () => {
    const pages: { id: string }[] = [];
    const t = install((done) =>
      done < 2
        ? calls(
            [['read_space_page', { id: pages[done]!.id }]],
            (index) => `call_${index}`,
          )
        : says('Both read.'),
    );
    pages.push(t.page('Supplier A'), t.page('Supplier B'));
    for (let runs = 0; runs < 3; runs++) await t.run();
    expect(t.status().steps.map(({ input }) => input)).toEqual([
      'Supplier A',
      'Supplier B',
    ]);
  });

  it('never learns a step that changes something, or one after it', async () => {
    let page = { id: '' };
    const t = install((done) =>
      done === 0
        ? calls([['create_space_page', { title: 'Log', content: 'Started' }]])
        : done === 1
          ? calls([['read_space_page', { id: page.id }]])
          : says('Done.'),
    );
    page = t.page('Supplier A');
    for (let run = 0; run < 4; run++) expect(await t.run()).toBe(3);
    expect(t.status().steps).toEqual([]);
  });

  it('hands over to the model when a step fails, and learns the new way', async () => {
    let page = { id: '' };
    const t = install((done, request) => {
      const failed = JSON.stringify(request.messages.at(-1)).includes('error');
      return done === 0 || (done === 1 && failed)
        ? calls([['read_space_page', { id: page.id }]])
        : says('Done.');
    });
    const old = t.page('Supplier A');
    page = old;
    for (let run = 0; run < 3; run++) await t.run();
    expect(await t.run()).toBe(1);

    t.workspace.pages.delete(t.dot.spaceId, old.id);
    page = t.page('Supplier A, new');
    // The known page is gone. The model sees that and reads the new one: the run still works.
    expect(await t.run()).toBe(2);
    // From here the model does whole runs, until three of them agree again.
    for (let run = 0; run < 3; run++) expect(await t.run()).toBe(2);
    expect(t.status().steps[0]!.input).toBe('Supplier A, new');
    expect(await t.run()).toBe(1);
  });

  it('starts over when the Dot’s instructions change', async () => {
    let page = { id: '' };
    const t = install((done) =>
      done ? says('Done.') : calls([['read_space_page', { id: page.id }]]),
    );
    page = t.page('Supplier A');
    for (let run = 0; run < 3; run++) await t.run();
    expect(await t.run()).toBe(1);
    t.workspace.updateDot(t.dot.id, {
      ...t.dot,
      instructions: 'Something else.',
    });
    expect(await t.run()).toBe(2);
    expect(t.status()).toMatchObject({ steps: [], watched: 1 });
  });

  it('leaves chats, goals and single tasks alone', async () => {
    let page = { id: '' };
    const t = install((done) =>
      done ? says('Done.') : calls([['read_space_page', { id: page.id }]]),
    );
    page = t.page('Supplier A');
    const once = t.store.createTask('Read it.', { kind: 'once' });
    t.workspace.bindTask(once.id, 'chat');
    for (const metadata of [
      undefined,
      { source: 'task' as const, ref: once.id },
    ])
      for (let run = 0; run < 4; run++) {
        const before = t.requests.length;
        await t.platform.turn(
          'chat',
          'Read it.',
          new AbortController().signal,
          metadata,
        );
        expect(t.requests.length - before).toBe(2);
      }
    expect(t.platform.byHeart.status(once.id)).toBeNull();
  });

  it('goes with its conversation', async () => {
    let page = { id: '' };
    const t = install((done) =>
      done ? says('Done.') : calls([['read_space_page', { id: page.id }]]),
    );
    page = t.page('Supplier A');
    for (let run = 0; run < 3; run++) await t.run();
    expect(t.platform.byHeart.known().size).toBe(1);
    t.workspace.deleteThread('chat');
    expect(t.platform.byHeart.known().size).toBe(0);
  });

  it('shows the owner the steps, forgets them and can be switched off', async () => {
    let page = { id: '' };
    const t = install((done) =>
      done ? says('Done.') : calls([['read_space_page', { id: page.id }]]),
    );
    page = t.page('Supplier A');
    for (let run = 0; run < 3; run++) await t.run();
    const research = { mode: 'sample' as const, baseUrl: '' };
    const app = createApp({
      store: t.store,
      runner: new Runner(t.store, research),
      config: research,
      platform: t.platform,
    });
    const request = async (body?: unknown, id = t.task.id) => {
      const response = await app.request(`/api/tasks/${id}/by-heart`, {
        ...(body
          ? {
              method: 'PUT',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body),
            }
          : {}),
      });
      return {
        status: response.status,
        body: (await response.json()) as ByHeartStatus,
      };
    };
    const state = async () =>
      (
        (await (await app.request('/api/state')).json()) as {
          tasks: { byHeart: boolean }[];
        }
      ).tasks[0]!.byHeart;
    expect((await request()).body.steps).toHaveLength(1);
    expect(await state()).toBe(true);
    expect((await request({ on: true })).body).toMatchObject({
      on: true,
      steps: [],
      watched: 0,
    });
    expect(await state()).toBe(false);
    expect((await request({ on: false })).body.on).toBe(false);
    for (let run = 0; run < 4; run++) expect(await t.run()).toBe(2);
    expect(t.status()).toMatchObject({ on: false, watched: 0 });
    expect((await request({ on: 'yes' })).status).toBe(400);
    expect((await request(undefined, 'none')).status).toBe(404);
  });
});

describe('when known steps are done', () => {
  /** The service alone, with a run whose outcome the test decides. */
  function rig() {
    const workspace = new WorkspaceStore(':memory:', 'owner');
    cleanups.push(() => workspace.close());
    let now = day('2026-12-01');
    const event = vi.fn();
    const service = new ByHeart({
      store: workspace.byHeart,
      repeats: () => true,
      event,
      now: () => now,
    });
    const job = {
      taskId: 'task',
      job: 'job',
      reads: (tool: string) => onlyReads(tool),
      maxSteps: 8,
    };
    /** Runs the turn against a model that searches once, then answers. */
    const run = async (worked = true, query = 'prices') => {
      now += 3_600_000;
      const turn = service.forTurn(job);
      if (!turn) return undefined;
      let asked = 0;
      const adapter = turn.adapter({
        async *chatStream() {
          asked++;
          if (asked === 1 && !searched)
            yield {
              type: 'TOOL_CALL_START',
              toolCallId: 'own',
              toolCallName: 'search_web',
            };
        },
      } as never) as { chatStream(options: unknown): AsyncIterable<unknown> };
      let searched = false;
      for (let step = 0; step < 2; step++)
        for await (const chunk of adapter.chatStream({
          model: 'model',
          tools: [{ name: 'search_web' }],
        })) {
          const { type, toolCallId } = chunk as Record<string, string>;
          if (type !== 'TOOL_CALL_START') continue;
          searched = true;
          await turn.middleware.onAfterToolCall!(
            {} as never,
            {
              toolCallId,
              toolCall: { function: { arguments: JSON.stringify({ query }) } },
              ok: true,
              result: [],
            } as never,
          );
        }
      turn.end(worked);
      return asked;
    };
    return { service, event, run, workspace };
  }

  it('lets the model do a whole run now and then', async () => {
    const r = rig();
    for (let run = 0; run < 3; run++) expect(await r.run()).toBe(2);
    for (let run = 0; run < FRESH_AFTER; run++) expect(await r.run()).toBe(1);
    expect(await r.run()).toBe(2);
    expect(await r.run()).toBe(1);
  });

  it('switches itself off after errors in a row, and says so', async () => {
    const r = rig();
    for (let run = 0; run < 3; run++) await r.run();
    // After an error the model does the next run on its own.
    for (let strike = 0; strike < STRIKES; strike++) {
      expect(await r.run(false)).toBe(1);
      if (strike < STRIKES - 1) expect(await r.run()).toBe(2);
    }
    expect(r.service.status('task')!.on).toBe(false);
    expect(r.event.mock.calls.at(-1)![1]).toContain('switched off');
    expect(await r.run()).toBeUndefined();
  });

  it('does not store a call that holds a secret', async () => {
    const r = rig();
    const key = `sk-${'a1B2c3D4'.repeat(5)}`;
    for (let run = 0; run < 4; run++)
      expect(await r.run(true, `find ${key}`)).toBe(2);
    expect(JSON.stringify(r.workspace.byHeart.get('task'))).not.toContain(key);
  });
});

describe('the card of a task', () => {
  const status: ByHeartStatus = {
    on: true,
    steps: [{ tool: 'read_space_page', input: 'suppliers' }],
    watched: 3,
    needed: 3,
    saving: {
      modelCalls: { before: 7, now: 2 },
      ms: { before: 130_000, now: 25_400 },
    },
  };
  async function show(answer: ByHeartStatus) {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const sent: unknown[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init?: RequestInit) => {
        if (init?.body) sent.push(JSON.parse(String(init.body)));
        return Response.json(answer);
      }),
    );
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(<ByHeartCard taskId="task" runCount={1} />);
    });
    cleanups.push(() => act(async () => view.unmount()));
    const press = (name: string) =>
      act(async () =>
        view.root
          .findAllByType('button')
          .find((button) => button.children.includes(name))!
          .props.onClick(),
      );
    return { text: () => JSON.stringify(view.toJSON()), press, sent };
  }

  it('shows what is known and what it saves', async () => {
    const card = await show(status);
    for (const part of [
      'Knows this by heart',
      'Reading a page',
      'suppliers',
      '7',
      '2 min 10 s',
      '25.4 s',
    ])
      expect(card.text()).toContain(part);
    await card.press('Forget and learn again');
    await card.press('Switch off');
    expect(card.sent).toEqual([{ on: true }, { on: false }]);
  });

  it('says how far the learning is', async () => {
    const learning = { ...status, steps: [], saving: null, watched: 1 };
    expect((await show(learning)).text()).toContain('1 of 3 runs watched');
    expect((await show({ ...learning, watched: 3 })).text()).toContain(
      'did not begin with the same reading steps',
    );
    expect((await show({ ...learning, on: false })).text()).toContain(
      'Off for this task',
    );
  });
});
