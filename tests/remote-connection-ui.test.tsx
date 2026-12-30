import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
import { api } from '../src/client/api';
import { ComputersSettings } from '../src/client/ComputersSettings';

let root: ReactTestRenderer;
let answer: (alias: string) => Promise<unknown>;

beforeEach(async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  answer = async (alias) => ({ alias, ok: true, message: `${alias} works` });
  vi.mocked(api).mockReset();
  vi.mocked(api).mockImplementation(async (path, _method, body) =>
    path === '/computers/remote/test'
      ? answer((body as { alias: string }).alias)
      : { enabled: true, canBuild: true, where: 'local', servers: [] },
  );
  await act(async () => {
    root = create(<ComputersSettings />);
  });
  await act(async () =>
    root.root.findByProps({ value: 'remote' }).props.onChange(),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});

const type = (value: string) =>
  act(async () =>
    root.root
      .findByProps({ id: 'computers-alias' })
      .props.onChange({ target: { value } }),
  );
const button = () =>
  root.root
    .findAllByType('button')
    .find((item) => /Test/.test(item.children.join('')))!;
const press = () => act(async () => button().props.onClick());
const text = () => JSON.stringify(root.toJSON());
const saves = () =>
  vi.mocked(api).mock.calls.filter(([, method]) => method === 'PUT');

it('tests the typed alias before anything is saved', async () => {
  expect(button().props.disabled).toBe(true);
  await type('-bad');
  expect(button().props.disabled).toBe(true);
  await type(' new-vps ');
  await press();
  expect(api).toHaveBeenCalledWith('/computers/remote/test', 'POST', {
    alias: 'new-vps',
  });
  expect(text()).toContain('new-vps works');
  expect(saves()).toEqual([]);
});

it('shows why a test failed and the command to run by hand', async () => {
  answer = async (alias) => ({
    alias,
    ok: false,
    message: 'refused the ssh login',
    command: `ssh ${alias} true`,
  });
  await type('new-vps');
  await press();
  const alert = root.root.findByProps({ role: 'alert' });
  expect(alert.findByType('p').children).toEqual(['refused the ssh login']);
  expect(alert.findByType('code').children).toEqual(['ssh new-vps true']);
});

it('drops an answer once another alias is typed', async () => {
  let finish!: (value: unknown) => void;
  answer = () => new Promise((resolve) => (finish = resolve));
  await type('first-vps');
  await press();
  expect(button().props.disabled).toBe(true);
  await type('second-vps');
  await act(async () =>
    finish({ alias: 'first-vps', ok: true, message: 'first-vps works' }),
  );
  expect(text()).not.toContain('first-vps works');
  expect(button().props.disabled).toBe(false);
});
