// Text the owner typed must not disappear: drafts wait for their chat to come back, and a message the
// server never got returns to the message box.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Message } from '@ag-ui/core';
import type { Conversation, Dot } from '../src/shared/types';

interface FakeAgent {
  agentId: string;
  threadId: string;
  messages: Message[];
}
const server = vi.hoisted(() => ({
  up: true,
  /** The server refuses the turn after it stored the message (for example a model error). */
  turnFails: false,
  threads: new Map<string, unknown[]>(),
  onError: new Set<(event: unknown) => void>(),
}));
vi.mock('../src/client/api', () => ({
  authHeaders: () => ({}),
  api: async (path: string) => {
    if (path.endsWith('/page-context')) return null;
    if (path.endsWith('/participants')) return { participants: [] };
    if (path.endsWith('/authors')) return { authors: {} };
    if (path.endsWith('/pins')) return { pins: [] };
    if (path === '/teams') return { teams: [], workingDotIds: [] };
    if (path.startsWith('/approvals')) return { approvals: [] };
    return { lanes: [], team: null };
  },
}));
vi.mock('@copilotkit/react-core/v2', async () => {
  const { useMemo } = await import('react');
  const stored = (agent: FakeAgent) =>
    (server.threads.get(agent.threadId) ?? []) as Message[];
  const copilotkit = {
    subscribe: ({ onError }: { onError: (event: unknown) => void }) => {
      server.onError.add(onError);
      return { unsubscribe: () => server.onError.delete(onError) };
    },
    // Like the real one: a failed connection reports an error and does not reject.
    connectAgent: async ({ agent }: { agent: FakeAgent }) => {
      if (server.up) agent.messages = [...stored(agent)];
      else
        for (const report of server.onError)
          report({
            code: 'agent_connect_failed',
            error: new Error('Failed to fetch'),
            context: { agentId: agent.agentId },
          });
      return { newMessages: [] };
    },
    runAgent: async ({ agent }: { agent: FakeAgent }) => {
      if (!server.up) throw new TypeError('Failed to fetch');
      server.threads.set(agent.threadId, [...agent.messages]);
      if (server.turnFails) throw new Error('401 API key expired.');
      const reply = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: 'Ok',
      };
      agent.messages = [...agent.messages, reply as Message];
      server.threads.set(agent.threadId, [...agent.messages]);
      return { newMessages: [reply] };
    },
    stopAgent() {},
  };
  return {
    CopilotChatToolCallsView: () => null,
    useRenderTool() {},
    useHumanInTheLoop() {},
    useCopilotKit: () => ({ copilotkit }),
    useAgent: ({
      agentId,
      threadId,
    }: {
      agentId: string;
      threadId: string;
    }) => ({
      isReady: true,
      agent: useMemo(
        () => ({
          agentId,
          threadId,
          messages: [] as Message[],
          subscribe: () => ({ unsubscribe() {} }),
          addMessage(message: Message) {
            this.messages = [...this.messages, message];
          },
          setMessages(messages: Message[]) {
            this.messages = messages;
          },
        }),
        [agentId, threadId],
      ),
    }),
  };
});
vi.mock('../src/client/CallView', () => ({ CallView: () => null }));
vi.mock('../src/client/useVoice', () => ({
  useVoice: () => ({ status: 'idle', error: '' }),
}));
vi.mock('../src/client/DotNotes', () => ({ DotNotesButton: () => null }));
vi.mock('../src/client/Mascot', async (original) => ({
  ...(await original<object>()),
  Mascot: () => null,
}));
vi.mock('../src/client/ChatTranscript', async (original) => ({
  ...(await original<object>()),
  ChatTranscript: ({ messages }: { messages: Message[] }) => (
    <ol>{messages.map((message) => String(message.content)).join(' | ')}</ol>
  ),
}));
import { Chat } from '../src/client/Chat';
import { forgetChat, setBranchDraft } from '../src/client/chat-drafts';
import { Composer } from '../src/client/composer/Composer';

const dot = {
  id: 'dot',
  name: 'Dot',
  spaceId: 'space',
  spaceIds: ['space'],
  instructions: '',
} as unknown as Dot;
const threads = ['first', 'second'];
let view: ReactTestRenderer;
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5));
  });
/** Opens a chat, or with undefined another view such as the Inbox. */
async function open(id: string | undefined, initialPrompt?: string) {
  const thread = { id, dotId: 'dot', title: 'Chat' } as Conversation;
  const node = id ? (
    <Chat
      key={id}
      thread={thread}
      dot={dot}
      initialPrompt={initialPrompt}
      onConsumed={() => {}}
      voiceReady={false}
      calls={[]}
      paused={false}
      onSaved={() => {}}
      onSchedule={() => {}}
    />
  ) : (
    <p>Inbox</p>
  );
  await act(async () => {
    if (view) view.update(node);
    else
      view = create(node, {
        createNodeMock: () => ({ scrollIntoView() {}, focus() {}, style: {} }),
      });
  });
  await settle();
}
const composer = () => view.root.findByType(Composer).props;
const type = (text: string) => act(async () => composer().onChange(text));
const send = async () => {
  await act(async () => composer().onSubmit(composer().value));
  await settle();
};
const transcript = () => view.root.findByType('ol').children.join('');
const reconnect = async () => {
  const button = view.root
    .findAllByType('button')
    .find((item) => item.children.includes('Reconnect'))!;
  await act(async () => button.props.onClick());
  await settle();
};

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', {
    addEventListener() {},
    removeEventListener() {},
    visibilityState: 'visible',
  });
  Object.assign(server, { up: true, turnFails: false });
  server.threads.clear();
  for (const id of threads) forgetChat(id);
  await open('first');
});
afterEach(async () => {
  await act(async () => view.unmount());
  view = undefined as never;
  vi.unstubAllGlobals();
});

describe('a draft', () => {
  it('is still there after opening another chat or the inbox', async () => {
    await type('Half a thought');
    await open('second');
    expect(composer().value).toBe('');
    await type('Something else');
    await open(undefined);
    await open('first');
    expect(composer().value).toBe('Half a thought');
    // Still kept when the owner only looks and leaves again.
    await open('second');
    expect(composer().value).toBe('Something else');
    await open('first');
    expect(composer().value).toBe('Half a thought');
  });

  it('is gone once it was sent, cleared or its chat was deleted', async () => {
    await type('Send me');
    await send();
    expect(transcript()).toBe('Send me | Ok');
    await open('second');
    await type('Clear me');
    await type('');
    await open('first');
    expect(composer().value).toBe('');
    await type('Delete me');
    await open('second');
    expect(composer().value).toBe('');
    forgetChat('first');
    await open('first');
    expect(composer().value).toBe('');
  });

  it('does not go away when the first message of a new chat is sent', async () => {
    await open('second');
    await type('Typed while it waited');
    await open(undefined);
    await open('second', 'The first message');
    expect(server.threads.get('second')).toMatchObject([
      { content: 'The first message' },
      { content: 'Ok' },
    ]);
    expect(composer().value).toBe('Typed while it waited');
  });

  it('starts with the text of an edited message, and keeps it like any other', async () => {
    setBranchDraft('second', 'Edited question');
    await open('second');
    expect(composer().value).toBe('Edited question');
    await open('first');
    await open('second');
    expect(composer().value).toBe('Edited question');
  });
});

describe('a message the server never got', () => {
  it('goes back into the message box after reconnecting', async () => {
    server.threads.set('first', [
      { id: 'q', role: 'user', content: 'Earlier' },
      { id: 'a', role: 'assistant', content: 'Reply' },
    ]);
    await open('second');
    await open('first');
    server.up = false;
    await type('Important words');
    await send();
    expect(transcript()).toBe('Earlier | Reply | Important words');
    // Still unreachable: everything stays on screen.
    await reconnect();
    expect(transcript()).toBe('Earlier | Reply | Important words');
    server.up = true;
    await reconnect();
    expect(transcript()).toBe('Earlier | Reply');
    expect(composer().value).toBe('Important words');
    await send();
    expect(transcript()).toBe('Earlier | Reply | Important words | Ok');
    expect(composer().value).toBe('');
  });

  it('is put before what was typed since, also after opening another chat', async () => {
    server.up = false;
    await type('First part');
    await send();
    await type('Second part');
    await open('second');
    server.up = true;
    await open('first');
    expect(composer().value).toBe('First part\n\nSecond part');
  });

  it('is not given back when the server has it', async () => {
    server.turnFails = true;
    await type('Stored question');
    await send();
    await reconnect();
    expect(transcript()).toBe('Stored question');
    expect(composer().value).toBe('');
  });
});
