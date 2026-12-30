// What a Dot had to guess: the list under finished work, its answers, and the inbox.
import { DatabaseSync } from 'node:sqlite';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { Message } from '@ag-ui/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { AssumptionStore } from '../src/server/assumption-store.js';
import { listAssumptionsTool } from '../src/server/assumption-tools.js';
import { Platform } from '../src/server/platform.js';
import { createBackgroundRunner } from '../src/server/task-executor.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { changeMessage, type Assumption } from '../src/shared/assumptions.js';
import type { InboxResponse } from '../src/shared/inbox.js';
import { AssumptionList } from '../src/client/assumptions/AssumptionList';
import { buildTranscriptItems } from '../src/client/chat-turns';
import { queued, takeQueued } from '../src/client/queue/queued-messages';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const guesses = [
  { guess: 'Two rounds of changes', reason: 'You did not say', about: 'other' },
  {
    guess: 'Prices in euro',
    reason: 'Your last quote was in euro',
    about: 'money',
  },
];
const call =
  (assumptions: unknown = guesses) =>
  () =>
    completion({
      role: 'assistant',
      content: null,
      tool_calls: [
        {
          id: 'guess-1',
          type: 'function',
          function: {
            name: 'list_assumptions',
            arguments: JSON.stringify({ assumptions }),
          },
        },
      ],
    });

function rig(replies: (() => Response)[] = []) {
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
  const requests: { tools: string[]; system: string }[] = [];
  const queue = [...replies];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as {
      messages: { role: string; content: unknown }[];
      tools?: { function: { name: string } }[];
    };
    requests.push({
      tools: body.tools?.map((tool) => tool.function.name) ?? [],
      system: JSON.stringify(
        body.messages.filter((message) => message.role === 'system'),
      ),
    });
    return (
      queue.shift()?.() ??
      completion({ role: 'assistant', content: 'The quote is ready.' })
    );
  });
  const research = { mode: 'sample' as const, baseUrl: '' };
  const app = createApp({
    store,
    runner: new Runner(store, research),
    config: research,
    platform,
  });
  const runner = createBackgroundRunner(platform, research);
  const dot = workspace.dots()[0]!;
  workspace.bindThread('quote', dot.id, 'Quote for Daniel');
  const json = async <T,>(path: string, method = 'GET', body?: unknown) => {
    const response = await app.request(path, {
      method,
      ...(body
        ? {
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          }
        : {}),
    });
    return { status: response.status, body: (await response.json()) as T };
  };
  const chat = () =>
    platform.turn('quote', 'Write a quote.', new AbortController().signal);
  const task = async () => {
    const made = store.createTask('Write a quote.');
    workspace.bindTask(made.id, 'quote');
    await runner.tick();
  };
  return { workspace, requests, dot, json, chat, task };
}

describe('listing guesses', () => {
  it('stores them with money, dates and people first', async () => {
    const r = rig([call()]);
    await r.chat();
    const { body } = await r.json<{ assumptions: Assumption[] }>(
      '/api/conversations/quote/assumptions',
    );
    expect(body.assumptions.map((item) => item.guess)).toEqual([
      'Prices in euro',
      'Two rounds of changes',
    ]);
    expect(body.assumptions[0]).toMatchObject({
      dotId: r.dot.id,
      reason: 'Your last quote was in euro',
      answer: null,
    });
    // The owner was there: nothing goes to the inbox.
    expect((await r.json<InboxResponse>('/api/inbox')).body.results).toEqual(
      [],
    );
  });

  it('shows the guesses of scheduled work in the inbox, once', async () => {
    const r = rig([call()]);
    // A guess from a chat turn does not join the next scheduled result.
    r.workspace.assumptions.add({
      threadId: 'quote',
      dotId: r.dot.id,
      background: false,
      assumptions: [{ guess: 'From a chat', reason: 'x', about: 'other' }],
    });
    await r.task();
    await r.task();
    const { results } = (await r.json<InboxResponse>('/api/inbox')).body;
    expect(results).toHaveLength(2);
    expect(results[0]).not.toHaveProperty('assumptions');
    expect(results[1]!.assumptions!.map((item) => item.guess)).toEqual([
      'Prices in euro',
      'Two rounds of changes',
    ]);
  });

  it('is offered unless the owner switched it off, and never to a teammate', async () => {
    const r = rig();
    await r.chat();
    expect(r.requests[0]!.tools).toContain('list_assumptions');
    expect(r.requests[0]!.system).toContain('list_assumptions');
    vi.spyOn(r.workspace.team, 'byChildThread').mockReturnValue({} as never);
    await r.chat();
    expect(r.requests[1]!.tools).not.toContain('list_assumptions');
    vi.mocked(r.workspace.team.byChildThread).mockRestore();
    const settings = {
      name: r.dot.name,
      instructions: r.dot.instructions,
      spaceId: r.dot.spaceId,
      spaceIds: r.dot.spaceIds,
      researchAllowed: true,
      memoryAllowed: true,
      model: null,
    };
    const saved = await r.json<{ showGuesses: boolean }>(
      `/api/dots/${r.dot.id}`,
      'PUT',
      { ...settings, showGuesses: false },
    );
    expect(saved).toMatchObject({ status: 200, body: { showGuesses: false } });
    await r.chat();
    expect(r.requests[2]!.tools).not.toContain('list_assumptions');
    expect(r.requests[2]!.system).not.toContain('list_assumptions');
  });

  it('takes at most five for one piece of work', async () => {
    const store = new AssumptionStore(new DatabaseSync(':memory:'));
    const tool = listAssumptionsTool({
      assumptions: store,
      dotId: 'dot',
      threadId: 't',
      source: 'chat',
      check: () => {},
    });
    const some = (count: number) => ({
      assumptions: Array.from({ length: count }, (_, n) => ({
        guess: `Guess ${n}`,
        reason: 'You did not say',
        about: 'other' as const,
      })),
    });
    expect(tool.parameters).toBeDefined();
    expect(await tool.execute!(some(4))).toMatchObject({
      status: 'shown',
    });
    expect(await tool.execute!(some(2))).toHaveProperty('error');
    expect(store.list('t')).toHaveLength(4);
  });

  it('goes with its conversation', async () => {
    const r = rig([call()]);
    await r.chat();
    r.workspace.deleteThread('quote');
    expect(r.workspace.assumptions.list('quote')).toEqual([]);
  });
});

describe('answering a guess', () => {
  const first = async (r: ReturnType<typeof rig>) => {
    await r.chat();
    return r.workspace.assumptions.list('quote')[0]!;
  };

  it('saves Right and Change, and returns the message to send', async () => {
    const r = rig([call()]);
    const { id } = await first(r);
    const right = await r.json<{ assumption: Assumption }>(
      `/api/assumptions/${id}`,
      'POST',
      { answer: 'right' },
    );
    expect(right.body.assumption.answer).toBe('right');
    const changed = await r.json<{ assumption: Assumption; message: string }>(
      `/api/assumptions/${id}`,
      'POST',
      { answer: 'changed', text: ' Dollars ' },
    );
    expect(changed.body.assumption).toMatchObject({
      answer: 'changed',
      changedTo: 'Dollars',
    });
    expect(changed.body.message).toBe(
      'You assumed: Prices in euro\nUse this instead: Dollars\n\nChange only what depends on it and leave the rest as it is.',
    );
    expect(
      (await r.json(`/api/assumptions/${id}`, 'POST', { answer: 'changed' }))
        .status,
    ).toBe(400);
    expect(
      (await r.json('/api/assumptions/none', 'POST', { answer: 'right' }))
        .status,
    ).toBe(404);
    expect((await r.json('/api/conversations/none/assumptions')).status).toBe(
      404,
    );
  });

  it('turns a guess into a line of the Dot’s note, once', async () => {
    const r = rig([call()]);
    const { id } = await first(r);
    for (let n = 0; n < 2; n++)
      expect(
        (await r.json(`/api/assumptions/${id}/remember`, 'POST', {})).status,
      ).toBe(200);
    expect(r.workspace.notes.get(r.dot.id).text).toBe(
      'Unless told otherwise: Prices in euro',
    );
  });
});

describe('the list', () => {
  const items = [
    { id: 'a', guess: 'Prices in euro', reason: 'Your last quote was in euro' },
  ];
  let view: ReactTestRenderer;
  const posts: { path: string; body: unknown }[] = [];
  const show = async (props: Partial<Parameters<typeof AssumptionList>[0]>) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    posts.length = 0;
    vi.stubGlobal('fetch', async (path: string, init?: { body?: string }) => {
      posts.push({ path, body: JSON.parse(init?.body ?? 'null') });
      return Response.json({});
    });
    await act(async () => {
      view = create(
        <AssumptionList
          items={items}
          threadId="t"
          dotName="Scout"
          {...props}
        />,
        { createNodeMock: () => ({ focus() {} }) },
      );
    });
    cleanups.push(() => act(async () => view.unmount()));
    cleanups.push(() => {
      takeQueued(
        't',
        queued('t').map((item) => item.id),
      );
    });
  };
  const button = (name: string) =>
    view.root
      .findAllByType('button')
      .find((item) => item.children.includes(name));
  const press = (name: string) =>
    act(async () => button(name)!.props.onClick());
  const text = () => JSON.stringify(view.toJSON());
  const correct = async (instead: string) => {
    await press('Change');
    await act(async () =>
      view.root
        .findByType('input')
        .props.onChange({ target: { value: instead } }),
    );
    await act(async () =>
      view.root.findByType('form').props.onSubmit({ preventDefault() {} }),
    );
  };

  it('is not there without a guess', async () => {
    await show({ items: [] });
    expect(view.toJSON()).toBeNull();
  });

  it('confirms with Right and offers to keep it', async () => {
    await show({});
    await press('Right');
    expect(posts.at(-1)!.body).toEqual({ answer: 'right' });
    expect(queued('t')).toEqual([]);
    await press('Always assume this');
    expect(posts.at(-1)!.path).toContain('/assumptions/a/remember');
    expect(text()).toContain('notes');
  });

  it('sends a correction to the chat with Change', async () => {
    const onChanged = vi.fn();
    await show({ mention: '@Scout ', onChanged });
    await correct('Dollars');
    expect(posts.at(-1)!.body).toEqual({ answer: 'changed', text: 'Dollars' });
    expect(queued('t').map((item) => item.text)).toEqual([
      `@Scout ${changeMessage('Prices in euro', 'Dollars')}`,
    ]);
    expect(onChanged).toHaveBeenCalledWith(true);
    expect(text()).toContain('Dollars');
  });

  it('only corrects in a copied chat', async () => {
    await show({ canConfirm: false });
    expect(button('Right')).toBeUndefined();
    await correct('Dollars');
    expect(posts).toEqual([]);
    expect(queued('t')).toHaveLength(1);
  });

  it('stands under the last reply of its turn', () => {
    const message = (id: string, content: string, tools: string[] = []) => ({
      id,
      role: 'assistant',
      content,
      toolCalls: tools.map((name) => ({
        id: `${id}-${name}`,
        type: 'function',
        function: { name, arguments: '{}' },
      })),
    });
    const items = [{ id: 'a', guess: 'Prices in euro', reason: 'As before' }];
    const kinds = buildTranscriptItems(
      [
        { id: 'u1', role: 'user', content: 'Write a quote.' },
        message('m1', '', ['list_assumptions']),
        message('m2', 'The quote is ready.', ['create_space_page']),
        { id: 'u2', role: 'user', content: 'Thanks.' },
        message('m3', 'You are welcome.'),
      ] as unknown as Message[],
      [],
      new Map([
        [
          'm1-list_assumptions',
          JSON.stringify({ status: 'shown', assumptions: items }),
        ],
        [
          'm2-create_space_page',
          JSON.stringify({ id: 'p', spaceId: 's', title: 'Quote' }),
        ],
      ]),
    )
      .map((item) => item.kind)
      .filter((kind) => kind !== 'steps');
    expect(kinds).toEqual([
      'bubble',
      'bubble',
      'page',
      'assumptions',
      'bubble',
      'bubble',
    ]);
  });
});
