// The actions in a chat's menu: what the row says after a copy, and what goes away with a chat.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { RowMenuItem } from '../src/client/sidebar/RowMenu';

// The real menu is portalled to <body>; tests run without a DOM, so its items are captured here.
const menu = vi.hoisted(() => ({ items: [] as RowMenuItem[] }));
vi.mock('../src/client/sidebar/RowMenu', () => ({
  RowMenu: ({ items }: { items: RowMenuItem[] }) => {
    menu.items = items;
    return null;
  },
}));
import { ThreadList } from '../src/client/ThreadList';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

let view: ReactTestRenderer;
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  act(() => view.unmount());
  vi.useRealTimers();
});

const mount = (
  onExport: (id: string, action: string) => Promise<boolean>,
  routines?: number,
) =>
  act(() => {
    view = create(
      <ThreadList
        dotId="dot-1"
        chats={[
          {
            id: 't1',
            dotId: 'dot-1',
            ownerId: 'owner',
            title: 'Plan the launch',
            createdAt: 1,
            updatedAt: 1,
            empty: false,
          },
        ]}
        dots={[]}
        routines={new Map(routines ? [['t1', routines]] : [])}
        onSelect={() => {}}
        onRename={async () => true}
        onDelete={async () => true}
        onExport={onExport}
      />,
    );
  });
const choose = (label: string) =>
  act(async () => menu.items.find((item) => item.label === label)!.onSelect());
const status = () =>
  view.root.findByProps({ className: 'sb-chat-copied' }).children.join('');

it.each([
  [undefined, ''],
  [1, ' and its routine'],
  [2, ' and its 2 routines'],
])('says what goes away with a chat: %s routines', async (count, rest) => {
  mount(async () => true, count);
  await choose('Delete');
  expect(
    view.root.findByProps({ className: 'sb-confirm-text' }).children.join(''),
  ).toBe(`Delete this chat${rest}?`);
  expect(view.root.findByProps({ role: 'group' }).props['aria-label']).toBe(
    `Delete Plan the launch${rest}?`,
  );
});

it('offers each export action and says when a chat was copied', async () => {
  const onExport = vi.fn(async () => true);
  mount(onExport);
  await choose('Export as Markdown');
  await choose('Export as JSON');
  expect(status()).toBe('');
  await choose('Copy as Markdown');
  expect(onExport.mock.calls).toEqual([
    ['t1', 'markdown'],
    ['t1', 'json'],
    ['t1', 'copy'],
  ]);
  expect(status()).toBe('Copied');
  act(() => {
    vi.advanceTimersByTime(2000);
  });
  expect(status()).toBe('');
});

it('does not say copied when the copy failed', async () => {
  mount(async () => false);
  await choose('Copy as Markdown');
  expect(status()).toBe('');
});
