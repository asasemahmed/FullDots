// "Save as a skill" in the menu of a conversation: its Dot writes down how the job was done, the owner reads that
// in the form, and only what the owner saves is stored.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { RowMenuItem } from '../src/client/sidebar/RowMenu';

// The real menu is portalled to <body>; tests run without a DOM, so its items are captured here.
const menu = vi.hoisted(() => ({ items: [] as RowMenuItem[] }));
vi.mock('../src/client/sidebar/RowMenu', () => ({
  RowMenu: ({ items }: { items: RowMenuItem[] }) => {
    menu.items = items;
    return null;
  },
}));
import { SkillsSettings } from '../src/client/skills/SkillsSettings';
import { ThreadList } from '../src/client/ThreadList';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import type { WriteRequest } from '../src/server/practice-writer.js';
import { Runner } from '../src/server/runner.js';
import {
  chatForSkill,
  SkillFromChat,
  skillIn,
} from '../src/server/skills/from-chat.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { importedId } from '../src/shared/chat-import.js';
import { SKILLS_MAX, type SkillDraft } from '../src/shared/skills.js';
import type { ConversationSummary, Dot } from '../src/shared/types.js';
import { completion } from './fixtures/model-stream.js';
import { used } from './fixtures/usage.js';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const ANSWER = `---
name: Offers
description: When a client asks for a price.
---
1. Begin with the price.
2. Write at most one page.`;
const skill = {
  name: 'Offers',
  description: 'When a client asks for a price.',
  text: '1. Begin with the price.\n2. Write at most one page.',
};
const user = (id: string, content: string) => ({ id, role: 'user', content });
const reply = (id: string, content: string, ...calls: [string, object][]) => ({
  id,
  role: 'assistant',
  content,
  ...(calls.length
    ? {
        toolCalls: calls.map(([name, args], index) => ({
          id: `${id}-${index}`,
          type: 'function',
          function: { name, arguments: JSON.stringify(args) },
        })),
      }
    : {}),
});
const talk = [
  user('1', 'Write an offer for Daniel.'),
  reply('2', 'Dear Daniel, …'),
  user('3', 'Shorter, and begin with the price.'),
  reply('4', 'The price is 900.'),
];

function rig() {
  const workspace = new WorkspaceStore(':memory:', 'owner');
  cleanups.push(() => workspace.close());
  const dot = workspace.dots()[0]!;
  workspace.bindThread('chat', dot.id, 'Offer for Daniel');
  const state = {
    messages: talk as unknown[],
    paused: false,
    answer: ANSWER,
    context: undefined as number | undefined,
  };
  const write = vi.fn(async (_request: WriteRequest) => state.answer);
  const service = new SkillFromChat({
    workspace,
    write,
    messages: () => state.messages,
    authors: () => ({}),
    contextTokens: () => state.context,
    allPaused: () => state.paused,
    timeoutMs: 5000,
  });
  const why = () =>
    service.draft('chat').then(
      () => 'no error',
      (error: Error) => error.message,
    );
  return { workspace, dot, state, write, service, why };
}

describe('a skill from a conversation', () => {
  it('is what the Dot wrote down, turned on for this Dot, and not stored', async () => {
    const { workspace, dot, write, service } = rig();
    expect(await service.draft('chat')).toEqual({
      skill: { ...skill, fromOthers: false, dotIds: [dot.id] },
      outside: [],
      shortened: false,
    });
    expect(workspace.skills.list()).toEqual([]);
    const { prompt, tools } = write.mock.calls[0]![0];
    expect(prompt).toContain('Owner: Shorter, and begin with the price.');
    expect(prompt).toContain(`${dot.name}: The price is 900.`);
    // It can only write.
    expect(tools).toBeUndefined();
  });

  it('is written without what the tools returned and what FullDots wrote', () => {
    const { text } = chatForSkill(
      [
        ...talk.slice(0, 1),
        reply('2', '', ['search_web', { query: 'secret plan' }]),
        { id: 't', role: 'tool', toolCallId: '2-0', content: 'A web page.' },
        { ...user('3', 'Go on.'), metadata: { source: 'approval' } },
        reply('4', 'Done.'),
      ],
      (id) => (id === '4' ? 'Critic' : 'Scout'),
      1000,
    );
    expect(text).toBe(
      'Owner: Write an offer for Daniel.\n\n(Scout used search_web)\n\nCritic: Done.',
    );
  });

  it('keeps the beginning and the end of a long conversation', async () => {
    const { state, write, service } = rig();
    state.messages = [
      ...talk.slice(0, 2),
      ...Array.from({ length: 40 }, (_, n) =>
        reply(`m${n}`, `Middle ${n}. ${'x'.repeat(6000)}`),
      ),
      ...talk.slice(2),
    ];
    expect((await service.draft('chat')).shortened).toBe(true);
    const { prompt } = write.mock.calls[0]![0];
    expect(prompt).toContain('Write an offer for Daniel.');
    expect(prompt).not.toContain('Middle 0.');
    expect(prompt).toContain('left out here');
    expect(prompt).toContain('Middle 39.');
    expect(prompt).toContain('The price is 900.');
    expect(prompt.length).toBeLessThan(100_000);

    // A small model on the owner's own computer.
    state.context = 4000;
    await service.draft('chat');
    const small = write.mock.calls[1]![0].prompt;
    expect(small.length).toBeLessThan(9000);
    expect(small).toContain('Write an offer for Daniel.');
    expect(small).toContain('The price is 900.');
  });

  it.each([
    ['in a code block', `\`\`\`markdown\n${ANSWER}\n\`\`\``],
    ['after other words', `Here is the skill:\n\n${ANSWER}`],
    ['from Windows', ANSWER.replaceAll('\n', '\r\n')],
  ])('is found %s', (_name, answer) => {
    expect(skillIn(answer)).toEqual(skill);
  });

  it('keeps a code block that belongs to it', () => {
    const steps = 'Run this:\n```sh\nnpm test\n```';
    const answer = ANSWER.replace(/---\n1[\s\S]*$/, `---\n${steps}`);
    expect(skillIn(answer)?.text).toBe(steps);
  });

  it('is not made up when there is none', async () => {
    const { state, why } = rig();
    state.answer = 'NONE.';
    expect(await why()).toContain('found no job');
    for (const answer of ['Sure, I can help!', '---\nname: Offers\n---\n']) {
      state.answer = answer;
      expect(await why()).toContain('not a skill');
    }
  });

  it('costs no model call when it cannot work', async () => {
    const { workspace, dot, state, write, service, why } = rig();
    await expect(service.draft('nobody')).rejects.toMatchObject({
      status: 404,
    });
    state.messages = talk.slice(0, 1);
    expect(await why()).toContain('no finished work');
    state.messages = talk;
    state.paused = true;
    expect(await why()).toContain('paused');
    state.paused = false;
    workspace.usage.setBudget(dot.id, 1);
    workspace.usage.record(dot.id, used(5, 5));
    expect(await why()).toContain('token budget');
    workspace.usage.setBudget(dot.id, null);
    for (let n = 0; n < SKILLS_MAX; n++)
      workspace.skills.save({
        ...skill,
        name: `Skill ${n}`,
        fromOthers: false,
        dotIds: [],
      });
    expect(await why()).toContain(`already ${SKILLS_MAX} skills`);
    workspace.setAgentEndpoint(dot.id, 'https://agent.test', null);
    expect(await why()).toContain('your own agent');
    expect(write).not.toHaveBeenCalled();
  });
});

describe('text from outside in the conversation', () => {
  it('marks the skill as written by others and names the source', async () => {
    const { workspace, service } = rig();
    workspace.outsideText.wasRead('chat', [
      { kind: 'connector', name: 'mail' },
    ]);
    expect(await service.draft('chat')).toMatchObject({
      skill: { fromOthers: true },
      outside: [{ kind: 'connector', name: 'mail' }],
    });
  });

  it('counts when a Dot had read it before it wrote the role', async () => {
    const { workspace, dot, service } = rig();
    vi.spyOn(workspace, 'dot').mockReturnValue({
      ...dot,
      wroteAfter: [{ kind: 'website', name: 'studio.de' }],
    });
    expect((await service.draft('chat')).skill.fromOthers).toBe(true);
  });

  it.each([
    [
      'a web page',
      reply('5', 'Read it.', [
        'read_public_page',
        { url: 'https://www.studio.de/a' },
      ]),
      { kind: 'website', name: 'studio.de' },
    ],
    [
      'a page in the browser',
      reply('5', 'Read it.', [
        'computer_navigate',
        { url: 'https://studio.de' },
      ]),
      { kind: 'website', name: 'studio.de' },
    ],
    [
      'a connector',
      reply('5', 'Read it.', ['mcp__mail__list_messages', {}]),
      { kind: 'connector', name: 'mail' },
    ],
    [
      'an imported chat',
      reply(importedId('chatgpt', '5'), 'An answer.'),
      { kind: 'website', name: 'ChatGPT' },
    ],
  ])(
    'is also seen in an older conversation without marks: %s',
    async (_name, message, source) => {
      const { state, service } = rig();
      state.messages = [...talk, message];
      expect(await service.draft('chat')).toMatchObject({
        skill: { fromOthers: true },
        outside: [source],
      });
    },
  );
});

describe('the API', () => {
  it('gives the owner a draft and stores nothing', async () => {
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
    workspace.bindThread('chat', dot.id, 'Offer');
    const sent: { tools?: unknown[] }[] = [];
    let content = 'The price is 900.';
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)));
      return completion({ role: 'assistant', content });
    });
    const config = { mode: 'live' as const, baseUrl: '' };
    const app = createApp({
      store,
      runner: new Runner(store, config),
      config,
      platform,
    });
    const ask = async (path: string, method = 'GET') => {
      const response = await app.request(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
      });
      return { status: response.status, body: await response.json() };
    };
    await platform.turn('chat', 'An offer, please.', AbortSignal.timeout(5000));
    sent.length = 0;
    content = ANSWER.replace(
      'Begin with',
      'Use sk-proj-abcdefghijklmnopqrstuvwxyz0123456789 and',
    );
    const { status, body } = await ask('/conversations/chat/skill', 'POST');
    expect(status).toBe(200);
    expect((body as SkillDraft).skill).toMatchObject({
      name: 'Offers',
      text: expect.stringContaining('[redacted]') as string,
      dotIds: [dot.id],
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.tools ?? []).toEqual([]);
    expect((await ask('/skills')).body).toEqual({ skills: [] });
    expect((await ask('/conversations/none/skill', 'POST')).status).toBe(404);
  });
});

const scout = { id: 'scout', name: 'Scout' } as Dot;

describe('the page', () => {
  const chat = { id: 'chat', title: 'Offer for Daniel' };
  const draft: SkillDraft = {
    skill: { ...skill, fromOthers: true, dotIds: ['scout'] },
    outside: [{ kind: 'connector', name: 'mail' }],
    shortened: true,
  };
  let answers: (() => Response | Promise<Response>)[];
  let sent: { method: string; path: string; body: unknown }[];
  let signals: (AbortSignal | null | undefined)[];
  let view: ReactTestRenderer;

  beforeEach(() => {
    answers = [];
    sent = [];
    signals = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (method === 'GET') return Response.json({ skills: [] });
      const body = JSON.parse(String(init!.body ?? 'null')) as unknown;
      sent.push({ method, path: url, body });
      if (!url.endsWith('/skill')) return Response.json({});
      signals.push(init!.signal);
      return answers.shift()!();
    });
  });
  const show = (from?: typeof chat) =>
    act(async () => {
      const node = (
        <SkillsSettings dots={[scout]} {...(from ? { chat: from } : {})} />
      );
      if (view) view.update(node);
      else view = create(node);
    });
  afterEach(() => {
    act(() => view.unmount());
    view = undefined as never;
  });
  const text = () => JSON.stringify(view.toJSON());
  const click = (label: string) =>
    act(async () =>
      view.root
        .find((node) => node.type === 'button' && node.children.includes(label))
        .props.onClick(),
    );
  const name = () => view.root.findAllByType('input')[0]!.props.value;

  it('fills the form, says where it comes from, and stores it on Save', async () => {
    answers.push(() => Response.json(draft));
    await show(chat);
    expect(sent).toEqual([
      { method: 'POST', path: '/api/conversations/chat/skill', body: null },
    ]);
    expect(name()).toBe('Offers');
    expect(text()).toContain('Offer for Daniel');
    expect(text()).toContain('parts of it were left out');
    expect(text()).toContain('mail');
    await click('Save skill');
    expect(sent[1]).toEqual({
      method: 'POST',
      path: '/api/skills',
      body: draft.skill,
    });
  });

  it('can be stopped', async () => {
    answers.push(() => new Promise(() => {}));
    await show(chat);
    expect(text()).toContain('Writing a skill from');
    await click('Cancel');
    expect(signals[0]!.aborted).toBe(true);
    expect(text()).toContain('New skill');
  });

  it('does not replace what the owner opened meanwhile', async () => {
    let late = (_answer: Response) => {};
    answers.push(() => new Promise((resolve) => (late = resolve)));
    await show(chat);
    await act(async () =>
      view.root
        .findAll(({ type, children }) =>
          Boolean(type === 'button' && children.includes('Open')),
        )[0]!
        .props.onClick(),
    );
    const opened = name();
    expect(opened).not.toBe('Offers');
    expect(signals[0]!.aborted).toBe(true);
    await act(async () => late(Response.json(draft)));
    expect(name()).toBe(opened);
  });

  it('can be tried again', async () => {
    answers.push(
      () => Response.json({ error: 'Scout is paused.' }, { status: 409 }),
      () => Response.json(draft),
    );
    await show(chat);
    expect(text()).toContain('Scout is paused.');
    await click('Try again');
    expect(text()).not.toContain('Scout is paused.');
    expect(name()).toBe('Offers');
  });

  it('reads a chat once for each time it is asked, and never drops an open form', async () => {
    const confirm = vi.fn(() => false);
    vi.stubGlobal('window', { confirm });
    answers.push(
      () => Response.json(draft),
      () => Response.json({ ...draft, skill: { ...draft.skill, name: 'B' } }),
    );
    await show(chat);
    // The page is shown again.
    await show(chat);
    expect(sent).toHaveLength(1);
    await show({ ...chat });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(sent).toHaveLength(1);
    expect(name()).toBe('Offers');
    confirm.mockReturnValue(true);
    await show({ ...chat });
    expect(sent).toHaveLength(2);
    expect(name()).toBe('B');
  });
});

describe('the menu of a conversation', () => {
  const chat: ConversationSummary = {
    id: 'chat',
    dotId: 'scout',
    ownerId: 'owner',
    title: 'Offer for Daniel',
    createdAt: 1,
    updatedAt: 1,
    empty: false,
  };
  const open = (dot: Dot, patch: Partial<ConversationSummary> = {}) => {
    const onSkill = vi.fn();
    let view!: ReactTestRenderer;
    act(() => {
      view = create(
        <ThreadList
          dotId="scout"
          chats={[{ ...chat, ...patch }]}
          dots={[dot]}
          selectedId="chat"
          onSelect={() => {}}
          onRename={async () => true}
          onDelete={async () => true}
          onExport={async () => true}
          onSkill={onSkill}
        />,
      );
    });
    cleanups.push(() => act(() => view.unmount()));
    return {
      onSkill,
      item: menu.items.find(({ label }) => label === 'Save as a skill'),
    };
  };

  it('has "Save as a skill"', () => {
    const { onSkill, item } = open(scout);
    item!.onSelect();
    expect(onSkill).toHaveBeenCalledWith(chat);
  });

  it('leaves it out where it cannot work', () => {
    expect(open(scout, { empty: true }).item).toBeUndefined();
    expect(
      open({ ...scout, agentEndpoint: 'https://a.test' }).item,
    ).toBeUndefined();
  });
});
