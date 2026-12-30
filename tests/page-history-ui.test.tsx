import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
const api = vi.hoisted(() => vi.fn());
vi.mock('../src/client/api', () => ({ api, authHeaders: () => ({}) }));
import { PageHistory } from '../src/client/PageHistory';

const page = { id: 'p', spaceId: 's', author: 'quill', updatedAt: Date.now() };
const version = {
  id: 'v1',
  pageId: 'p',
  revision: 1,
  title: 'Client update',
  preview: 'My own words',
  author: 'owner',
  savedAt: Date.now() - 60_000,
};
let root: ReactTestRenderer;
beforeEach(() => {
  api.mockReset();
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('document', {
    activeElement: null,
    addEventListener() {},
    removeEventListener() {},
  });
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
async function open(beforeRestore: () => Promise<number | undefined>) {
  const onRestored = vi.fn();
  const onClose = vi.fn();
  await act(async () => {
    root = create(
      <PageHistory
        page={page}
        dots={[{ id: 'quill', name: 'Quill' }]}
        beforeRestore={beforeRestore}
        onRestored={onRestored}
        onClose={onClose}
      />,
    );
  });
  return { onRestored, onClose };
}
const button = (label: string) =>
  root.root.find(
    (node) =>
      node.type === 'button' &&
      String(node.props['aria-label']).startsWith(label),
  );
const text = () => JSON.stringify(root.toJSON());

it('names who wrote each version and opens its full text', async () => {
  api.mockResolvedValueOnce({ versions: [version] });
  await open(async () => 2);
  expect(text()).toContain('Quill');
  expect(text()).toContain('My own words');
  api.mockResolvedValueOnce({ ...version, content: 'My own words, all' });
  await act(async () => button('Show the version by You').props.onClick());
  expect(root.root.findByType('pre').children).toEqual(['My own words, all']);
});

it('saves the draft first, then restores against that revision', async () => {
  api.mockResolvedValueOnce({ versions: [version] });
  const { onRestored, onClose } = await open(async () => 7);
  api.mockResolvedValueOnce({ id: 'p', revision: 8 });
  await act(async () => button('Restore the version').props.onClick());
  expect(api).toHaveBeenLastCalledWith(
    '/spaces/s/pages/p/versions/v1/restore',
    'POST',
    { expectedRevision: 7 },
  );
  expect(onRestored).toHaveBeenCalledWith({ id: 'p', revision: 8 });
  expect(onClose).toHaveBeenCalledOnce();
});

it('does not restore over a draft that could not be saved', async () => {
  api.mockResolvedValueOnce({ versions: [version] });
  const { onRestored } = await open(async () => undefined);
  await act(async () => button('Restore the version').props.onClick());
  expect(api).toHaveBeenCalledTimes(1);
  expect(onRestored).not.toHaveBeenCalled();
  expect(text()).toContain('not saved yet');
});

it('says when the history cannot be loaded', async () => {
  api.mockRejectedValueOnce(new Error('Server is away.'));
  await open(async () => 1);
  expect(text()).toContain('Server is away.');
});
