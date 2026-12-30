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
  /** Names of the files the server stored, and one it refuses. */
  files: [] as string[],
  refuse: '',
  seesImages: true,
  onError: new Set<(event: unknown) => void>(),
  events: new Set<Record<string, ((event: unknown) => void) | undefined>>(),
  /** The line breaks after the turn began; the server finishes it. */
  breaks: false,
  /** Turns that ran before, as connecting plays them again. */
  replay: [] as string[],
  /** While set, a turn runs until `finish` (or Stop) is called. */
  slow: false,
  finish: (_stopped?: boolean) => {},
  approvals: [] as { id: string; status: string; decidedAt: number | null }[],
  /** What a group chat asked of a named Dot. */
  asked: [] as unknown[],
  /** The other Dots of a group chat, and who wrote which reply. */
  guests: [] as string[],
  authors: {} as Record<string, string>,
  /** A turn that ran before the chat was opened: connecting ends with it. */
  before: undefined as Promise<void> | undefined,
  stops: 0,
  /** What the turns of a chat did. A test can let the page wait for it. */
  receipts: Promise.resolve([] as unknown[]),
}));
vi.mock('../src/client/api', () => ({
  authHeaders: () => ({}),
  api: async (path: string, _method?: string, body?: { name: string }) => {
    if (path.endsWith('/attachments')) {
      if (body!.name === server.refuse)
        throw new Error('No room for this file.');
      server.files.push(body!.name);
      const id = `00000000-0000-4000-8000-00000000000${server.files.length}`;
      return { id, name: body!.name, kind: 'text' };
    }
    if (path.endsWith('/turns')) return void server.asked.push(body);
    if (path.endsWith('/image-input'))
      return server.seesImages
        ? { images: true }
        : { images: false, reason: 'Image input is off.' };
    if (path.endsWith('/page-context')) return null;
    if (path.endsWith('/stop')) return void server.stops++;
    if (path.endsWith('/participants'))
      return {
        participants: server.guests.map((dotId) => ({ dotId })),
        running: server.before ? { dotId: 'dot' } : null,
      };
    if (path.endsWith('/authors')) return { authors: server.authors };
    if (path.endsWith('/pins')) return { pins: [] };
    if (path.endsWith('/times')) return { times: {} };
    if (path.endsWith('/receipts')) return { receipts: await server.receipts };
    if (path === '/teams') return { teams: [], workingDotIds: [] };
    if (path.startsWith('/approvals')) return { approvals: server.approvals };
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
      if (server.up) {
        agent.messages = [...stored(agent)];
        for (const name of server.replay)
          for (const to of server.events)
            to[name]?.({ event: { message: '401 Old error.' } });
        await server.before;
      } else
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
      if (server.breaks) {
        for (const to of server.events) to.onRunStartedEvent?.({});
        server.threads.set(agent.threadId, [
          ...agent.messages,
          { id: 'late', role: 'assistant', content: 'Finished anyway' },
        ]);
        return { newMessages: [] };
      }
      if (server.turnFails) throw new Error('401 API key expired.');
      if (
        server.slow &&
        (await new Promise<boolean | undefined>(
          (resolve) => (server.finish = resolve),
        ))
      )
        return { newMessages: [] };
      const reply = {
        id: crypto.randomUUID(),
        role: 'assistant',
        content: 'Ok',
      };
      agent.messages = [...agent.messages, reply as Message];
      server.threads.set(agent.threadId, [...agent.messages]);
      return { newMessages: [reply] };
    },
    stopAgent: () => server.finish(true),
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
          subscribe: (to: Record<string, (event: unknown) => void>) => {
            server.events.add(to);
            return { unsubscribe: () => void server.events.delete(to) };
          },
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
import { ChatTranscript } from '../src/client/ChatTranscript';
import {
  forgetChat,
  keepFiles,
  setBranchDraft,
} from '../src/client/chat-drafts';
import { Composer } from '../src/client/composer/Composer';
import { ShownContext } from '../src/client/pages/shown';
import {
  isHeld,
  nextQueued,
  queued,
  queueMessage,
  restoreQueues,
  saveQueues,
  sendNext,
  takeQueued,
} from '../src/client/queue/queued-messages';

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
/** How often the chat went to its newest message. */
let scrolls = 0;
/** Opens a chat, or with undefined another view such as the Inbox. Not `shown`: behind a page. */
async function open(
  id: string | undefined,
  initialPrompt?: string,
  shown = true,
) {
  const thread = { id, dotId: 'dot', title: 'Chat' } as Conversation;
  const content = id ? (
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
  const node = (
    <ShownContext.Provider value={shown}>{content}</ShownContext.Provider>
  );
  await act(async () => {
    if (view) view.update(node);
    else
      view = create(node, {
        createNodeMock: () => ({
          scrollIntoView: () => scrolls++,
          focus() {},
          style: {},
        }),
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
  Object.assign(server, {
    up: true,
    turnFails: false,
    files: [],
    refuse: '',
    seesImages: true,
    slow: false,
    breaks: false,
    replay: [],
    approvals: [],
    receipts: Promise.resolve([]),
  });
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

describe('an error', () => {
  const shownError = () =>
    view.root
      .findAll((node) => node.props.role === 'alert')
      .flatMap((node) => node.findAllByType('span'))
      .map((node) => node.children.join(''))
      .join('');

  it('of an earlier turn does not come back when the chat is opened', async () => {
    server.replay = ['onRunStartedEvent', 'onRunErrorEvent'];
    await open('second');
    expect(shownError()).toContain('401 Old error.');
    server.replay.push('onRunStartedEvent', 'onRunFinishedEvent');
    await open('first');
    expect(shownError()).toBe('');
  });

  it('is not shown when only the line broke: the reply comes by itself', async () => {
    server.breaks = true;
    await type('Do it');
    await send();
    expect(shownError()).toBe('');
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(transcript()).toBe('Do it | Finished anyway');
    expect(composer().value).toBe('');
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

describe('attached files', () => {
  const names = () =>
    composer().attachments!.files.map((item: { name: string }) => item.name);
  const attach = async (...files: File[]) => {
    await act(async () => composer().attachments!.add(files));
    await settle();
  };
  const text = (name: string, content = 'x') => new File([content], name);
  const png = (name: string) =>
    new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1])], name);
  const marker = (name: string, number: number) =>
    `[${name}](attachment:00000000-0000-4000-8000-00000000000${number})`;

  it('go with the message, and wait with the draft until then', async () => {
    await attach(text('a.csv'), text('b.txt'));
    await type('Compare these');
    await open('second');
    expect(names()).toEqual([]);
    await open('first');
    expect(names()).toEqual(['a.csv', 'b.txt']);
    // Nothing is stored before the message is sent.
    expect(server.files).toEqual([]);
    await send();
    expect(transcript()).toBe(
      `Compare these\n\n${marker('a.csv', 1)}\n${marker('b.txt', 2)} | Ok`,
    );
    expect(composer().value).toBe('');
    expect(names()).toEqual([]);
  });

  it('stay in the box with the text when one is refused, and are not stored twice', async () => {
    server.refuse = 'b.txt';
    await attach(text('a.csv'), text('b.txt'));
    await type('Compare these');
    await send();
    expect(transcript()).toBe('');
    expect(composer().value).toBe('Compare these');
    expect(composer().attachments!.error).toBe('No room for this file.');
    expect(names()).toEqual(['a.csv', 'b.txt']);
    await act(async () =>
      composer().attachments!.remove(composer().attachments!.files[1]!.key),
    );
    await send();
    expect(server.files).toEqual(['a.csv']);
    expect(transcript()).toBe(`Compare these\n\n${marker('a.csv', 1)} | Ok`);
  });

  it('come back with a message the server never got', async () => {
    await attach(text('a.csv'));
    await type('Important');
    server.up = false;
    await send();
    server.up = true;
    await reconnect();
    expect(composer().value).toBe('Important');
    expect(names()).toEqual(['a.csv']);
    await send();
    expect(server.files).toEqual(['a.csv']);
    expect(transcript()).toBe(`Important\n\n${marker('a.csv', 1)} | Ok`);
  });

  it('come back when a message is edited', async () => {
    setBranchDraft('second', `Old question\n\n${marker('a.csv', 7)}`);
    await open('second');
    expect(composer().value).toBe('Old question');
    expect(names()).toEqual(['a.csv']);
    await send();
    expect(server.files).toEqual([]);
    expect(transcript()).toBe(`Old question\n\n${marker('a.csv', 7)} | Ok`);
  });

  it('can be the whole first message of a new chat', async () => {
    keepFiles('second', [
      {
        key: 'k',
        name: 'a.csv',
        kind: 'text',
        data: new TextEncoder().encode('x'),
      },
    ]);
    await open('second', '');
    expect(transcript()).toBe(`${marker('a.csv', 1)} | Ok`);
  });

  it('are refused as they are picked, with the reason', async () => {
    const error = () => composer().attachments!.error;
    await attach(new File([new Uint8Array([0x25, 0x50, 0x00])], 'a.pdf'));
    expect(error()).toContain('a.pdf cannot be attached');
    server.seesImages = false;
    await attach(png('shot.png'), text('fine.txt'));
    expect(error()).toBe('Image input is off.');
    expect(names()).toEqual(['fine.txt']);
    server.seesImages = true;
    await attach(png('shot.png'));
    expect(error()).toBe('');
    await attach(...['1', '2', '3', '4'].map((name) => text(name)));
    expect(names()).toHaveLength(5);
    expect(error()).toBe('A message can have at most 5 files.');
  });

  it('may hold only so much text together', async () => {
    const large = 'x'.repeat(90 * 1024);
    await attach(text('1', large), text('2', large), text('3', large));
    expect(names()).toEqual(['1', '2']);
    expect(composer().attachments!.error).toBe(
      '3 was not added. The text files of one message can be at most 200 KB together.',
    );
  });
});

describe('a message written while the Dot works', () => {
  const pause = (ms = 400) =>
    act(async () => {
      await new Promise((resolve) => setTimeout(resolve, ms));
    });
  const finish = async () => {
    await act(async () => server.finish());
    await pause();
  };
  const asked = (id = 'first') =>
    (server.threads.get(id) as Message[])
      .filter((message) => message.role === 'user')
      .map((message) => message.content);
  const press = (name: string, nth = 0) =>
    act(async () =>
      view.root
        .findAllByType('button')
        .filter(
          (item) =>
            item.children.includes(name) || item.props['aria-label'] === name,
        )
        .at(nth)!
        .props.onClick(),
    );
  const waiting = (id = 'first') => queued(id).map((item) => item.text);
  const status = () =>
    view.root.findByProps({ className: 'chat-queue-when' }).children.join('');
  beforeEach(async () => {
    server.slow = true;
    await type('Compare tools');
    await send();
  });
  afterEach(async () => {
    server.slow = false;
    await act(async () => server.finish());
  });

  it('waits and is sent once, together with the others', async () => {
    await type('Only free ones');
    await send();
    await type('In Europe');
    await send();
    expect(composer().value).toBe('');
    expect(asked()).toEqual(['Compare tools']);
    expect(status()).toContain('Sent when Dot is done');
    await finish();
    expect(asked()).toEqual(['Compare tools', 'Only free ones\n\nIn Europe']);
    expect(waiting()).toEqual([]);
    await finish();
    expect(asked()).toHaveLength(2);
  });

  it('leaves what is still in the message box alone', async () => {
    await type('Queued');
    await send();
    await type('Half a thought');
    await finish();
    expect(asked()).toEqual(['Compare tools', 'Queued']);
    expect(composer().value).toBe('Half a thought');
  });

  it('is still there after opening another chat', async () => {
    await type('Later');
    await send();
    await open('second');
    await act(async () => server.finish());
    await pause();
    expect(waiting()).toEqual(['Later']);
    await open('first');
    await pause();
    expect(asked()).toEqual(['Compare tools', 'Later']);
  });

  it('Send now ends the turn and sends only that message', async () => {
    await type('First');
    await send();
    await type('Wrong topic');
    await send();
    await press('Send now', 1);
    await pause();
    expect(asked()).toEqual(['Compare tools', 'Wrong topic']);
    // A stop on purpose is not an error.
    expect(view.root.findAllByProps({ role: 'alert' })).toHaveLength(0);
    expect(waiting()).toEqual(['First']);
    await finish();
    expect(asked()).toEqual(['Compare tools', 'Wrong topic', 'First']);
  });

  it('starts nothing by itself after Stop', async () => {
    await type('Then this');
    await send();
    await press('Stop response');
    await pause();
    expect(asked()).toEqual(['Compare tools']);
    expect(isHeld('first')).toBe(true);
    expect(status()).toContain('Press Send now');
    await press('Send now');
    await pause();
    expect(asked()).toEqual(['Compare tools', 'Then this']);
  });

  it('waits when the turn failed', async () => {
    await type('Then this');
    await send();
    server.turnFails = true;
    await act(async () => server.finish(true));
    for (const report of server.onError)
      await act(async () =>
        report({
          code: 'run_failed',
          error: new Error('401 API key expired.'),
          context: { agentId: 'chat-first' },
        }),
      );
    await pause();
    expect(waiting()).toEqual(['Then this']);
  });

  it('goes back to the message box with Edit, and away with Remove', async () => {
    await type('One');
    await send();
    await type('Two');
    await send();
    await type('Typing');
    await press('Edit');
    expect(composer().value).toBe('One\n\nTyping');
    await press('Remove');
    expect(waiting()).toEqual([]);
  });

  it('does not take files, which stay in the box', async () => {
    const picture = {
      key: 'k',
      name: 'a.txt',
      size: 1,
      kind: 'text',
    } as never;
    await act(async () => composer().attachments.set([picture]));
    await type('With a file');
    expect(composer().canSubmit).toBe(false);
    expect(composer().note).toContain('when the reply is finished');
  });
});

describe('the queue', () => {
  const mentions = (text: string) => text.startsWith('@');
  const texts = (items: readonly { text: string }[]) =>
    items.map((item) => item.text);
  const fill = (...all: string[]) => {
    forgetChat('q');
    for (const text of all) queueMessage('q', text);
    return queued('q');
  };
  afterEach(() => forgetChat('q'));

  it('sends everything together, but a mention by itself', () => {
    expect(texts(nextQueued(fill('a', 'b'), false, mentions))).toEqual([
      'a',
      'b',
    ]);
    expect(
      texts(nextQueued(fill('a', '@Nova b', 'c'), false, mentions)),
    ).toEqual(['a']);
    expect(texts(nextQueued(fill('@Nova b', 'c'), false, mentions))).toEqual([
      '@Nova b',
    ]);
  });

  it('sends an answer to a question by itself', () => {
    fill('a');
    queueMessage('q', 'Plus', { id: 'reply' });
    queueMessage('q', 'b');
    expect(texts(nextQueued(queued('q'), false, mentions))).toEqual(['a']);
    takeQueued('q', [queued('q')[0]!.id]);
    expect(texts(nextQueued(queued('q'), false, mentions))).toEqual(['Plus']);
  });

  it('holds while something waits for the owner, except for Send now', () => {
    const items = fill('a', 'b', 'c');
    expect(nextQueued(items, true, mentions)).toEqual([]);
    sendNext('q', items[2]!.id);
    sendNext('q', items[1]!.id);
    expect(texts(queued('q'))).toEqual(['c', 'b', 'a']);
    expect(texts(nextQueued(queued('q'), true, mentions))).toEqual(['c']);
  });

  it('gives each message out once and has a limit', () => {
    const [first] = fill('a');
    expect(texts(takeQueued('q', [first!.id]))).toEqual(['a']);
    expect(takeQueued('q', [first!.id])).toEqual([]);
    fill(...Array.from({ length: 12 }, (_, n) => String(n)));
    expect(queued('q')).toHaveLength(10);
    expect(queueMessage('q', 'one more')).toBe(false);
    expect(queueMessage('empty', '  ')).toBe(false);
  });

  it('survives a reload, and only the page that reads it first gets it', () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => void store.set(key, value),
      removeItem: (key: string) => void store.delete(key),
    };
    fill('a', 'b');
    saveQueues(storage);
    forgetChat('q');
    restoreQueues(storage);
    expect(texts(queued('q'))).toEqual(['a', 'b']);
    expect(store.size).toBe(0);
    restoreQueues(storage);
    expect(queued('q')).toHaveLength(2);
  });
});

describe('behind another page', () => {
  const scrolledTo = async (go: () => Promise<unknown>) => {
    const before = scrolls;
    await go();
    return scrolls - before;
  };
  it('shows the end of a reply that was written meanwhile, on the way back', async () => {
    server.slow = true;
    await type('Take your time');
    await send();
    await open('first', undefined, false);
    await act(async () => server.finish());
    await settle();
    expect(transcript()).toBe('Take your time | Ok');
    expect(
      await scrolledTo(() => open('first', undefined, true)),
    ).toBeGreaterThan(0);
  });

  it('stays where the owner was reading', async () => {
    await type('Hello');
    await send();
    const messages = view.root.findByProps({ className: 'chat-transcript' });
    await act(async () =>
      messages.props.onScroll({
        currentTarget: { scrollHeight: 2000, scrollTop: 0, clientHeight: 500 },
      }),
    );
    await open('first', undefined, false);
    expect(await scrolledTo(() => open('first', undefined, true))).toBe(0);
  });
});

describe('the end of a reply', () => {
  /** What the owner sees while the Dot writes: `scrollTop` from the top of 2000 px, 500 of them on screen. */
  const readAt = (scrollTop: number) =>
    act(async () =>
      view.root.findByProps({ className: 'chat-transcript' }).props.onScroll({
        currentTarget: { scrollHeight: 2000, scrollTop, clientHeight: 500 },
      }),
    );
  /** How often the chat goes to its end when a reply is finished. */
  const scrollsAtTheEnd = async (scrollTop: number) => {
    server.slow = true;
    await type('Take your time');
    await send();
    await readAt(scrollTop);
    const before = scrolls;
    await act(async () => server.finish());
    await settle();
    expect(transcript()).toBe('Take your time | Ok');
    return scrolls - before;
  };

  it('leaves an owner who reads further up where they are', async () => {
    expect(await scrollsAtTheEnd(100)).toBe(0);
  });

  it('is shown to an owner who is at the end', async () => {
    expect(await scrollsAtTheEnd(1500)).toBeGreaterThan(0);
  });

  it('is where the next message of the owner goes, also from further up', async () => {
    await readAt(100);
    const before = scrolls;
    await type('One more thing');
    await send();
    expect(scrolls).toBeGreaterThan(before);
  });
});

describe('the list of what a turn did', () => {
  // It comes after the reply, when the chat has already gone to its end.
  const scrollsForList = async (scrollTop: number) => {
    let arrive = (_receipts: unknown[]) => {};
    server.receipts = new Promise((resolve) => (arrive = resolve));
    await type('Hello');
    await send();
    const messages = view.root.findByProps({ className: 'chat-transcript' });
    await act(async () =>
      messages.props.onScroll({
        currentTarget: { scrollHeight: 2000, scrollTop, clientHeight: 500 },
      }),
    );
    const shown = () =>
      view.root.findByType(ChatTranscript).props.receipts.size as number;
    expect(shown()).toBe(0);
    const before = scrolls;
    arrive([{ messageId: 'reply', lines: [] }]);
    await settle();
    expect(shown()).toBe(1);
    return scrolls - before;
  };

  it('is scrolled to at the end of the chat', async () => {
    expect(await scrollsForList(1500)).toBeGreaterThan(0);
  });

  it('does not move an owner who reads further up', async () => {
    expect(await scrollsForList(0)).toBe(0);
  });
});

it('asks the Dot a message was for again on Retry, not the host of the chat', async () => {
  server.asked = [];
  const message = (id: string, role: string, content: string, to?: string) => ({
    id,
    role,
    content,
    ...(to ? { metadata: { source: 'chat', to } } : {}),
  });
  server.threads.set('second', [
    message('q', 'user', '@Bob compare these', 'bob'),
    message('a', 'assistant', 'Bob compared them.'),
  ]);
  await open('second');
  const { bubbleActions } = view.root.findByType(ChatTranscript).props;
  const { props } = bubbleActions({
    messageId: 'a',
    role: 'assistant',
    content: 'Bob compared them.',
  });
  expect(props.canRetry).toBe(true);
  await act(async () => props.onRetry());
  await settle();
  expect(server.asked).toEqual([
    { text: '@Bob compare these', dotId: 'bob', retryOf: 'q' },
  ]);
  // Nothing was sent to the host.
  expect(transcript()).toBe('@Bob compare these | Bob compared them.');
});

describe('an answer to a question in a reply', () => {
  const stored = (id: string, role: string, content: string) =>
    ({ id, role, content }) as Message;
  const answering = (id = 'a') =>
    view.root.findByType(ChatTranscript).props.answering!(id, '');
  const press = async (text: string) => {
    let taken: boolean | undefined;
    await act(async () => (taken = answering().send(text)));
    await settle();
    return taken;
  };
  const written = () =>
    (server.threads.get('second') as Message[])
      .filter(({ role }) => role === 'user')
      .map(({ content, metadata }) => [content, metadata]);
  beforeEach(async () => {
    server.asked = [];
    server.authors = {};
    server.guests = [];
    server.threads.set('second', [
      stored('q', 'user', 'Which plan?'),
      stored('a', 'assistant', 'One of these.'),
    ]);
  });

  it('is sent at once and stays with its question', async () => {
    await open('second');
    await type('Half a thought');
    expect(answering().state).toBe('open');
    // A name with an @ in an answer calls nobody.
    expect(await press('@Dot decides')).toBe(true);
    expect(written().at(-1)).toEqual(['@Dot decides', { pressed: 'a' }]);
    expect(answering()).toMatchObject({
      state: 'past',
      answer: '@Dot decides',
    });
    expect(composer().value).toBe('Half a thought');
  });

  it('is closed once the owner wrote something else', async () => {
    await open('second');
    await type('Neither');
    await send();
    expect(answering().state).toBe('past');
    expect(answering().answer).toBeUndefined();
  });

  it('goes to the Dot that asked', async () => {
    server.authors = { a: 'bob' };
    server.guests = ['bob'];
    await open('second');
    await press('Plus');
    expect(server.asked).toEqual([
      { text: 'Plus', dotId: 'bob', pressed: 'a' },
    ]);
    expect(answering().answer).toBe('Plus');
    expect(written()).toHaveLength(1);
  });

  it('waits until it is known who asked, and is closed when that Dot has left', async () => {
    server.guests = ['bob'];
    await open('second');
    expect(answering().state).toBe('soon');
    await open(undefined);
    server.authors = { a: 'eve' };
    await open('second');
    expect(answering().state).toBe('past');
    await open(undefined);
    server.authors = { a: 'dot' };
    await open('second');
    expect(answering().state).toBe('open');
  });

  it('goes back into the message box when something newer was written meanwhile', async () => {
    queueMessage('second', 'Plus', { id: 'older' });
    await open('second');
    await act(
      async () =>
        void (await new Promise((resolve) => setTimeout(resolve, 400))),
    );
    expect(written()).toHaveLength(1);
    expect(queued('second')).toHaveLength(0);
    expect(composer().value).toBe('Plus');
  });

  it('can be sent again with Retry', async () => {
    await open('second');
    await press('Plus');
    const reply = (server.threads.get('second') as Message[]).at(-1)!;
    const { props } = view.root.findByType(ChatTranscript).props.bubbleActions!(
      {
        messageId: reply.id,
        role: 'assistant',
        content: 'Ok',
      },
    ) as unknown as { props: { onRetry(): void } };
    await act(async () => props.onRetry());
    await settle();
    expect(written().at(-1)).toEqual([
      'Plus',
      { retryOf: expect.any(String), pressed: 'a' },
    ]);
  });
});

it('shows a turn that was already running when the chat was opened, and can stop it', async () => {
  let finish = () => {};
  server.before = new Promise((resolve) => (finish = resolve));
  server.stops = 0;
  server.threads.set('second', [{ id: 'q', role: 'user', content: 'Plan it' }]);
  await open('second');
  expect(view.root.findByType(ChatTranscript).props.running).toBe(true);
  expect(JSON.stringify(view.toJSON())).toContain('is thinking');
  expect(composer().running).toBe(true);
  await act(async () => composer().onStop());
  expect(server.stops).toBe(1);
  server.before = undefined;
  await act(async () => finish());
  await settle();
  expect(composer().running).toBe(false);
});
