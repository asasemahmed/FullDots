// The page of a connector while the owner uses it: signing in, changing a key for a sign-in, and what comes
// after it is connected.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

type Answer = (method: string, body: unknown) => unknown;
const server = vi.hoisted(() => ({
  routes: {} as Record<string, unknown>,
  calls: [] as { method: string; path: string; body: unknown }[],
}));
/** What the server answers: a path has one answer, or a function of the method and the body. */
const ask = async (path: string, method = 'GET', body?: unknown) => {
  server.calls.push({ method, path, body });
  const answer = server.routes[path];
  return typeof answer === 'function'
    ? (answer as Answer)(method, body)
    : (answer ?? { grants: [] });
};
vi.mock('../src/client/api', () => ({
  api: (path: string, method?: string, body?: unknown) =>
    ask(path, method, body),
  authHeaders: () => ({}),
}));
import { ConnectorsSettings } from '../src/client/ConnectorsSettings';
import { losesKey } from '../src/client/ConnectorSheet';
import { PageView } from '../src/client/pages/Page';
import { connectorPresets } from '../src/shared/connector-presets';
import type { ConnectorView, Dot } from '../src/shared/types';
import { FakeDocument, FakeElement } from './fixtures/fake-dom';

const DOTS = [
  { id: 'scout', name: 'Scout' },
  { id: 'nova', name: 'Nova', paused: true },
] as Dot[];
const view = (extra: Partial<ConnectorView> = {}): ConnectorView => ({
  id: 'c1',
  name: 'linear',
  transport: 'http',
  url: 'https://mcp.linear.app/mcp',
  command: null,
  args: [],
  cwd: null,
  headers: {},
  env: {},
  callTimeoutMs: 30_000,
  enabled: true,
  presetId: 'linear',
  auth: 'oauth',
  createdAt: 1,
  updatedAt: 1,
  status: { state: 'needs_auth', tools: [] },
  ...extra,
});
const CONNECTED = { state: 'connected' as const, tools: [] };
const withKey = (extra: Partial<ConnectorView> = {}) =>
  view({
    auth: 'token',
    headers: {
      Authorization: {
        env: 'KEY_LINEAR',
        set: true,
        pasted: { last4: '1a2b' },
      },
      'X-Team': { literal: 'web' },
    },
    status: CONNECTED,
    ...extra,
  });

/** What the server has now. */
let stored: ConnectorView[];
const popup = {
  closed: false,
  close: vi.fn(),
  location: { replace: vi.fn() },
};
const open = vi.fn(() => popup);
const confirm = vi.fn(() => true);
let page: ReactTestRenderer | undefined;

beforeEach(() => {
  server.calls.length = 0;
  stored = [];
  server.routes = {
    '/connectors': (method: string, body: Partial<ConnectorView>) => {
      if (method === 'POST') {
        const made = view({
          name: body.name!,
          presetId: body.presetId ?? null,
        });
        stored = [made];
        return made;
      }
      return {
        connectors: stored,
        presets: connectorPresets,
        allowStdio: false,
      };
    },
    '/connectors/c1': (method: string, body: Partial<ConnectorView>) => {
      if (method === 'PATCH') stored = [{ ...stored[0]!, ...body }];
      return stored[0];
    },
  };
  const listeners = { addEventListener: vi.fn(), removeEventListener: vi.fn() };
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('document', new FakeDocument());
  vi.stubGlobal('HTMLElement', FakeElement);
  vi.stubGlobal('window', {
    ...listeners,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    location: { origin: 'http://localhost:5173' },
    open,
    confirm,
  });
  vi.stubGlobal('fetch', async (path: string, init: RequestInit) => {
    try {
      return Response.json(
        await ask(
          path.replace(/^\/api/, ''),
          init.method,
          JSON.parse(String(init.body)),
        ),
      );
    } catch (error) {
      return Response.json(
        { error: (error as Error).message, hint: 'token' },
        { status: 400 },
      );
    }
  });
});
afterEach(async () => {
  await act(async () => page?.unmount());
  page = undefined;
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

const settings = (shown = true, link: { connector?: string } | null = LINK) => (
  <PageView shown={shown}>
    <ConnectorsSettings dots={DOTS} {...(link && { link })} />
  </PageView>
);
const LINK = { connector: 'c1' };
const show = async (element = settings()) => {
  await act(async () => {
    if (page) page.update(element);
    else page = create(element);
  });
};
const text = () => {
  const read = (node: unknown): string =>
    typeof node === 'string'
      ? node
      : Array.isArray(node)
        ? node.map(read).join('')
        : node && typeof node === 'object'
          ? read((node as { children: unknown }).children)
          : '';
  return read(page!.toJSON());
};
const button = (label: string) =>
  page!.root.findAll(
    (node) =>
      node.type === 'button' &&
      node
        .findAll(() => true)
        .flatMap(({ children }) => children)
        .filter((child) => typeof child === 'string')
        .join('')
        .includes(label),
  )[0];
const press = (label: string) =>
  act(async () => {
    const found = button(label);
    if (!found) throw new Error(`no button “${label}” in: ${text()}`);
    await found.props.onClick();
  });
const sent = (method: string, path: string) =>
  server.calls.filter((call) => call.method === method && call.path === path);

it('loads the connectors again each time its page is shown, also after a link', async () => {
  stored = [view()];
  await show();
  expect(sent('GET', '/connectors')).toHaveLength(1);
  expect(text()).toContain('Connect with browser');
  await show(settings(false));
  // It was connected while the owner was somewhere else.
  stored = [view({ status: CONNECTED })];
  await show();
  expect(sent('GET', '/connectors')).toHaveLength(2);
  expect(text()).toContain('Linear is ready.');
});

it('waits for no sign-in any more after the page was left', async () => {
  stored = [view()];
  server.routes['/connectors/c1/authorize'] = {
    authorizationUrl: 'https://linear.example/authorize?state=s',
  };
  await show();
  await press('Connect with browser');
  expect(text()).toContain('Waiting for the browser');
  await show(settings(false));
  await show();
  expect(text()).not.toContain('Waiting for the browser');
  // It can be started again.
  await press('Connect with browser');
  expect(open).toHaveBeenCalledTimes(2);
  expect(text()).toContain('Waiting for the browser');
});

it('says why a sign-in could not start on the connector it was made for, and offers a token', async () => {
  const why =
    'This service does not let FullDots sign in through the browser. Use a token instead.';
  server.routes['/connectors/c1/authorize'] = () => {
    throw new Error(why);
  };
  await show(settings(true, null));
  const card = page!.root.findAll(
    (node) => node.props['data-preset'] === 'linear',
  );
  const opener = card.flatMap((node) =>
    node.findAll(({ type }) => type === 'button'),
  )[0]!;
  await act(async () => opener.props.onClick());
  await press('Connect with browser');
  expect(sent('POST', '/connectors')).toHaveLength(1);
  expect(text()).toContain(why);
  expect(text()).toContain('Try again');
  await press('Use a token instead');
  expect(text()).toContain('Paste it here');
  expect(text()).toContain('Use browser sign-in instead');
});

it('offers both ways to sign in for a server that FullDots does not know', async () => {
  stored = [
    view({ name: 'Shop', presetId: null, url: 'https://shop.example' }),
  ];
  await show();
  await press('Use a token instead');
  await press('Use browser sign-in instead');
  expect(text()).toContain('Connect with browser');
});

it('brings nothing of one connector to the page of the next', async () => {
  const unsaved = { status: { state: 'missing_env' as const, tools: [] } };
  stored = [
    withKey(unsaved),
    withKey({ ...unsaved, id: 'c2', name: 'sentry', presetId: 'sentry' }),
  ];
  const field = () =>
    page!.root.findAll(
      ({ type, props }) => type === 'input' && props.id === 'cs-token',
    )[0]?.props;
  await show();
  await act(async () => field()!.onChange({ target: { value: 'for-linear' } }));
  expect(field()!.value).toBe('for-linear');
  // A card in a chat leads from one page to the other.
  await show(settings(true, { connector: 'c2' }));
  expect(text()).toContain('Sentry');
  expect(field()!.value).toBe('');
  // The key goes to the connector on the page, not to the one before it.
  server.routes['/connectors/c2'] = () => stored[1];
  server.routes['/connectors/c2/test'] = unsaved.status;
  await act(async () => field()!.onChange({ target: { value: 'for-sentry' } }));
  await press('Save and test');
  expect(sent('PATCH', '/connectors/c1')).toEqual([]);
  expect(sent('PATCH', '/connectors/c2')).toHaveLength(1);

  await show(settings(true, { connector: 'c1' }));
  server.routes['/connectors/c1'] = () => {
    throw new Error('No change possible.');
  };
  await press('Use browser sign-in instead');
  await press('Connect with browser');
  expect(text()).toContain('No change possible.');
  await show(settings(true, { connector: 'c2' }));
  await press('Use browser sign-in instead');
  expect(text()).toContain('Connect with browser');
  expect(text()).not.toContain('No change possible.');
});

it('asks before a sign-in takes the place of a pasted key', async () => {
  stored = [withKey()];
  server.routes['/connectors/c1/authorize'] = {
    authorizationUrl: 'https://linear.example/authorize?state=s',
  };
  await show();
  await press('Use browser sign-in instead');
  // It is connected, and can change all the same.
  expect(text()).toContain('It works with a key now.');
  confirm.mockReturnValueOnce(false);
  await press('Connect with browser');
  expect(confirm).toHaveBeenCalledWith('This deletes the saved key. Continue?');
  expect(open).not.toHaveBeenCalled();
  expect(sent('PATCH', '/connectors/c1')).toEqual([]);
  await press('Connect with browser');
  expect(open).toHaveBeenCalledOnce();
  expect(sent('PATCH', '/connectors/c1').map(({ body }) => body)).toEqual([
    { auth: 'oauth', headers: { 'X-Team': { literal: 'web' } } },
  ]);
});

it('asks the same when the sign-in is changed in the form', async () => {
  stored = [withKey()];
  await show();
  await press('Edit');
  const browser = page!.root.findAll(
    ({ type, props }) => type === 'input' && props.value === 'oauth',
  )[0]!;
  await act(async () => browser.props.onChange({ target: { checked: true } }));
  confirm.mockReturnValueOnce(false);
  await press('Save');
  expect(confirm).toHaveBeenCalledOnce();
  expect(sent('PATCH', '/connectors/c1')).toEqual([]);
  await press('Save');
  expect(sent('PATCH', '/connectors/c1')).toHaveLength(1);
});

it('knows when a saved key would be deleted', () => {
  const { headers, env } = withKey();
  const now = { headers, env };
  const kept = { Authorization: { env: 'KEY_LINEAR' } };
  expect(losesKey(now, { headers: kept })).toBe(false);
  expect(losesKey(now, { headers: { 'X-Key': { env: 'KEY_LINEAR' } } })).toBe(
    false,
  );
  expect(losesKey(now, {})).toBe(false);
  expect(losesKey(now, { headers: {} })).toBe(true);
  expect(losesKey(now, { headers: { Authorization: { env: 'OTHER' } } })).toBe(
    true,
  );
  // One from .env stays there, and one that cannot be read is gone already.
  const with_ = (value: object) => ({
    env: {},
    headers: { Authorization: { env: 'KEY_LINEAR', set: true, ...value } },
  });
  expect(losesKey(with_({}), { headers: {} })).toBe(false);
  expect(losesKey(with_({ pasted: { lost: true } }), { headers: {} })).toBe(
    false,
  );
});

it('leads back to the chat of the Dot that waited for it', async () => {
  stored = [view({ waitingDot: { dotId: 'scout', threadId: 'chat 1' } })];
  server.routes['/connectors/c1/authorize'] = { authorized: true };
  server.routes['/connectors/c1/reload'] = () => {
    // The Dot goes on at once, so nothing waits any more.
    stored = [view({ status: CONNECTED })];
    return stored[0];
  };
  await show();
  await press('Connect with browser');
  expect(text()).toContain('Linear is ready. Scout goes on in the chat.');
  expect(text()).not.toContain('Choose below');
  const links = page!.root.findAll(
    (node) => node.type === 'a' && node.props.children === 'Open the chat',
  );
  expect(links.map(({ props }) => props.href)).toEqual([
    '#/dots/scout/threads/chat%201',
  ]);
  // On a later visit nothing is said about it.
  await show(settings(false));
  await show();
  expect(text()).toContain('Choose below which Dots may use it.');
  expect(text()).not.toContain('goes on in the chat');
});

it('says when the Dot that waited is paused', async () => {
  stored = [withKey({ waitingDot: { dotId: 'nova', threadId: 'chat' } })];
  await show();
  expect(text()).toContain('Nova goes on in the chat once you resume it.');
});
