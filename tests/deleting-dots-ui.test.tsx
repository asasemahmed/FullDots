// The app around a Dot that is deleted: the chat that was open, and the line that brings the Dot back.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { ConversationSummary, Dot } from '../src/shared/types';

vi.mock('@copilotkit/react-core/v2', () => ({
  CopilotKitProvider: ({ children }: { children: unknown }) => children,
}));
vi.mock('../src/client/Chat', () => ({ Chat: () => null }));
vi.mock('../src/client/DotCharacter', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  DotCharacter: () => null,
}));

import { App } from '../src/client/App';
import { Chat } from '../src/client/Chat';
import { DeleteDot } from '../src/client/dots/DeleteDot';
import { JustDeleted } from '../src/client/dots/JustDeleted';
import { Sidebar } from '../src/client/sidebar/Sidebar';
import { liveEvents } from '../src/client/useLiveEvents';

const makeDot = (id: string, name: string): Dot => ({
  id,
  spaceId: 'space',
  spaceIds: ['space'],
  name,
  instructions: name,
  researchAllowed: true,
  memoryAllowed: true,
  createdAt: 0,
});
const makeChat = (id: string, dotId: string): ConversationSummary => ({
  id,
  dotId,
  ownerId: 'owner',
  title: id,
  createdAt: 1,
  updatedAt: 1,
  empty: false,
});
const all = [makeDot('quill', 'Quill'), makeDot('scout', 'Scout')];

let deleted: Set<string>;
let stillOff: string[];
let captures: string[];
/** Answers instead of the server, such as a proxy while FullDots starts again. */
let instead: ((path: string) => Response | undefined) | undefined;
let app: ReactTestRenderer;

/** What the server does about deleted Dots; anything else fails soft, as it does on an older server. */
async function fakeFetch(url: string, init?: RequestInit) {
  const path = url.replace(/^\/api/, '');
  const method = init?.method ?? 'GET';
  const json = (value: unknown, status = 200) =>
    new Response(JSON.stringify(value), { status });
  const dots = all.filter(({ id }) => !deleted.has(id));
  const other = instead?.(path);
  if (other) return other;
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
      conversations: dots.map(({ id }) => makeChat(`${id}-chat`, id)),
      setup: { missing: [], voice: false },
      calls: [],
    });
  const capture = /^\/conversations\/(.+)-chat\/capture$/.exec(path);
  if (capture) {
    captures.push(capture[1]!);
    return deleted.has(capture[1]!)
      ? json(
          { error: 'Conversation does not belong to this Dot and owner.' },
          404,
        )
      : json(null);
  }
  if (path.endsWith('/belongings'))
    return json({
      chats: 1,
      routines: 0,
      triggers: 0,
      leads: [],
      channels: [],
    });
  if (path === '/dots/scout' && method === 'DELETE') {
    deleted.add('scout');
    return json({ ok: true });
  }
  if (path === '/deleted-dots/scout/restore') {
    deleted.delete('scout');
    return json({ stillOff });
  }
  return json({ error: 'Not in this test.' }, 404);
}

beforeEach(async () => {
  deleted = new Set();
  stillOff = [];
  captures = [];
  instead = undefined;
  vi.useFakeTimers({
    toFake: ['setTimeout', 'setInterval', 'clearTimeout', 'clearInterval'],
  });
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
      createNodeMock: () => ({
        style: {},
        focus() {},
        scrollIntoView() {},
        querySelectorAll: () => [],
        contains: () => false,
      }),
    });
  });
  await pass(0);
  await act(async () => sidebar().onSelectThread('scout-chat'));
  await pass(0);
});
afterEach(async () => {
  await act(async () => app.unmount());
  liveEvents.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const pass = (ms: number) =>
  act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const sidebar = () => app.root.findByType(Sidebar).props;
const openChat = () =>
  app.root.findAllByType(Chat as never).map(({ props }) => props.thread.id);
const banners = () =>
  app.root.findAll(({ props }) => props.className === 'error-banner');
const line = () =>
  app.root
    .findAllByType(JustDeleted)
    .flatMap((found) => found.findAllByType('span'))
    .map(({ children }) => children.join(''))
    .join('');
const press = async (label: string) => {
  await act(async () => {
    app.root
      .find(({ type, props }) => type === 'button' && props.children === label)
      .props.onClick();
  });
  await pass(0);
};
const deleteScout = async () => {
  await act(async () => app.root.findByType(Chat as never).props.onDeleteDot());
  await pass(0);
  expect(app.root.findAllByType(DeleteDot)).toHaveLength(1);
  await press('Delete');
};

it('leaves the chat of a Dot that is deleted, without an error', async () => {
  expect(openChat()).toEqual(['scout-chat']);
  await deleteScout();
  const asked = captures.length;
  await pass(9000);
  expect(openChat()).toEqual([]);
  expect(banners()).toEqual([]);
  expect(captures).toHaveLength(asked);
});

it('leaves it too when it was deleted elsewhere', async () => {
  deleted.add('scout');
  await pass(3000);
  const asked = captures.length;
  await pass(9000);
  expect(banners()).toEqual([]);
  expect(captures).toHaveLength(asked);
});

it('stays in the chat when it is not FullDots that answers', async () => {
  instead = (path) =>
    path.endsWith('/capture')
      ? new Response('404 page not found', { status: 404 })
      : undefined;
  await pass(3000);
  instead = undefined;
  await pass(3000);
  expect(openChat()).toEqual(['scout-chat']);
  expect(banners()).toEqual([]);
});

it('offers for some seconds to bring the Dot back', async () => {
  await deleteScout();
  expect(line()).toBe('Scout is deleted.');
  await press('Restore');
  expect(deleted.size).toBe(0);
  expect(line()).toBe('');
  expect(sidebar().workspace.dots).toHaveLength(2);
  await act(async () => sidebar().onSelectThread('scout-chat'));
  await deleteScout();
  await pass(20_000);
  expect(line()).toBe('');
  expect(deleted.size).toBe(1);
});

it('says what did not come back, until the owner has read it', async () => {
  stillOff = ['Telegram'];
  await deleteScout();
  await press('Restore');
  await pass(60_000);
  expect(line()).toContain('Scout is back, but does not answer in Telegram');
  await press('OK');
  expect(line()).toBe('');
});

it('is about the last time a Dot was deleted', async () => {
  stillOff = ['Telegram'];
  await deleteScout();
  await press('Restore');
  await act(async () => sidebar().onSelectThread('scout-chat'));
  await deleteScout();
  expect(line()).toBe('Scout is deleted.');
});

it('goes when the Dot was brought back elsewhere', async () => {
  await deleteScout();
  deleted.delete('scout');
  await pass(3000);
  expect(sidebar().workspace.dots).toHaveLength(2);
  expect(line()).toBe('');
});

it('says where the Dot is when Restore gets no answer', async () => {
  await deleteScout();
  instead = (path) => {
    if (path.endsWith('/restore')) throw new TypeError('Failed to fetch');
    return undefined;
  };
  await press('Restore');
  expect(line()).toContain('Try again in Settings under Deleted Dots.');
});
