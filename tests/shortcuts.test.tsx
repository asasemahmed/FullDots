// Keys and buttons that work on every page may not take something else away from the owner.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HistoryButtons } from '../src/client/pages/HistoryButtons';
import { altShortcut } from '../src/client/shortcuts';

afterEach(() => vi.unstubAllGlobals());

describe('Alt shortcuts', () => {
  const press = (tagName: string, keys: object = {}) =>
    ({
      altKey: true,
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      code: 'KeyN',
      target: { tagName },
      ...keys,
    }) as unknown as KeyboardEvent;

  it('leave Option+N in a text field to the letters of a Mac keyboard', () => {
    expect(altShortcut(press('TEXTAREA'), 'MacIntel')).toBeUndefined();
    expect(altShortcut(press('INPUT'), 'MacIntel')).toBeUndefined();
    const page = { tagName: 'DIV', isContentEditable: true };
    expect(altShortcut(press('', { target: page }), 'MacIntel')).toBe(
      undefined,
    );
    expect(altShortcut(press('BODY'), 'MacIntel')).toBe('KeyN');
  });

  it('work in the message box where Alt writes nothing, and never as AltGr', () => {
    expect(altShortcut(press('TEXTAREA'), 'Win32')).toBe('KeyN');
    expect(altShortcut(press('TEXTAREA'), 'Linux x86_64')).toBe('KeyN');
    // AltGr is Control and Alt together on Windows: Polish writes "ń" with it.
    expect(
      altShortcut(press('TEXTAREA', { ctrlKey: true }), 'Win32'),
    ).toBeUndefined();
  });
});

describe('Back and Forward', () => {
  async function show(navigation?: object) {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('window', { navigation });
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(<HistoryButtons />);
    });
    return view;
  }
  const off = (view: ReactTestRenderer) =>
    view.root.findAllByType('button').map((item) => item.props.disabled);

  it('go no further than the pages of FullDots', async () => {
    const listeners = new Set<() => void>();
    const navigation = {
      canGoBack: false,
      canGoForward: false,
      addEventListener: (_: string, run: () => void) => listeners.add(run),
      removeEventListener: (_: string, run: () => void) =>
        listeners.delete(run),
    };
    const view = await show(navigation);
    expect(off(view)).toEqual([true, true]);
    navigation.canGoBack = true;
    await act(async () => listeners.forEach((run) => run()));
    expect(off(view)).toEqual([false, true]);
    await act(async () => view.unmount());
    expect(listeners.size).toBe(0);
  });

  it('are left to a browser that cannot say where they lead', async () => {
    const view = await show();
    expect(view.toJSON()).toBeNull();
    await act(async () => view.unmount());
  });
});
