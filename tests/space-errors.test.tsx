// Errors above a Space's library: the list reloads every 3 seconds and must not wipe the message
// about something the owner just did.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
vi.mock('../src/client/space-files-api', async (original) => ({
  ...(await original<typeof import('../src/client/space-files-api')>()),
  uploadSpaceFile: vi.fn(),
}));
vi.mock('../src/client/SpaceLibrary', () => ({ SpaceLibrary: () => null }));
vi.mock('../src/client/PageDocument', () => ({ PageDocument: () => null }));
vi.mock('../src/client/FileViewer', () => ({ FileViewer: () => null }));
import { api } from '../src/client/api';
import { SpaceLibrary } from '../src/client/SpaceLibrary';
import { SpaceWorkspace } from '../src/client/SpaceWorkspace';
import { uploadSpaceFile } from '../src/client/space-files-api';
import type { Space, WorkspaceState } from '../src/shared/types';

const space = { id: 's1', name: 'Everyday' } as Space;
const workspace = { dots: [], conversations: [] } as unknown as WorkspaceState;
let load: () => Promise<void>;
let make: () => Promise<unknown>;
let root: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  load = async () => {};
  make = async () => {
    throw new Error('Disk is full.');
  };
  vi.mocked(api).mockImplementation(async (_path, method) => {
    if (method) return make();
    await load();
    return [];
  });
  vi.mocked(uploadSpaceFile).mockRejectedValue(new Error('Disk is full.'));
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const view = (pageId?: string) => (
  <SpaceWorkspace
    space={space}
    pageId={pageId}
    workspace={workspace}
    paused={false}
    onPage={() => {}}
    onFile={() => {}}
    onDirty={() => {}}
    onRefresh={() => {}}
    onSchedule={() => {}}
    onThread={() => {}}
    onSettings={() => {}}
    onCreateDot={() => {}}
  />
);
const open = () =>
  act(async () => {
    root = create(view());
  });
const library = () => root!.root.findByType(SpaceLibrary).props;
const errors = () =>
  root!.root
    .findAllByProps({ role: 'alert' })
    .map((node) => node.children.join(''));
const nextReload = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(3_000);
  });

it('keeps the message about a failed upload while the list reloads', async () => {
  await open();
  await act(async () => library().onUpload([new File(['x'], 'plan.pdf')]));
  expect(errors()).toEqual(['plan.pdf: Disk is full.']);
  await nextReload();
  await nextReload();
  expect(errors()).toEqual(['plan.pdf: Disk is full.']);
});

it('clears it when the owner tries again, and when another page is opened', async () => {
  await open();
  await act(async () => library().onNew());
  await nextReload();
  expect(errors()).toEqual(['Disk is full.']);
  make = async () => ({ id: 'p1', title: 'Untitled page', parentId: null });
  await act(async () => library().onNew());
  expect(errors()).toEqual([]);

  await act(async () => library().onUpload([new File(['x'], 'plan.pdf')]));
  expect(errors()).toHaveLength(1);
  await act(async () => root!.update(view('p2')));
  expect(errors()).toEqual([]);
});

it('still clears a failed reload once a reload works', async () => {
  load = async () => {
    throw new Error('The server did not answer.');
  };
  await open();
  expect(errors()).toEqual(['The server did not answer.']);
  await act(async () => library().onNew());
  expect(errors()).toEqual(['The server did not answer.', 'Disk is full.']);
  load = async () => {};
  await nextReload();
  expect(errors()).toEqual(['Disk is full.']);
});
