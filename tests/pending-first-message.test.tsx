// The first message of a new chat belongs to that chat: whatever the owner opens before it can be
// sent (a paused Dot, a chat still connecting), it never goes to another chat or another Dot.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { Message } from '@ag-ui/core';
import type { ConversationSummary, Dot } from '../src/shared/types';

const kit = vi.hoisted(() => {
  const sent: { threadId: string; dotId: string; text: string }[] = [];
  const agents = new Map<string, unknown>();
  return { sent, agents, connect: async () => {}, run: async () => {} };
});

// One fake agent per chat. Running it records which chat and Dot the message went to.
vi.mock('@copilotkit/react-core/v2', () => {
  const makeAgent = (threadId: string, dotId: string) => ({
    agentId: `chat-${threadId}`,
    threadId,
    dotId,
    messages: [] as Message[],
    subscribe: () => ({ unsubscribe() {} }),
    addMessage(message: Message) {
      this.messages = [...this.messages, message];
    },
    setMessages(messages: Message[]) {
      this.messages = messages;
    },
  });
  type FakeAgent = ReturnType<typeof makeAgent>;
  const copilotkit = {
    subscribe: () => ({ unsubscribe() {} }),
    connectAgent: () => kit.connect(),
    stopAgent() {},
    async runAgent({ agent }: { agent: FakeAgent }) {
      kit.sent.push({
        threadId: agent.threadId,
        dotId: agent.dotId,
        text: String(agent.messages.at(-1)?.content),
      });
      await kit.run();
      return { newMessages: [{ id: 'a', role: 'assistant', content: 'ok' }] };
    },
  };
  return {
    CopilotKitProvider: ({ children }: { children: unknown }) => children,
    CopilotChatToolCallsView: () => null,
    useRenderTool() {},
    useHumanInTheLoop() {},
    useCopilotKit: () => ({ copilotkit }),
    useAgent: (options: { threadId: string; runtimeAgentId: string }) => {
      let agent = kit.agents.get(options.threadId);
      if (!agent) {
        agent = makeAgent(options.threadId, options.runtimeAgentId);
        kit.agents.set(options.threadId, agent);
      }
      return { agent, isReady: true };
    },
  };
});

// The drawn Dots animate on a canvas of browser APIs this test does not need.
vi.mock('../src/client/DotCharacter', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  DotCharacter: () => null,
}));

import { App } from '../src/client/App';
import { Composer } from '../src/client/composer/Composer';
import { Sidebar } from '../src/client/sidebar/Sidebar';
import { listableChats } from '../src/client/sidebar/chat-groups';
import { liveEvents } from '../src/client/useLiveEvents';

const makeDot = (id: string, name: string, paused = false): Dot => ({
  id,
  spaceId: 'space',
  spaceIds: ['space'],
  name,
  instructions: name,
  researchAllowed: true,
  memoryAllowed: true,
  createdAt: 0,
  paused,
});
const makeChat = (
  id: string,
  dotId: string,
  empty: boolean,
): ConversationSummary => ({
  id,
  dotId,
  ownerId: 'owner',
  title: id,
  createdAt: 1,
  updatedAt: empty ? null : 1,
  empty,
});

let dots: Dot[];
let chats: ConversationSummary[];
let app: ReactTestRenderer;

/** The few API answers the app needs; anything else fails soft, as it does on an older server. */
async function fakeFetch(url: string, init?: RequestInit) {
  const path = url.replace(/^\/api/, '');
  const method = init?.method ?? 'GET';
  const body = init?.body ? JSON.parse(String(init.body)) : {};
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status });
  if (path === '/state')
    return json({
      settings: { paused: false, memoryAllowed: true },
      tasks: [],
      memories: [],
      mode: 'live',
      configured: true,
    });
  if (path === '/workspace')
    return json({
      spaces: [{ id: 'space', name: 'Space', description: '', createdAt: 0 }],
      dots,
      conversations: chats,
      setup: { missing: [], voice: false },
      calls: [],
    });
  if (path === '/conversations' && method === 'POST') {
    const chat = makeChat(`new-${chats.length}`, body.dotId, true);
    chats = [...chats, chat];
    return json(chat);
  }
  const pause = /^\/dots\/(.+)\/pause$/.exec(path);
  if (pause) {
    dots = dots.map((dot) =>
      dot.id === pause[1] ? { ...dot, paused: body.paused } : dot,
    );
    return json({});
  }
  const chat = /^\/conversations\/([^/]+)$/.exec(path);
  if (chat && method === 'DELETE') {
    chats = chats.filter((item) => item.id !== chat[1]);
    return json({});
  }
  if (path.endsWith('/page-context') || path.endsWith('/capture'))
    return json(null);
  return json({ error: 'Not in this test.' }, 404);
}

beforeEach(async () => {
  kit.sent.length = 0;
  kit.agents.clear();
  kit.connect = async () => {};
  kit.run = async () => {};
  dots = [makeDot('scout', 'Scout', true), makeDot('quill', 'Quill')];
  chats = [makeChat('quill-chat', 'quill', false)];
  const target = { addEventListener() {}, removeEventListener() {} };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('window', { ...target, confirm: () => true });
  vi.stubGlobal('document', { ...target, title: '', body: {} });
  vi.stubGlobal('location', { hash: '', pathname: '/', search: '' });
  vi.stubGlobal('history', { replaceState() {} });
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal('fetch', fakeFetch);
  await act(async () => {
    app = create(<App />, {
      createNodeMock: () => ({ style: {}, focus() {}, scrollIntoView() {} }),
    });
  });
  await settle();
});
afterEach(async () => {
  await act(async () => app.unmount());
  liveEvents.close();
  vi.unstubAllGlobals();
});

/** Lets the fetches and effects started by the last step finish. */
const settle = () =>
  act(async () => {
    for (let i = 0; i < 5; i++)
      await new Promise((resolve) => setTimeout(resolve, 0));
  });
const sidebar = () => app.root.findByType(Sidebar).props;
const step = async (run: () => unknown) => {
  await act(async () => void run());
  await settle();
};
const dotNamed = (id: string) => dots.find((dot) => dot.id === id)!;
const open = (id: string) => step(() => sidebar().onSelectThread(id));
const togglePause = (id: string) =>
  step(() => sidebar().onTogglePause(dotNamed(id)));
/** New chat with a Dot, then its first message. Returns the id of the chat this made. */
const startChat = async (dotId: string, text: string) => {
  await step(() => sidebar().onNewChat(dotNamed(dotId)));
  await step(() => app.root.findByType(Composer).props.onSubmit(text));
  return chats.at(-1)!.id;
};
const waitingNotice = () =>
  app.root
    .findAll((node) => node.type === 'p' && node.props.className === 'notice', {
      deep: true,
    })
    .map((node) => node.children.join(''))
    .join('');

it('keeps a message for a paused Dot out of the next chat, and sends it once in its own', async () => {
  const chat = await startChat('scout', 'For Scout only');
  await open('quill-chat');
  expect(kit.sent).toEqual([]);

  // Resumed while another chat is open: the message still waits for its own chat.
  await togglePause('scout');
  expect(kit.sent).toEqual([]);
  await open(chat);
  expect(kit.sent).toEqual([
    { threadId: chat, dotId: 'scout', text: 'For Scout only' },
  ]);

  await open('quill-chat');
  await open(chat);
  expect(kit.sent).toHaveLength(1);
});

it('shows the waiting message and sends it when the Dot is resumed', async () => {
  const chat = await startChat('scout', 'Later');
  expect(kit.sent).toEqual([]);
  expect(waitingNotice()).toContain('Later');
  await togglePause('scout');
  expect(waitingNotice()).toBe('');
  expect(kit.sent).toEqual([{ threadId: chat, dotId: 'scout', text: 'Later' }]);
});

it('keeps a message out of the next chat while its own is still connecting', async () => {
  await togglePause('scout');
  kit.connect = () => new Promise(() => {});
  const chat = await startChat('scout', 'Slow start');
  kit.connect = async () => {};
  await open('quill-chat');
  expect(kit.sent).toEqual([]);
  await open(chat);
  expect(kit.sent).toEqual([
    { threadId: chat, dotId: 'scout', text: 'Slow start' },
  ]);
});

it('holds the waiting message while another turn runs in its chat', async () => {
  const chat = await startChat('scout', 'After you');
  const turn = (event: string) =>
    step(() =>
      liveEvents.receive({
        event,
        data: JSON.stringify({ threadId: chat, dotId: 'scout', runId: 'r1' }),
      }),
    );
  await turn('turn.started');
  await togglePause('scout');
  expect(kit.sent).toEqual([]);
  await turn('turn.finished');
  expect(kit.sent).toEqual([
    { threadId: chat, dotId: 'scout', text: 'After you' },
  ]);
});

it('does not send again when the owner leaves and returns during the first turn', async () => {
  await togglePause('scout');
  kit.run = () => new Promise(() => {});
  const chat = await startChat('scout', 'Only once');
  await open('quill-chat');
  await open(chat);
  expect(kit.sent).toEqual([
    { threadId: chat, dotId: 'scout', text: 'Only once' },
  ]);
});

it('keeps the messages of two waiting chats apart', async () => {
  const first = await startChat('scout', 'First');
  const second = await startChat('scout', 'Second');
  await togglePause('scout');
  await open(first);
  await open(second);
  expect(kit.sent).toEqual([
    { threadId: second, dotId: 'scout', text: 'Second' },
    { threadId: first, dotId: 'scout', text: 'First' },
  ]);
});

it('lists a chat with a waiting message until it is deleted', async () => {
  const chat = await startChat('scout', 'Do not lose me');
  await open('quill-chat');
  const listed = () =>
    listableChats<ConversationSummary>(
      sidebar().workspace.conversations,
      'quill-chat',
    ).map((item) => item.id);
  // The server still calls it empty, and empty chats are hidden and offered for deletion.
  expect(chats.find((item) => item.id === chat)?.empty).toBe(true);
  expect(listed()).toContain(chat);

  // Choosing the Dot opens it again.
  await step(() => sidebar().onChooseDot(dotNamed('scout')));
  expect(waitingNotice()).toContain('Do not lose me');

  await step(() => sidebar().onDeleteThreads([chat]));
  await togglePause('scout');
  await open('quill-chat');
  expect(listed()).not.toContain(chat);
  expect(kit.sent).toEqual([]);
});
