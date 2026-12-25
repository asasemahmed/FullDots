// Two windows of one browser share localStorage. What one of them keeps there must not undo the other.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
import { useOpenTabs } from '../src/client/chat-tabs/useOpenTabs';
import { Sidebar } from '../src/client/sidebar/Sidebar';
import { useUnread } from '../src/client/sidebar/useUnread';
import type {
  ConversationSummary,
  Dot,
  WorkspaceState,
} from '../src/shared/types';

const stored = new Map<string, string>();
const listeners = new Set<(event: { key: string }) => void>();
/** The other window writes, and the browser tells this one. */
const other = (key: string, value: unknown) =>
  act(async () => {
    stored.set(key, JSON.stringify(value));
    for (const listen of listeners) listen({ key });
  });
const views: ReactTestRenderer[] = [];
const mount = async (node: React.ReactElement) => {
  await act(async () => void views.push(create(node)));
  return views.at(-1)!;
};

beforeEach(() => {
  stored.clear();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
  });
  vi.stubGlobal('document', {
    hidden: false,
    addEventListener() {},
    removeEventListener() {},
  });
  vi.stubGlobal('innerHeight', 900);
  const target = {
    addEventListener: (type: string, listen: never) =>
      type === 'storage' && listeners.add(listen),
    removeEventListener: (_: string, listen: never) => listeners.delete(listen),
  };
  vi.stubGlobal('window', target);
  vi.stubGlobal('addEventListener', target.addEventListener);
  vi.stubGlobal('removeEventListener', target.removeEventListener);
});
afterEach(async () => {
  await act(async () => views.splice(0).forEach((view) => view.unmount()));
  vi.unstubAllGlobals();
});

const chat = (id: string, updatedAt: number) =>
  ({
    id,
    dotId: 'dot',
    title: id,
    createdAt: 1,
    updatedAt,
    empty: false,
  }) as ConversationSummary;

it('keeps the chats another window has read, and the tabs it opened', async () => {
  const seen = 'fulldots.chats.seen';
  const tabs = 'fulldots.chats.tabs';
  stored.set(seen, JSON.stringify({ since: 1, chats: {} }));
  const now: { unread: string[]; tabs: string[] } = { unread: [], tabs: [] };
  function Window({ open, at }: { open: string; at: number }) {
    const chats = [chat('a', at), chat('b', 5), chat('c', 5)];
    now.unread = [...useUnread(chats, open).unread];
    now.tabs = useOpenTabs(open)[0];
    return null;
  }
  const view = await mount(<Window open="a" at={5} />);
  expect(now).toEqual({ unread: ['b', 'c'], tabs: ['a'] });

  await other(seen, { since: 1, chats: { a: 5, b: 5 } });
  await other(tabs, ['a', 'b']);
  expect(now).toEqual({ unread: ['c'], tabs: ['a', 'b'] });

  // The next thing this window keeps holds both.
  await act(async () => view.update(<Window open="a" at={9} />));
  expect(JSON.parse(stored.get(seen)!).chats).toEqual({ a: 9, b: 5 });
  await act(async () => view.update(<Window open="c" at={9} />));
  expect(JSON.parse(stored.get(tabs)!)).toEqual(['a', 'b', 'c']);
});

it('does not turn the filter for unread chats on again by itself', async () => {
  const dot = { id: 'dot', name: 'Dot', spaceIds: [], instructions: '' };
  const bar = (unread: string[]) => (
    <Sidebar
      {...({
        workspace: {
          spaces: [],
          dots: [dot as unknown as Dot],
          conversations: [chat('a', 5)],
          setup: { missing: [] },
        } as unknown as WorkspaceState,
        dot,
        view: 'chat',
        taskCount: 0,
        memoryCount: 0,
        configured: true,
        collapsed: false,
        mobileOpen: false,
        unread: new Set(unread),
      } as unknown as React.ComponentProps<typeof Sidebar>)}
      onView={() => {}}
    />
  );
  const view = await mount(bar(['a']));
  const filter = () =>
    view.root.find(
      (node) => node.type === 'button' && node.children[0] === 'Unread',
    ).props;
  await act(async () => filter().onClick());
  expect(filter()['aria-pressed']).toBe(true);
  await act(async () => view.update(bar([])));
  expect(filter()['aria-pressed']).toBe(false);
  await act(async () => view.update(bar(['a'])));
  expect(filter()['aria-pressed']).toBe(false);
});
