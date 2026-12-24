// Staying good at things: a Dot asks for the owner's own try first, and then helps with it.
import type { Message } from '@ag-ui/core';
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  ASK_FOR_TRY,
  JUST_DO_IT,
  readTopics,
  TOPIC_MAX,
  TOPICS_MAX,
} from '../src/shared/first-try.js';
import type { TurnSource } from '../src/shared/types.js';
import { ChatTranscript } from '../src/client/ChatTranscript';
import { TryFirstField } from '../src/client/first-try/TryFirstField';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

type Reply = string | [tool: string, args: Record<string, unknown>];
const QUESTION = 'What would you charge, and why?';
const ASK: Reply = [ASK_FOR_TRY, { topic: 'pricing', question: QUESTION }];

function install(tryFirst: string[] | null = ['pricing', 'writing offers']) {
  const store = new Store(':memory:');
  if (tryFirst) store.updateSettings({ tryFirst });
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'fixture',
    model: 'custom-model',
    baseUrl: 'https://unused.invalid/v1',
    voiceName: 'marin',
  });
  const config = { mode: 'live' as const, baseUrl: 'https://unused.invalid' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const answers: Reply[] = [];
  const requests: { system: string; tools: string[] }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const { messages, tools = [] } = JSON.parse(String(init?.body)) as {
      messages: { role: string; content: string }[];
      tools?: { function: { name: string } }[];
    };
    requests.push({
      system: messages[0]!.content,
      tools: tools.map((tool) => tool.function.name),
    });
    const answer = answers.shift() ?? 'Done.';
    if (typeof answer === 'string')
      return completion({ role: 'assistant', content: answer });
    const [name, args] = answer;
    return completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call_${requests.length}`,
            type: 'function',
            function: { name, arguments: JSON.stringify(args) },
          },
        ],
      },
      'tool_calls',
    );
  });
  const dot = workspace.dots()[0]!;
  workspace.bindThread('chat', dot.id, 'Offers');
  const say = (text: string, source?: TurnSource) =>
    platform.turn('chat', text, new AbortController().signal, {
      ...(source ? { source, ref: 'x' } : {}),
    });
  return { store, workspace, app, answers, requests, dot, say };
}

describe('the topics', () => {
  it('are read from a line', () => {
    expect(readTopics(' pricing,  writing\n offers ; Pricing,, ')).toEqual([
      'pricing',
      'writing',
      'offers',
    ]);
    expect(readTopics('')).toEqual([]);
    expect(readTopics('x'.repeat(100))[0]).toHaveLength(TOPIC_MAX);
    const many = Array.from({ length: 20 }, (_, index) => `topic ${index}`);
    expect(readTopics(many.join())).toHaveLength(TOPICS_MAX);
  });

  it('are kept with the settings', async () => {
    const t = install([]);
    const save = (tryFirst: unknown) =>
      t.app.request('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tryFirst }),
      });
    expect((await save(['pricing'])).status).toBe(200);
    expect(t.store.settings().tryFirst).toEqual(['pricing']);
    for (const wrong of [
      'pricing',
      [''],
      ['x'.repeat(TOPIC_MAX + 1)],
      Array(TOPICS_MAX + 1).fill('x'),
    ])
      expect((await save(wrong)).status).toBe(400);
    expect((await save([])).status).toBe(200);
    expect(t.store.settings().tryFirst).toEqual([]);
  });
});

describe('a Dot', () => {
  it('asks once, and helps with the answer', async () => {
    const t = install();
    t.answers.push(ASK, '1,400 is fair. Name the deadline.');
    // The question is the whole reply, and the model is not asked again for it.
    expect(await t.say('Write a quote for the studio')).toBe(QUESTION);
    expect(t.requests).toHaveLength(1);
    expect(t.requests[0].tools).toContain(ASK_FOR_TRY);
    expect(t.requests[0].system).toContain('"pricing", "writing offers"');

    expect(await t.say('1,200, like last time')).toBe(
      '1,400 is fair. Name the deadline.',
    );
    expect(t.requests[1].tools).not.toContain(ASK_FOR_TRY);
    expect(t.requests[1].system).toContain(
      `stay good at "pricing", so you asked for their own try first: "${QUESTION}"`,
    );

    // The next request can be about it again.
    await t.say('Now one for the bakery');
    expect(t.requests[2].tools).toContain(ASK_FOR_TRY);
    expect(t.requests[2].system).not.toContain('so you asked for their own');
  });

  it('does not ask again when the owner skips it', async () => {
    const t = install();
    t.answers.push(ASK, 'Here is the quote.');
    await t.say('Write a quote');
    expect(await t.say(JUST_DO_IT)).toBe('Here is the quote.');
    expect(t.requests[1].tools).not.toContain(ASK_FOR_TRY);
  });

  it('never asks without topics, or in work that waits for nobody', async () => {
    const off = install([]);
    await off.say('Write a quote');
    const unset = install(null);
    await unset.say('Write a quote');
    const t = install();
    for (const source of ['task', 'trigger', 'approval'] as const)
      await t.say('Write a quote', source);
    const all = [...off.requests, ...unset.requests, ...t.requests];
    expect(all.length).toBeGreaterThanOrEqual(5);
    for (const { tools, system } of all) {
      expect(tools).not.toContain(ASK_FOR_TRY);
      expect(system).not.toContain('stay good at');
    }
  });

  it('asks in Slack and Telegram too, and not in a group', async () => {
    const t = install();
    await t.say('Write a quote', 'channel');
    expect(t.requests[0].tools).toContain(ASK_FOR_TRY);
    const other = t.workspace.createDot(
      t.dot.spaceId,
      'Scout',
      'Finds things.',
      true,
      true,
    );
    t.workspace.participants.add('chat', other.id);
    await t.say('Write a quote');
    expect(t.requests[1].tools).not.toContain(ASK_FOR_TRY);
  });
});

const textOf = (node: ReactTestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');
const render = async (element: Parameters<typeof create>[0]) => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  let view!: ReactTestRenderer;
  await act(async () => {
    view = create(element);
  });
  cleanups.push(() => act(async () => view.unmount()));
  return view;
};

describe('the card in the chat', () => {
  const asked = [
    { id: 'u1', role: 'user', content: 'Write a quote' },
    {
      id: 'a1',
      role: 'assistant',
      content: QUESTION,
      toolCalls: [
        {
          id: 'c1',
          type: 'function',
          function: { name: ASK_FOR_TRY, arguments: '{}' },
        },
      ],
    },
    {
      id: 't1',
      role: 'tool',
      toolCallId: 'c1',
      content: '{"status":"asked","topic":"pricing"}',
    },
  ] as Message[];
  const chat = async (messages: Message[], running = false) => {
    const onTry = vi.fn(() => true);
    const view = await render(
      <ChatTranscript
        messages={messages.filter(({ role }) => role !== 'tool')}
        allMessages={messages}
        calls={[]}
        running={running}
        onTry={onTry}
      />,
    );
    const cards = () => view.root.findAllByProps({ className: 'first-try' });
    return { view, onTry, cards };
  };

  it('stands under the question and sends the try', async () => {
    const { view, onTry, cards } = await chat(asked);
    const all = textOf(view.root);
    expect(all.indexOf(QUESTION)).toBeLessThan(all.indexOf('Your own try'));
    expect(textOf(cards()[0])).toContain('to stay good at pricing');
    const [send] = cards()[0].findAllByType('button');
    expect(send.props.disabled).toBe(true);
    await act(async () =>
      cards()[0]
        .findByType('textarea')
        .props.onChange({ target: { value: ' 1,200 ' } }),
    );
    await act(async () =>
      cards()[0].props.onSubmit({ preventDefault: () => undefined }),
    );
    expect(onTry).toHaveBeenCalledExactlyOnceWith('1,200');
    // One answer is enough.
    for (const button of cards()[0].findAllByType('button'))
      expect(button.props.disabled).toBe(true);
  });

  it('can be skipped with a click', async () => {
    const { onTry, cards } = await chat(asked);
    const [, skip] = cards()[0].findAllByType('button');
    await act(async () => skip.props.onClick());
    expect(onTry).toHaveBeenCalledExactlyOnceWith(JUST_DO_IT);
  });

  it('is gone once the owner wrote something, and while the Dot works', async () => {
    const answered = [
      ...asked,
      { id: 'u2', role: 'user', content: '1,200' },
    ] as Message[];
    expect((await chat(answered)).cards()).toEqual([]);
    expect((await chat(asked, true)).cards()).toEqual([]);
  });
});

it('has a field in Settings', async () => {
  const onChange = vi.fn();
  const view = await render(<TryFirstField value="" onChange={onChange} />);
  const input = view.root.findByType('input');
  expect(view.root.findByType('label').props.htmlFor).toBe(input.props.id);
  act(() => input.props.onChange({ target: { value: 'pricing' } }));
  expect(onChange).toHaveBeenCalledWith('pricing');
});
