import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
import { ThreadList } from '../src/client/ThreadList';

beforeEach(() => {
  (
    globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
  ).IS_REACT_ACT_ENVIRONMENT = true;
});

/** One chat with its rename field open and a new name typed in. */
async function renaming() {
  const onRename = vi.fn(async () => true);
  let renderer!: ReactTestRenderer;
  await act(async () => {
    renderer = create(
      <ThreadList
        dotId="dot-1"
        chats={[
          {
            id: 'c1',
            dotId: 'dot-1',
            ownerId: 'owner',
            title: 'Old name',
            createdAt: 1,
            updatedAt: 2,
            empty: false,
          },
        ]}
        dots={[]}
        newChatLabel="New chat"
        onSelect={() => {}}
        onRename={onRename}
        onDelete={async () => true}
        onExport={async () => true}
      />,
    );
  });
  const { root } = renderer;
  const key = (name: string) => ({
    key: name,
    preventDefault: vi.fn(),
    stopPropagation: vi.fn(),
  });
  await act(async () =>
    root.findByProps({ className: 'sb-chat-main' }).props.onKeyDown(key('F2')),
  );
  const field = () => root.findAllByProps({ className: 'sb-chat-input' })[0];
  await act(async () => field().props.onChange({ target: { value: '日本' } }));
  const press = (name: string, nativeEvent = {}) =>
    act(async () => field().props.onKeyDown({ ...key(name), nativeEvent }));
  return { onRename, field, press };
}

it.each([{ isComposing: true }, { isComposing: false, keyCode: 229 }])(
  'does not act on a key that belongs to the input method: %o',
  async (nativeEvent) => {
    const { onRename, field, press } = await renaming();
    await press('Enter', nativeEvent);
    await press('Escape', nativeEvent);
    expect(onRename).not.toHaveBeenCalled();
    expect(field().props.value).toBe('日本');
    await press('Enter');
    expect(onRename).toHaveBeenCalledExactlyOnceWith('c1', '日本');
  },
);
