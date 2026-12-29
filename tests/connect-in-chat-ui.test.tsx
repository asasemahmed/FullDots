// The cards in a chat that connect a service: with the owner's yes, under the reply of the Dot, and to choose on.
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callRef, type ConnectOffer } from '../src/shared/connect.js';
import { ADD_CONNECTOR } from '../src/shared/managing.js';
import type { Approval, AskedConnector } from '../src/shared/types.js';
import { ApprovalDecision } from '../src/client/ApprovalCard';
import { buildTranscriptItems } from '../src/client/chat-turns';
import { ConnectorLogo } from '../src/client/connector-logos';
import { ChooseCard } from '../src/client/managing/ChooseCard';
import {
  ConnectCard,
  ConnectorsContext,
} from '../src/client/managing/ConnectCard';
import { ConnectNews } from '../src/client/managing/ConnectNews';
import {
  ConnectingContext,
  afterApproval,
  useConnecting,
  type Connecting,
  type FindConnector,
} from '../src/client/managing/connecting';
import { liveEvents } from '../src/client/useLiveEvents';

const KEY = 'shop-key-123456';
const SHOP: AskedConnector = {
  id: 'c1',
  name: 'Shop',
  presetId: null,
  host: 'mcp.shop.example',
  state: 'missing_env',
  signIn: 'key',
  key: { header: 'Authorization', variable: 'KEY_SHOP', label: 'Key or token' },
  waiting: true,
  noneRead: false,
};

const cards: ReactTestRenderer[] = [];
type Route = (body: unknown) => unknown;
let routes: Record<string, Route>;
const sent: { method: string; path: string; body: unknown }[] = [];
beforeEach(() => {
  routes = {};
  sent.length = 0;
  const body = {};
  vi.stubGlobal('document', {
    visibilityState: 'visible',
    body,
    activeElement: body,
  });
  vi.stubGlobal('fetch', async (path: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    const body: unknown = init?.body
      ? JSON.parse(String(init.body))
      : undefined;
    sent.push({ method, path, body });
    const route =
      routes[`${method} ${path.replace('/api', '').replace(/\?.*/, '')}`];
    if (!route)
      return Response.json({ error: `No ${method} ${path}` }, { status: 404 });
    return Response.json(route(body));
  });
});
afterEach(async () => {
  for (const card of cards.splice(0)) await act(async () => card.unmount());
  liveEvents.close();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const fake = (run?: Connecting['run']) => ({
  ...(run ? { run } : {}),
  signIn: vi.fn<Connecting['signIn']>(),
  connect: vi.fn<Connecting['connect']>(),
  cancel: vi.fn(),
});
/** What got the focus, the last one first. */
const focused: string[] = [];
const show = async (card: ReactNode, connecting: Connecting) => {
  let shown!: ReactTestRenderer;
  focused.length = 0;
  await act(async () => {
    shown = create(
      <ConnectingContext value={connecting}>
        <ConnectorsContext
          value={{ dotId: 'd1', threadId: 't1', chooseTools: () => undefined }}
        >
          {card}
        </ConnectorsContext>
      </ConnectingContext>,
      {
        createNodeMock: ({ props }) => ({
          focus: () =>
            focused.unshift((props as Record<string, string>)['aria-label']!),
        }),
      },
    );
  });
  cards.push(shown);
  return shown;
};
const wordsOf = (node: ReactTestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(wordsOf).join('');
const words = (card: ReactTestRenderer) =>
  card.toJSON() === null ? '' : wordsOf(card.root);
const button = (card: ReactTestRenderer, name: string) =>
  card.root.find(
    (node) =>
      (node.type === 'button' || node.type === 'a') &&
      wordsOf(node).trim() === name,
  );
const has = (card: ReactTestRenderer, name: string) =>
  card.root.findAll(
    (node) => node.type === 'button' && wordsOf(node).trim() === name,
  ).length > 0;
const type = (card: ReactTestRenderer, value: string, kind = 'password') =>
  act(async () =>
    card.root
      .find((node) => node.type === 'input' && node.props.type === kind)
      .props.onChange({ target: { value } }),
  );
const submit = (card: ReactTestRenderer) =>
  act(async () =>
    card.root
      .find((node) => node.type === 'form')
      .props.onSubmit({ preventDefault() {} }),
  );
const click = (card: ReactTestRenderer, name: string) =>
  act(async () => button(card, name).props.onClick());

describe('the yes that connects', () => {
  const offer = (connect: ConnectOffer) => ({
    what: 'add the connector “Shop”',
    rows: [],
    undo: true,
    connect,
  });
  const decide = vi.fn(async () => undefined);
  beforeEach(() => void decide.mockReset().mockResolvedValue(undefined));

  it('opens the sign-in in the same click', async () => {
    const connecting = fake();
    const card = await show(
      <ApprovalDecision
        id="a1"
        dotId="d1"
        onDecide={decide}
        change={offer({
          presetId: 'linear',
          host: 'mcp.linear.app',
          signIn: 'browser',
        })}
      />,
      connecting,
    );
    await click(card, 'Sign in to Linear');
    // The window only opens in the click itself, so nothing comes before this.
    const [ref, find] = connecting.signIn.mock.calls[0]!;
    expect(ref).toBe('a1');
    expect(decide).not.toHaveBeenCalled();
    routes['GET /dots/d1/asked/a1'] = () => ({ connector: SHOP });
    await act(async () => expect(await find()).toEqual(SHOP));
    expect(decide).toHaveBeenCalledWith('a1', 'approve', undefined, undefined);
  });

  it('takes the key, and does without one when the owner has none yet', async () => {
    const connecting = fake();
    const card = await show(
      <ApprovalDecision
        id="a1"
        dotId="d1"
        onDecide={decide}
        change={offer({
          presetId: null,
          host: SHOP.host,
          signIn: 'key',
          key: SHOP.key,
        })}
      />,
      connecting,
    );
    expect(words(card)).toContain('goes only to mcp.shop.example');
    expect(button(card, 'Connect').props.disabled).toBe(true);
    await type(card, ` ${KEY} `);
    expect(button(card, 'Connect').props.disabled).toBe(false);
    await click(card, 'Connect');
    expect(connecting.connect).toHaveBeenCalledWith(
      'a1',
      expect.any(Function),
      KEY,
    );
    // It does not stay in the field.
    expect(card.root.find((node) => node.type === 'input').props.value).toBe(
      '',
    );
    const later = await show(
      <ApprovalDecision
        id="a2"
        dotId="d1"
        onDecide={decide}
        change={offer({
          presetId: null,
          host: SHOP.host,
          signIn: 'key',
          key: SHOP.key,
        })}
      />,
      connecting,
    );
    await click(later, 'Add it, paste the key later');
    expect(decide).toHaveBeenCalledWith('a2', 'approve', undefined, undefined);
    expect(connecting.connect).toHaveBeenCalledTimes(1);
  });

  it('gives the buttons back when the yes did not arrive', async () => {
    const connecting = fake();
    const card = await show(
      <ApprovalDecision
        id="a1"
        dotId="d1"
        onDecide={decide.mockRejectedValue(new Error('It has expired.'))}
        change={offer({ presetId: 'deepwiki', host: 'x', signIn: 'none' })}
      />,
      connecting,
    );
    await click(card, 'Connect');
    await act(async () => {
      await expect(connecting.connect.mock.calls[0]![1]()).rejects.toThrow(
        'expired',
      );
    });
    expect(button(card, 'Connect').props.disabled).toBe(false);
  });

  it('stays a plain approval for every other change', async () => {
    const card = await show(
      <ApprovalDecision
        id="a1"
        dotId="d1"
        onDecide={decide}
        change={{ what: 'x', rows: [], undo: true }}
      />,
      fake(),
    );
    await click(card, 'Approve');
    expect(decide).toHaveBeenCalled();
  });

  it('waits for the Dot to make the connector, and not for ever', async () => {
    let looks = 0;
    routes['GET /dots/d1/asked/a1'] = () => ({
      connector: ++looks > 2 ? SHOP : null,
    });
    const wait = vi.fn(async () => undefined);
    expect(await afterApproval('d1', 'a1', wait)).toEqual(SHOP);
    expect(wait).toHaveBeenCalledTimes(2);
    routes['GET /dots/d1/asked/a1'] = () => ({ connector: null });
    await expect(afterApproval('d1', 'a1', wait)).rejects.toThrow(
      'not added it yet',
    );
  });
});

describe('what goes on after the click', () => {
  const start = async () => {
    let now!: Connecting;
    function Holder() {
      now = useConnecting();
      return null;
    }
    await show(<Holder />, fake());
    return () => now;
  };
  const connect = async (asked: AskedConnector, key?: string) => {
    const now = await start();
    await act(async () => now().connect('a1', async () => asked, key));
    await vi.waitFor(() => expect(now().run?.phase).not.toBe('starting'));
    return now().run;
  };

  it('saves the key and connects', async () => {
    routes['PATCH /connectors/c1'] = () => ({});
    routes['POST /connectors/c1/test'] = () => ({ state: 'connected' });
    expect(await connect(SHOP, KEY)).toEqual({
      ref: 'a1',
      connectorId: 'c1',
      phase: 'connected',
    });
    expect(sent[0]).toMatchObject({
      method: 'PATCH',
      body: { keys: { KEY_SHOP: KEY } },
    });
  });

  it('leaves a connector alone that is connected, so that no call breaks off', async () => {
    const run = await connect({ ...SHOP, state: 'connected' });
    expect(run).toEqual({ ref: 'a1', connectorId: 'c1', phase: 'connected' });
    expect(sent).toEqual([]);
  });

  it('goes from a key back to the sign-in', async () => {
    const popup = { closed: false, close: vi.fn(), location: { href: '' } };
    vi.stubGlobal('window', {
      open: () => popup,
      location: { origin: 'http://localhost' },
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
    routes['GET /connectors/c1'] = () => ({
      headers: {
        'X-Team': { literal: 'a' },
        authorization: { env: 'KEY_SHOP', set: true },
      },
    });
    routes['PATCH /connectors/c1'] = () => ({});
    const now = await start();
    await act(async () => now().signIn('a1', async () => SHOP));
    await vi.waitFor(() =>
      expect(sent.find(({ method }) => method === 'PATCH')?.body).toEqual({
        auth: 'oauth',
        headers: { 'X-Team': { literal: 'a' } },
      }),
    );
  });

  it.each([
    // It is connected already: no second sign-in.
    ['connected', []],
    ['needs_auth', ['POST /api/connectors/c1/authorize']],
  ] as const)(
    'breaks off no call when it was %s before the sign-in',
    async (state, first) => {
      const popup = { closed: false, close: vi.fn() };
      vi.stubGlobal('window', { open: () => popup });
      routes['POST /connectors/c1/authorize'] = () => ({ authorized: true });
      routes['POST /connectors/c1/test'] = () => ({ state: 'connected' });
      routes['GET /connectors/c1'] = () => ({ status: { state: 'connected' } });
      const now = await start();
      const asked = { ...SHOP, signIn: 'browser' as const, state };
      await act(async () => now().signIn('a1', async () => asked));
      await vi.waitFor(() =>
        expect(now().run).toEqual({
          ref: 'a1',
          connectorId: 'c1',
          phase: 'connected',
        }),
      );
      expect(popup.close).toHaveBeenCalled();
      expect(sent.map(({ method, path }) => `${method} ${path}`)).toEqual([
        ...first,
        'POST /api/connectors/c1/test',
        'GET /api/connectors/c1',
      ]);
    },
  );

  it('gives a server that had no key one, and keeps its other headers', async () => {
    routes['GET /connectors/c1'] = () => ({
      headers: {
        'X-Team': { literal: 'a' },
        'X-Old': { env: 'OLD', set: true },
      },
    });
    routes['PATCH /connectors/c1'] = () => ({});
    routes['POST /connectors/c1/test'] = () => ({ state: 'connected' });
    await connect({ ...SHOP, signIn: 'none' }, KEY);
    expect(sent.find(({ method }) => method === 'PATCH')!.body).toEqual({
      auth: 'token',
      headers: {
        'X-Team': { literal: 'a' },
        'X-Old': { env: 'OLD' },
        Authorization: { env: 'KEY_SHOP' },
      },
      keys: { KEY_SHOP: KEY },
    });
  });

  it.each([
    [
      { state: 'error', refused: true, error: 'It asks for a key.' },
      KEY,
      'did not accept this key',
    ],
    [
      { state: 'error', error: 'It did not answer.' },
      undefined,
      'did not answer',
    ],
    // The card itself says what to do.
    [
      { state: 'error', refused: true, error: 'It asks for a key.' },
      undefined,
      undefined,
    ],
    [
      { state: 'missing_env', error: 'GITHUB_TOKEN is not set.' },
      undefined,
      undefined,
    ],
  ])('says what went wrong: %j', async (status, key, message) => {
    routes['PATCH /connectors/c1'] = () => ({});
    routes['POST /connectors/c1/test'] = () => status;
    const run = await connect(SHOP, key);
    expect(run!.phase).toBe('failed');
    if (message) expect(run!.message).toContain(message);
    else expect(run!.message).toBeUndefined();
  });
});

describe('the card under the reply', () => {
  const card = (asked: Partial<AskedConnector> | null, connecting = fake()) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    routes['GET /dots/d1/connectors/c1'] = () => ({
      connector: asked && { ...SHOP, ...asked },
    });
    return show(<ConnectCard id="c1" name="Shop" />, connecting);
  };
  const looks = () =>
    sent.filter(({ path }) => path.endsWith('/connectors/c1?threadId=t1'))
      .length;

  it.each([
    [{ state: 'needs_auth', signIn: 'browser' }, 'Sign in', 'Sign in, and'],
    [{ state: 'missing_env' }, 'Connect', 'Paste its key'],
    [{ state: 'error', refused: true }, 'Connect', 'Paste it again'],
    [
      { state: 'error', refused: true, signIn: 'none' },
      'Sign in',
      'wants to know who you are',
    ],
    [{ state: 'connecting' }, undefined, 'Connecting'],
    [{ state: 'error', error: 'It said no.' }, 'Open it', 'It said no.'],
    [{ state: 'connected' }, undefined, 'It is connected'],
    [
      { state: 'connected', waiting: false, noneRead: true },
      'Choose tools',
      'only read',
    ],
    // Nothing left to do: it went on, it lost the connection later, or it is deleted.
    [{ state: 'connected', waiting: false }, null, ''],
    [{ state: 'needs_auth', waiting: false }, null, ''],
    [null, null, ''],
  ] as const)('says what is left to do: %j', async (asked, name, text) => {
    const shown = await card(asked as Partial<AskedConnector> | null);
    expect(words(shown)).toContain(text);
    if (name === null) expect(shown.toJSON()).toBeNull();
    else if (name) expect(button(shown, name)).toBeDefined();
    await act(async () => void vi.advanceTimersByTime(4000));
    // It looks again only as long as there is something to wait for.
    expect(looks()).toBe(asked && !('waiting' in asked) ? 2 : 1);
  });

  it('names an unknown server by its host, and lends it no logo', async () => {
    const shown = await card({ state: 'needs_auth', signIn: 'browser' });
    expect(words(shown)).toContain('mcp.shop.example');
    const logo = shown.root.findByType(ConnectorLogo);
    expect(logo.props).toEqual({ presetId: null, size: 32 });
    const known = await card({
      state: 'needs_auth',
      signIn: 'browser',
      presetId: 'linear',
      host: 'mcp.linear.app',
    });
    expect(words(known)).not.toContain('mcp.linear.app');
  });

  it.each([
    [null, true],
    ['linear', true],
    // It has no sign-in in the browser.
    ['github', false],
  ])(
    'after a refused key also offers the sign-in, if there can be one: %s',
    async (presetId, there) => {
      const connecting = fake();
      const shown = await card(
        { state: 'error', refused: true, presetId },
        connecting,
      );
      expect(has(shown, 'Connect')).toBe(true);
      expect(has(shown, 'Sign in instead')).toBe(there);
      if (!there) return;
      await click(shown, 'Sign in instead');
      expect(connecting.signIn).toHaveBeenCalled();
    },
  );

  it('can be left while it connects', async () => {
    const connecting = fake({
      ref: 'c1',
      connectorId: 'c1',
      phase: 'starting',
    });
    const shown = await card({ state: 'connecting' }, connecting);
    await click(shown, 'Cancel');
    expect(connecting.cancel).toHaveBeenCalled();
  });

  it('puts the cursor in the field that a click opened', async () => {
    const shown = await card({ state: 'needs_auth', signIn: 'browser' });
    await click(shown, 'Use a key instead');
    const field = shown.root.find((node) => node.type === 'input');
    expect(field.props.autoFocus).toBe(true);
  });

  it('signs in, or takes a key, right there', async () => {
    const connecting = fake();
    const shown = await card(
      { state: 'error', refused: true, signIn: 'none' },
      connecting,
    );
    await click(shown, 'Sign in');
    expect(connecting.signIn).toHaveBeenCalledWith('c1', expect.any(Function));
    expect(await connecting.signIn.mock.calls[0]![1]()).toMatchObject({
      id: 'c1',
    });
    await click(shown, 'Use a key instead');
    await type(shown, KEY);
    await submit(shown);
    expect(connecting.connect).toHaveBeenCalledWith(
      'c1',
      expect.any(Function),
      KEY,
    );
  });

  it('offers the key by itself when the sign-in cannot work', async () => {
    const shown = await card(
      { state: 'needs_auth', signIn: 'browser' },
      fake({
        ref: 'a1',
        connectorId: 'c1',
        phase: 'failed',
        message: 'No sign-in here.',
        tryKey: true,
      }),
    );
    expect(words(shown)).toContain('No sign-in here.');
    expect(has(shown, 'Connect')).toBe(true);
  });

  it('has no key for a service that only has a sign-in', async () => {
    const shown = await card({
      state: 'needs_auth',
      signIn: 'browser',
      key: undefined,
    });
    expect(has(shown, 'Use a key instead')).toBe(false);
  });

  it('shows a sign-in that goes on, with a way out', async () => {
    const connecting = fake({
      ref: 'a1',
      connectorId: 'c1',
      phase: 'waiting',
      link: 'https://service.example/sign-in',
      blocked: true,
    });
    const shown = await card(
      { state: 'needs_auth', signIn: 'browser' },
      connecting,
    );
    expect(words(shown)).toContain('did not open the window');
    expect(button(shown, 'Open the sign-in page').props.href).toContain(
      'service.example',
    );
    expect(has(shown, 'Sign in')).toBe(false);
    await click(shown, 'Cancel');
    expect(connecting.cancel).toHaveBeenCalled();
  });
});

/** Something was changed, here or on another screen. */
const changed = () =>
  act(async () =>
    liveEvents.receive({ event: 'workspace.changed', data: '{}' }),
  );

describe('the card to choose on', () => {
  const CARD = callRef('x1', 'one');
  const ASKED = `GET /dots/d1/asked/${encodeURIComponent(CARD)}`;
  const open = async (
    connecting = fake(),
    props: Partial<Parameters<typeof ChooseCard>[0]> = {},
  ) => {
    routes[ASKED] ??= () => ({ connector: null });
    return show(<ChooseCard card={CARD} {...props} />, connecting);
  };
  const chosen = async (find: FindConnector) => {
    routes['POST /dots/d1/connect'] = () => ({ connector: SHOP });
    await act(async () => expect(await find()).toEqual(SHOP));
    return sent.find(({ method }) => method === 'POST')!.body;
  };

  it('opens the sign-in of a service in one click', async () => {
    const connecting = fake();
    const shown = await open(connecting);
    await click(shown, 'Linear');
    const [ref, find] = connecting.signIn.mock.calls[0]!;
    expect(ref).toBe(CARD);
    expect(await chosen(find)).toEqual({
      threadId: 't1',
      card: CARD,
      preset: 'linear',
    });
  });

  it('asks for a key only when the service has none yet', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const connecting = fake();
    const shown = await open(connecting);
    await click(shown, 'GitHub');
    const [, find, key] = connecting.connect.mock.calls[0]!;
    expect(key).toBeUndefined();
    expect(await chosen(find)).toEqual({
      threadId: 't1',
      card: CARD,
      preset: 'github',
    });
    expect(words(shown)).toContain('Paste its key');
    // The tile is gone, and the field has the cursor.
    const field = shown.root.find((node) => node.type === 'input');
    expect(field.props.autoFocus).toBe(true);
    expect(focused[0]).toBe('Connect Shop');
  });

  it.each([
    ['mcp.shop.example/mcp', 'https://mcp.shop.example/mcp'],
    ['http://127.0.0.1:4000/mcp', 'http://127.0.0.1:4000/mcp'],
  ])('takes the address of a server: %s', async (typed, url) => {
    const connecting = fake();
    const shown = await open(connecting);
    await click(shown, 'Your own server');
    await type(shown, typed, 'text');
    await submit(shown);
    expect(await chosen(connecting.connect.mock.calls[0]![1])).toMatchObject({
      url,
    });
  });

  it('finds services, and says which ones need the Store', async () => {
    const shown = await open(fake(), { service: 'linear' });
    expect(has(shown, 'Linear')).toBe(true);
    expect(has(shown, 'Notion')).toBe(false);
    await type(shown, 'gmail', 'search');
    expect(words(shown)).toContain('Gmail needs some setup by hand.');
    await type(shown, 'zzz', 'search');
    expect(words(shown)).toContain('No service here has that name');
    // A word that finds nothing does not empty the card.
    expect(has(await open(fake(), { service: 'zzz' }), 'Notion')).toBe(true);
  });

  it('becomes the card of what was chosen, also after a reload', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    routes[ASKED] = () => ({ connector: SHOP });
    routes['GET /dots/d1/connectors/c1'] = () => ({ connector: SHOP });
    const shown = await open();
    expect(words(shown)).toContain('Paste its key');
    // Nothing takes the cursor away from the owner before they click.
    expect(focused).toEqual([]);
    await click(shown, 'Choose another');
    expect(has(shown, 'Notion')).toBe(true);
    expect(focused).toEqual(['Connect a service']);
    // What they chose before still stands on the server.
    await changed();
    expect(has(shown, 'Notion')).toBe(true);
  });

  it('lets the owner choose again when what they chose was deleted', async () => {
    routes[ASKED] = () => ({ connector: SHOP });
    routes['GET /dots/d1/connectors/c1'] = () => {
      routes[ASKED] = () => ({ connector: null });
      return { connector: null };
    };
    const shown = await open();
    await vi.waitFor(() => expect(has(shown, 'Notion')).toBe(true));
  });

  it('follows a choice on another screen', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const shown = await open();
    expect(has(shown, 'Notion')).toBe(true);
    const done = { ...SHOP, state: 'connected' as const, waiting: false };
    routes[ASKED] = () => ({ connector: done });
    await changed();
    expect(shown.toJSON()).toBeNull();
  });

  it('is folded once the owner wrote something else', async () => {
    const shown = await open(fake(), { old: true });
    expect(has(shown, 'Notion')).toBe(false);
    await click(shown, 'Choose');
    expect(has(shown, 'Notion')).toBe(true);
  });

  it('stands under the reply', () => {
    const messages = [
      { id: 'u', role: 'user', content: 'Connect something' },
      {
        id: 'a',
        role: 'assistant',
        content: '',
        toolCalls: [
          {
            id: 'x1',
            type: 'function',
            function: { name: ADD_CONNECTOR, arguments: '{}' },
          },
        ],
      },
      {
        id: 't',
        role: 'tool',
        toolCallId: 'x1',
        content: '{"status":"choose","service":"crm","card":"one"}',
      },
      { id: 'b', role: 'assistant', content: 'Choose on the card.' },
    ] as Parameters<typeof buildTranscriptItems>[0];
    const item = { kind: 'choose', card: CARD, service: 'crm' };
    expect(buildTranscriptItems(messages, []).at(-1)).toMatchObject(item);
    expect(buildTranscriptItems(messages, []).at(-1)).not.toHaveProperty('old');
    const later = buildTranscriptItems(
      [...messages, { id: 'v', role: 'user', content: 'Never mind' }],
      [],
    );
    expect(later.find(({ kind }) => kind === 'choose')).toMatchObject({
      ...item,
      old: true,
    });
    // The note that it is connected is not a word of the owner.
    const went = buildTranscriptItems(
      [
        ...messages,
        {
          id: 'v',
          role: 'user',
          content: 'Connected',
          metadata: { source: 'connector' },
        } as never,
      ],
      [],
    );
    expect(went.find(({ kind }) => kind === 'choose')).not.toHaveProperty(
      'old',
    );
  });
});

describe('the request in the Inbox', () => {
  const approval = {
    id: 'a1',
    threadId: 't9',
    change: { what: 'x', rows: [], undo: true, connect: { signIn: 'key' } },
  } as unknown as Approval;
  const news = async (run: Connecting['run']) => {
    const onOpenThread = vi.fn();
    let setAll!: (approvals: Approval[]) => void;
    function Page() {
      const [approvals, set] = useState([approval]);
      setAll = set;
      return <ConnectNews approvals={approvals} onOpenThread={onOpenThread} />;
    }
    const shown = await show(<Page />, fake(run));
    // As long as the request is on the page, its own card tells.
    expect(shown.toJSON()).toBeNull();
    await act(async () => setAll([]));
    return { shown, onOpenThread };
  };

  it.each([
    [
      { phase: 'failed', message: 'The service did not accept this key.' },
      'did not accept',
    ],
    [{ phase: 'failed' }, 'It is not connected yet'],
    [{ phase: 'waiting', blocked: true }, 'did not open the window'],
  ] as const)('says what is left after the yes: %j', async (run, text) => {
    const { shown, onOpenThread } = await news({ ref: 'a1', ...run });
    expect(words(shown)).toContain(text);
    await click(shown, 'Open conversation');
    expect(onOpenThread).toHaveBeenCalledWith('t9');
  });

  it.each([
    { ref: 'a1', phase: 'connected' },
    { ref: 'c1', phase: 'failed' },
  ] as const)(
    'says nothing when all is done, or for the card of a chat: %j',
    async (run) => {
      const { shown } = await news(run);
      expect(shown.toJSON()).toBeNull();
    },
  );
});
