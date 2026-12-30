// Settings and the Store stay loaded behind the other pages. Coming back must not undo what the owner
// did there: the tab they chose, and a switch they turned but did not save yet.
import { Activity } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  Object.assign(globalThis, {
    IS_REACT_ACT_ENVIRONMENT: true,
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
});
vi.mock('../src/client/api', () => ({
  api: () => new Promise(() => {}),
  authHeaders: () => ({}),
}));
// The theme is set on the document, and there is none here.
vi.mock('../src/client/theme', async (original) => ({
  ...(await original<object>()),
  useThemePreference: () => ({
    preference: 'system',
    theme: 'light',
    setPreference() {},
  }),
}));
import { WorkspaceDialog, type Dialog } from '../src/client/WorkspaceDialog';
import type { State, WorkspaceState } from '../src/shared/types';

const workspace = {
  spaces: [],
  dots: [],
  setup: { missing: [], defaultModel: 'acme/model-1' },
} as unknown as WorkspaceState;
const saved = (settings: object) =>
  ({
    settings: { researchAllowed: true, memoryAllowed: true, ...settings },
  }) as unknown as State;

let view: ReactTestRenderer;
afterEach(async () => act(async () => view.unmount()));

const page = (dialog: Dialog, shown = true, state = saved({})) => (
  <Activity mode={shown ? 'visible' : 'hidden'}>
    <WorkspaceDialog
      dialog={dialog}
      state={state}
      workspace={workspace}
      onClose={() => {}}
      mutate={async () => true}
    />
  </Activity>
);
const show = (...args: Parameters<typeof page>) =>
  act(async () => view.update(page(...args)));
const title = () => view.root.findByType('h2').children.join('');
const tab = (label: string) =>
  view.root
    .findAllByProps({ role: 'tab' })
    .find((node) => node.findAll((n) => n.children.includes(label)).length)!;
const research = () => view.root.findAllByProps({ role: 'switch' })[0];
const saidSaved = () =>
  view.root
    .findAllByProps({ role: 'status' })
    .some((node) => node.children.includes('Saved'));

it('stays on the tab the owner chose, until the next link', async () => {
  const link: Dialog = { type: 'settings', tab: 'names' };
  await act(async () => {
    view = create(page(link));
  });
  const linked = title();
  await act(async () => tab('General').props.onClick());
  expect(title()).toBe('General');
  await show(link, false);
  await show(link);
  expect(title()).toBe('General');
  await show({ type: 'settings', tab: 'names' });
  expect(title()).toBe(linked);
});

it('keeps a switch that is not saved yet, and follows what is saved elsewhere', async () => {
  const general: Dialog = { type: 'settings', tab: 'general' };
  await act(async () => {
    view = create(page(general));
  });
  expect(research().props.checked).toBe(true);
  await act(async () =>
    research().props.onChange({ target: { checked: false } }),
  );
  await show(general, false);
  await show(general);
  expect(research().props.checked).toBe(false);
  await show(general, true, saved({ memoryAllowed: false }));
  expect(research().props.checked).toBe(true);
});

it('says "Saved" until the next change', async () => {
  await act(async () => {
    view = create(page({ type: 'settings', tab: 'general' }));
  });
  const form = view.root.findByType('form');
  await act(async () => form.props.onSubmit({ preventDefault() {} }));
  expect(saidSaved()).toBe(true);
  await act(async () => form.props.onChange());
  expect(saidSaved()).toBe(false);
});
