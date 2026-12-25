// A voice call goes on while the owner looks at another page, so its buttons have to stay in reach.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { CallView } from '../src/client/CallView';
import { ShownContext } from '../src/client/pages/shown';
import type { useVoice } from '../src/client/useVoice';
import type { Dot } from '../src/shared/types';

const body = {};
const portals = vi.hoisted(() => [] as unknown[]);
vi.mock('react-dom', () => ({
  createPortal: (children: unknown, target: unknown) => {
    portals.push(target);
    return children;
  },
}));
vi.mock('../src/client/Mascot', () => ({
  Mascot: () => null,
  dotLook: () => ({}),
}));

let view: ReactTestRenderer | undefined;
beforeEach(() => {
  portals.length = 0;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', { body });
});
afterEach(async () => {
  await act(async () => view?.unmount());
  view = undefined;
  vi.unstubAllGlobals();
});

it('stays small on every page, with End, Mute and a way back to its chat', async () => {
  const end = vi.fn();
  const toggleMute = vi.fn();
  const onShow = vi.fn();
  const voice = {
    status: 'active',
    phase: 'listening',
    error: '',
    startedAt: Date.now(),
    end,
    toggleMute,
    toggleSpeaker() {},
  } as unknown as ReturnType<typeof useVoice>;
  const call = (shown: boolean) => (
    <ShownContext.Provider value={shown}>
      <CallView
        dot={{ id: 'dot', name: 'Ann' } as Dot}
        voice={voice}
        onShow={onShow}
      />
    </ShownContext.Provider>
  );
  await act(async () => {
    view = create(call(true));
  });
  const box = () => view!.root.findByType('section').props.className;
  const button = (label: string) =>
    view!.root.findByProps({ 'aria-label': label }).props;
  expect(box()).not.toContain('minimized');

  await act(async () => view!.update(call(false)));
  // Not inside the chat, which is hidden now.
  expect(portals.at(-1)).toBe(body);
  expect(box()).toContain('minimized');
  button('End voice call').onClick();
  expect(end).toHaveBeenCalled();
  button('Mute microphone').onClick();
  expect(toggleMute).toHaveBeenCalled();
  button('Back to the chat of this call').onClick();
  expect(onShow).toHaveBeenCalled();

  await act(async () => view!.update(call(true)));
  expect(box()).not.toContain('minimized');
});
