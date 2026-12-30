// The panel at the side: above everything, and out of the way while its page is behind another one.
import type { ReactNode } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ShownContext } from '../src/client/pages/shown';
import { SideSheet } from '../src/client/side-sheet/SideSheet';
import { openDialogCount } from '../src/client/useModalDialog';

const portals = vi.hoisted(() => [] as unknown[]);
vi.mock('react-dom', () => ({
  createPortal: (children: ReactNode, target: unknown) => {
    portals.push(target);
    return children;
  },
}));

const body = {};
let view: ReactTestRenderer | undefined;
beforeEach(() => {
  portals.length = 0;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', {
    body,
    activeElement: body,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});
afterEach(async () => {
  await act(async () => view?.unmount());
  view = undefined;
  vi.unstubAllGlobals();
});

const sheet = (shown: boolean) => (
  <ShownContext.Provider value={shown}>
    <SideSheet title="Take it back" onClose={() => {}}>
      What this turn changed
    </SideSheet>
  </ShownContext.Provider>
);

it('is drawn on the page itself, not in the messages below the header of the chat', async () => {
  await act(async () => {
    view = create(sheet(true));
  });
  expect(new Set(portals)).toEqual(new Set([body]));
  expect(JSON.stringify(view!.toJSON())).toContain('What this turn changed');
});

it('waits while another page is on screen, and leaves Tab and Escape to that page', async () => {
  await act(async () => {
    view = create(sheet(true));
  });
  expect(openDialogCount()).toBe(1);
  await act(async () => view!.update(sheet(false)));
  expect(view!.toJSON()).toBeNull();
  expect(openDialogCount()).toBe(0);
  await act(async () => view!.update(sheet(true)));
  expect(view!.toJSON()).not.toBeNull();
  expect(openDialogCount()).toBe(1);
});
