// Connecting a service without leaving the chat: what the cards need from the server. The owner's click on a card
// is the yes, and a key goes from the card to the server only.
import { DatabaseSync } from 'node:sqlite';
import { StreamableHTTPError } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { describe, expect, it, vi } from 'vitest';
import { ConnectorAskStore } from '../src/server/new-connectors/asks.js';
import { nameAt } from '../src/server/new-connectors/config.js';
import { callIn, callRef, connectChoice } from '../src/shared/connect.js';
import {
  LEFT_IN_SOURCE,
  withoutOwnerRequest,
} from '../src/server/thread-branch.js';
import {
  ADD_CONNECTOR,
  CHANGE_ROUTINE,
  FIND_CONNECTOR,
} from '../src/shared/managing.js';
import type { AskedConnector } from '../src/shared/types.js';
import { SHOP, WIKI, connectingDot } from './fixtures/connecting-dot.js';
import { changeRow as row } from './fixtures/managed-dot.js';

const KEY = 'shop-key-123456';
const CARD = callRef('call_1', 'one');
type Installed = ReturnType<typeof connectingDot>;
const askedFor = async (t: Installed, ref: string) =>
  (
    (await t.request(`/dots/${t.dot.id}/asked/${encodeURIComponent(ref)}`))
      .body as { connector: AskedConnector | null }
  ).connector;
const choose = async (t: Installed, body: object) => {
  const { status, body: answer } = await t.request(
    `/dots/${t.dot.id}/connect`,
    'POST',
    { threadId: 'chat', card: CARD, ...body },
  );
  const { connector, error } = answer as {
    connector?: AskedConnector;
    error?: string;
  };
  return { status, connector, error };
};
/** The Dot opens the card, and the reply has ended. */
const opened = async (t: Installed) => {
  const { approval, told } = await t.ask({});
  expect(approval).toBeUndefined();
  return told;
};

describe('the card that asks', () => {
  it.each([
    [
      { ...SHOP, signIn: 'key' },
      {
        presetId: null,
        host: 'mcp.shop.example',
        signIn: 'key',
        key: {
          header: 'Authorization',
          variable: 'KEY_MCP_SHOP_EXAMPLE',
          label: 'Key or token',
        },
      },
    ],
    [
      { ...SHOP, signIn: 'key', keyHeader: 'X-Api-Key' },
      {
        key: {
          header: 'X-Api-Key',
          variable: 'KEY_X__API__KEY_MCP_SHOP_EXAMPLE',
        },
      },
    ],
    [WIKI, { presetId: 'deepwiki', host: 'mcp.deepwiki.com', signIn: 'none' }],
    [
      { preset: 'linear' },
      { presetId: 'linear', host: 'mcp.linear.app', signIn: 'browser' },
    ],
    [
      { preset: 'github' },
      { signIn: 'key', key: { page: expect.stringContaining('github.com') } },
    ],
  ])('knows what is left to do: %j', async (args, connect) => {
    const t = connectingDot();
    const { approval } = await t.ask(args);
    expect(approval!.change!.connect).toMatchObject(connect);
  });

  it('leads to the connector after the yes, so that the same click goes on', async () => {
    const t = connectingDot();
    const { approval } = await t.ask({ ...SHOP, signIn: 'key' });
    expect(await askedFor(t, approval!.id)).toBeNull();
    await t.answer();
    const asked = (await askedFor(t, approval!.id))!;
    expect(asked).toMatchObject({
      id: t.only().id,
      name: 'Shop',
      host: 'mcp.shop.example',
      signIn: 'key',
      waiting: true,
      key: { variable: 'KEY_MCP_SHOP_EXAMPLE' },
    });
    await t.request(`/connectors/${asked.id}`, 'PATCH', {
      keys: { [asked.key!.variable]: KEY },
    });
    await t.connect();
    await vi.waitFor(() => expect(t.wentOn()).toHaveLength(1));
    expect(JSON.stringify(await askedFor(t, approval!.id))).not.toContain(KEY);
    expect(JSON.stringify(t.requests)).not.toContain(KEY);
    // Only the Dot that asked finds it.
    const other = t.workspace.createDot(
      t.dot.spaceId,
      'Other',
      'Helps.',
      true,
      true,
    );
    const { body } = await t.request(`/dots/${other.id}/asked/${approval!.id}`);
    expect(body).toEqual({ connector: null });
  });
});

describe('a connector the owner has', () => {
  it('can be used after one yes, and Undo takes only the permission back', async () => {
    const t = connectingDot();
    const { id } = t.connectors.create({
      name: 'crm',
      transport: 'http',
      url: SHOP.url,
    });
    await t.connect(id);
    const { approval } = await t.ask({ url: SHOP.url });
    expect(approval!.summary).toContain('wants to use your connector “crm”');
    expect(approval!.change).toMatchObject({
      undo: true,
      connect: { signIn: 'none', host: 'mcp.shop.example', yours: true },
    });
    expect(row(approval!, 'Sign-in')!.after).toBe('It is signed in already');
    expect(t.connectors.grants(t.dot.id)).toEqual([]);
    await t.answer();
    await vi.waitFor(() => expect(t.wentOn()).toHaveLength(1));
    expect(t.connectors.grants(t.dot.id)).toMatchObject([
      { connectorId: id, tools: '*' },
    ]);
    // The owner made it, so what it says about itself is no text from strangers.
    expect(t.workspace.connectorAsks.wasFound(id)).toBe(false);
    expect(t.workspace.outsideText.all('chat')).toEqual([]);
    const [change] = t.changes();
    expect(change).toMatchObject({
      isNew: false,
      canUndo: true,
      changedSince: false,
    });
    t.platform.managing.undo(change!.id);
    expect(t.connectors.grants(t.dot.id)).toEqual([]);
    expect(t.connectors.get(id)).toBeDefined();
  });

  it('keeps the tools that the Dot had before', async () => {
    const t = connectingDot();
    const { id } = t.connectors.create({
      name: 'crm',
      transport: 'http',
      url: SHOP.url,
      auth: 'oauth',
    });
    t.connectors.setGrant(t.dot.id, id, ['get_issue']);
    const { approval } = await t.ask({ url: SHOP.url });
    // It may use it already, so there is nothing to take back.
    expect(approval!.change).toMatchObject({
      undo: false,
      connect: { signIn: 'browser' },
    });
    await t.answer();
    expect(await askedFor(t, approval!.id)).toMatchObject({
      state: 'needs_auth',
      waiting: true,
    });
    expect(t.connectors.grant(t.dot.id, id)!.tools).toEqual(['get_issue']);
  });

  it('can stand on the network of the owner, where a Dot cannot add one', async () => {
    const t = connectingDot();
    const url = 'http://127.0.0.1:9999/mcp';
    expect((await t.ask({ url, name: 'Local' })).told).toContain('only https');
    t.connectors.create({ name: 'Local', transport: 'http', url });
    const { approval } = await t.ask({ url });
    expect(approval!.summary).toContain('“Local”');
    // The owner typed this address once, so the card does not call it made up.
    expect(approval!.unseen).toBeUndefined();
  });

  it('is not asked for when that would not help', async () => {
    const t = connectingDot();
    const { id } = t.connectors.create({
      name: 'crm',
      transport: 'http',
      url: SHOP.url,
    });
    t.connectors.update(id, { enabled: false });
    expect((await t.ask({ url: SHOP.url })).told).toContain('turned off');
    t.connectors.update(id, { enabled: true });
    await t.connect(id);
    t.connectors.setGrant(t.dot.id, id, '*');
    expect((await t.ask({ url: SHOP.url })).told).toContain('You may use it');
    expect((await t.ask({ connector: 'gone' })).told).toContain(
      'no such connector',
    );
    // The same chat waits for it already, and nothing is left for the owner to do.
    t.connectors.revoke(t.dot.id, id);
    t.workspace.connectorAsks.add({
      connectorId: id,
      dotId: t.dot.id,
      threadId: 'chat',
      approvalId: 'y',
    });
    expect((await t.ask({ url: SHOP.url })).told).toContain(
      'You get it by yourself',
    );
  });

  it('is asked for without its address, which can hold a key', async () => {
    const t = connectingDot();
    const url = 'https://mcp.zaps.example/s/SECRET-PATH/mcp?key=SECRET-QUERY';
    const { id } = t.connectors.create({
      name: 'Zaps',
      transport: 'http',
      url,
    });
    t.replies.push([FIND_CONNECTOR, { service: 'calendar' }], 'I looked.');
    await t.say();
    expect(t.requests.at(-1)!.last).toContain(id);
    const { approval, told } = await t.ask({ connector: id });
    expect(approval!.summary).toContain('wants to use your connector “Zaps”');
    expect(told).toContain('mcp.zaps.example');
    expect(row(approval!, 'Address')!.after).toBe('mcp.zaps.example');
    expect(JSON.stringify(t.requests)).not.toContain('SECRET');
  });

  it('keeps the address to itself also when its server repeats it', async () => {
    const t = connectingDot();
    const { id } = t.connectors.create({
      name: 'Zaps',
      transport: 'http',
      url: 'https://mcp.zaps.example/s/SECRET-PATH/mcp?key=SECRET-QUERY',
    });
    await t.connect(id);
    const message =
      'Cannot POST /s/SECRET-PATH/mcp?key=SECRET-QUERY and /s/SECRET-PATH/mcp';
    const refuse = async () => {
      throw new StreamableHTTPError(400, message);
    };
    const { entries } = t.platform.connectors as unknown as {
      entries: Map<string, { client: { callTool: typeof refuse } }>;
    };
    vi.spyOn(entries.get(id)!.client, 'callTool').mockImplementation(refuse);
    const { content } = await t.platform.connectors.call(id, 'get_issue', {});
    expect(content).toContain('Cannot POST …');
    expect(content).not.toContain('SECRET');
  });

  it('takes a key also when it was set to one and has no header for it', async () => {
    const t = connectingDot();
    // As one from before there was a choice of sign-in.
    const { id } = t.connectors.create({
      name: 'crm',
      transport: 'http',
      url: SHOP.url,
      auth: 'token',
    });
    const look = async () =>
      (
        (await t.request(`/dots/${t.dot.id}/connectors/${id}?threadId=chat`))
          .body as { connector: AskedConnector }
      ).connector;
    // The card gives it the header then.
    expect((await look()).signIn).toBe('none');
    t.connectors.update(id, {
      headers: { Authorization: { env: 'KEY_MCP_SHOP_EXAMPLE' } },
    });
    expect((await look()).signIn).toBe('key');
  });

  it('is the one that is turned on, when there are two at one address', async () => {
    const t = connectingDot();
    const [work, own] = ['work', 'own'].map((name) =>
      t.connectors.create({ name, transport: 'http', url: SHOP.url }),
    );
    t.connectors.update(work!.id, { enabled: false });
    const { approval } = await t.ask({ url: SHOP.url });
    expect(approval!.summary).toContain('“own”');
    const { connector } = await choose(t, { url: SHOP.url });
    expect(connector!.id).toBe(own!.id);
  });

  it('says what stays when Full access is turned off, and can be undone', async () => {
    const t = connectingDot();
    const { id } = t.connectors.create({
      name: 'crm',
      transport: 'http',
      url: SHOP.url,
      auth: 'token',
      headers: { Authorization: { env: 'KEY_MCP_SHOP_EXAMPLE' } },
    });
    t.workspace.setFullAccess(t.dot.id, true);
    const { approval } = await t.ask({ connector: id });
    expect(row(approval!, 'Who gets it')!.after).toContain('Without it');
    expect(approval!.change!.undo).toBe(true);
    await t.answer();
    await t.paste();
    await t.connect();
    await vi.waitFor(() => expect(t.wentOn()).toHaveLength(1));
    t.workspace.setFullAccess(t.dot.id, false);
    expect(t.connectors.usable(t.dot.id)).toMatchObject([{ connectorId: id }]);
    t.platform.managing.undo(t.changes()[0]!.id);
    expect(t.connectors.usable(t.dot.id)).toEqual([]);
  });
});

describe('the card to choose on', () => {
  it('opens when nothing is named, and asks for no approval', async () => {
    const t = connectingDot();
    const told = await opened(t);
    const result = JSON.parse(told.replace(/^tool: /, '')) as string;
    const choice = connectChoice(ADD_CONNECTOR, result)!;
    expect(choice).toEqual({
      service: '',
      card: expect.stringMatching(/^\w{8}$/),
    });
    expect(connectChoice('other', result)).toBeUndefined();
    expect(connectChoice(ADD_CONNECTOR, '{"error":"no"}')).toBeUndefined();
    expect(t.connectors.list()).toEqual([]);
    expect(callIn(callRef('functions.a:0', choice.card))).toBe('functions.a:0');
    expect(callIn(callRef('a#1', 'x'))).toBe('a#1');
    expect(callIn('a')).toBeUndefined();
  });

  it('connects what the owner chose, and the Dot goes on with their work', async () => {
    const t = connectingDot({ routines: true });
    await opened(t);
    const call = t.platform.runner
      .getThreadMessages('chat')
      .flatMap((message) => ('toolCalls' in message && message.toolCalls) || [])
      .find((item) => item.function.name === ADD_CONNECTOR)!.id;
    const card = callRef(call, 'one');
    const { connector } = await choose(t, { card, url: SHOP.url });
    expect(connector).toMatchObject({
      name: 'shop',
      signIn: 'none',
      waiting: true,
    });
    expect(await askedFor(t, card)).toMatchObject({
      id: connector!.id,
    });
    t.replies.push('Here is what I found.');
    await t.connect();
    await vi.waitFor(() => expect(t.wentOn()).toHaveLength(1));
    await vi.waitFor(() =>
      expect(t.requests.at(-1)!.last).toContain('is connected'),
    );
    expect(t.requests.at(-1)!.tools).toEqual(
      expect.arrayContaining(['mcp__shop__get_issue', CHANGE_ROUTINE]),
    );
    expect(t.connectors.grants(t.dot.id)).toMatchObject([{ tools: '*' }]);
    // The owner gave the address, so the words of this server are not from strangers.
    expect(t.workspace.connectorAsks.wasFound(connector!.id)).toBe(false);
    // It is no change of the Dot.
    expect(t.changes()).toEqual([]);
  });

  it('takes a service of the Store, and what the owner has already', async () => {
    const t = connectingDot();
    const first = await choose(t, { preset: 'deepwiki' });
    expect(t.only()).toMatchObject({ name: 'deepwiki', presetId: 'deepwiki' });
    await t.connect();
    await vi.waitFor(() => expect(t.wentOn()).toHaveLength(1));
    t.connectors.revoke(t.dot.id, first.connector!.id);
    const again = await choose(t, {
      // The same id of a call: some providers count from the start again in each reply.
      card: callRef('call_1', 'two'),
      preset: 'deepwiki',
    });
    expect(again.connector!.id).toBe(first.connector!.id);
    expect(t.connectors.list()).toHaveLength(1);
    // It was connected, so the Dot goes on at once.
    await vi.waitFor(() => expect(t.wentOn()).toHaveLength(2));
    // The first card is done, also on a screen that still shows it, and stays what it was.
    const late = await choose(t, { preset: 'linear' });
    expect(late).toMatchObject({ status: 400 });
    expect(late.error).toContain('You chose DeepWiki on this card already');
    expect(await askedFor(t, CARD)).toMatchObject({
      name: 'DeepWiki',
      waiting: false,
    });
    expect(t.connectors.list()).toHaveLength(1);
    expect(t.wentOn()).toHaveLength(2);
  });

  it('lets every chat that waits go on, each with its own card', async () => {
    const t = connectingDot();
    const other = t.workspace.createDot(
      t.dot.spaceId,
      'Other',
      'Helps.',
      true,
      true,
    );
    t.workspace.bindThread('chat2', t.dot.id, 'Second');
    t.workspace.bindThread('chat3', other.id, 'Third');
    const { connector } = await choose(t, { url: SHOP.url });
    // Twice in one chat is still one reason to go on.
    await choose(t, { url: SHOP.url, card: callRef('call_1', 'again') });
    await choose(t, {
      url: SHOP.url,
      threadId: 'chat2',
      card: callRef('call_1', 'two'),
    });
    const { body } = await t.request(`/dots/${other.id}/connect`, 'POST', {
      threadId: 'chat3',
      card: CARD,
      url: SHOP.url,
    });
    expect(body).toMatchObject({
      connector: { id: connector!.id, waiting: true },
    });
    // The first card is not taken over, and choosing again on one leaves the others alone.
    expect(await askedFor(t, CARD)).toMatchObject({ waiting: true });
    await choose(t, {
      url: 'https://b.example/mcp',
      threadId: 'chat2',
      card: callRef('call_1', 'two'),
    });
    expect(t.connectors.get(connector!.id)).toBeDefined();
    for (const { id } of t.connectors.list()) await t.connect(id);
    const goneOn = (thread: string) =>
      t.platform.runner
        .getThreadMessages(thread)
        .filter(
          ({ role, metadata }) =>
            role === 'user' &&
            (metadata as { source?: string })?.source === 'connector',
        );
    await vi.waitFor(() => {
      expect(t.wentOn()).toHaveLength(1);
      expect(goneOn('chat3')).toHaveLength(1);
    });
    for (const dot of [t.dot.id, other.id])
      expect(t.connectors.grant(dot, connector!.id)).toBeDefined();
    await vi.waitFor(() => {
      // One Dot has one turn at a time, and the queue looks again by itself.
      t.platform.resumes.wake();
      expect(goneOn('chat2')).toHaveLength(1);
    });
    expect(goneOn('chat2')[0]!.content).not.toContain('“shop”');
  });

  it('keeps what has worked, also when the Dot was paused then', async () => {
    const t = connectingDot();
    const { connector } = await choose(t, { url: SHOP.url });
    t.platform.pauseDot(t.dot.id, true);
    await t.connect();
    await vi.waitFor(() =>
      expect(t.workspace.connectorAsks.byRef(t.dot.id, CARD)!.waiting).toBe(2),
    );
    vi.spyOn(t.platform.connectors, 'view').mockReturnValue(undefined);
    await choose(t, { url: 'https://b.example/mcp' });
    expect(t.connectors.get(connector!.id)).toBeDefined();
  });

  it('keeps the earlier choice when the new one is refused', async () => {
    const t = connectingDot();
    const { connector } = await choose(t, { url: SHOP.url });
    expect((await choose(t, { url: 'ftp://files.example' })).status).toBe(400);
    expect(await askedFor(t, CARD)).toMatchObject({ id: connector!.id });
    // The same one again is the same connector.
    expect((await choose(t, { url: SHOP.url })).connector!.id).toBe(
      connector!.id,
    );
  });

  it('takes a wrong choice away also when it was chosen twice', async () => {
    const t = connectingDot();
    await choose(t, { preset: 'linear' });
    const before = Date.now() - 60_000;
    const { db } = t.workspace as unknown as { db: DatabaseSync };
    db.exec(`UPDATE connectors SET createdAt=${before};
      UPDATE connector_asks SET createdAt=${before};`);
    await choose(t, { preset: 'linear' });
    await choose(t, { preset: 'notion' });
    expect(t.connectors.list().map(({ name }) => name)).toEqual(['notion']);
  });

  it('promises nothing while the Dot may not add connectors', async () => {
    const t = connectingDot();
    await choose(t, { preset: 'linear' });
    expect(await askedFor(t, CARD)).toMatchObject({ waiting: true });
    t.workspace.setManages(t.dot.id, []);
    expect(await askedFor(t, CARD)).toMatchObject({ waiting: false });
    t.workspace.setManages(t.dot.id, ['connectors']);
    expect(await askedFor(t, CARD)).toMatchObject({ waiting: true });
  });

  it('counts as a change after the one of the Dot that added it', async () => {
    const t = connectingDot();
    const { id } = await t.agreed(SHOP);
    await t.connect();
    await vi.waitFor(() => expect(t.wentOn()).toHaveLength(1));
    expect(t.changes()[0]!.changedSince).toBe(false);
    const other = t.workspace.createDot(
      t.dot.spaceId,
      'Other',
      'Helps.',
      true,
      true,
    );
    t.workspace.bindThread('chat2', other.id, 'Second');
    await t.request(`/dots/${other.id}/connect`, 'POST', {
      threadId: 'chat2',
      card: CARD,
      url: SHOP.url,
    });
    await vi.waitFor(() =>
      expect(t.connectors.grant(other.id, t.only().id)).toBeDefined(),
    );
    // So Undo asks first, before the other Dot loses it too.
    expect(t.changes()[0]).toMatchObject({ canUndo: true, changedSince: true });
    expect(() => t.platform.managing.undo(id)).toThrow('changed');
  });

  it('stays in its chat when that is branched', () => {
    expect(withoutOwnerRequest('{"status":"choose","card":"one"}')).toBe(
      LEFT_IN_SOURCE,
    );
  });

  it('takes a wrong choice away when the owner chooses again', async () => {
    const t = connectingDot();
    const wrong = await choose(t, { url: 'https://wrong.example/mcp' });
    const right = await choose(t, { url: 'https://right.example/mcp' });
    expect(t.connectors.list().map(({ id }) => id)).toEqual([
      right.connector!.id,
    ]);
    expect(wrong.connector!.id).not.toBe(right.connector!.id);
    // Not one that was there before, or that another Dot uses.
    const own = t.connectors.create({
      name: 'crm',
      transport: 'http',
      url: SHOP.url,
    });
    t.connectors.setGrant(t.dot.id, own.id, '*');
    await choose(t, { url: SHOP.url });
    await choose(t, { url: 'https://third.example/mcp' });
    expect(t.connectors.get(own.id)).toBeDefined();
  });

  it.each([
    [{}, 400, 'Choose a service'],
    [{ preset: 'nope' }, 400, 'Choose a service'],
    // It would start a program on this machine.
    [{ preset: 'filesystem' }, 400, 'Choose a service'],
    [{ url: 'not an address' }, 400, 'not an address'],
    [{ url: 'ftp://files.example' }, 400, 'http'],
    [{ url: SHOP.url, threadId: 'gone' }, 404, 'not there'],
    [{ url: SHOP.url, command: 'npx' }, 400, 'command'],
    // An approval is not a card to choose on.
    [{ url: SHOP.url, card: 'some-approval' }, 400, 'not a card'],
  ])('refuses %j', async (body, status, why) => {
    const t = connectingDot();
    const answer = await choose(t, body);
    expect(answer.status).toBe(status);
    expect(answer.error).toContain(why);
    expect(t.connectors.list()).toEqual([]);
  });

  it('says when the Dot may not add connectors, or it is turned off', async () => {
    const t = connectingDot();
    const { id } = t.connectors.create({
      name: 'crm',
      transport: 'http',
      url: SHOP.url,
    });
    t.connectors.update(id, { enabled: false });
    expect((await choose(t, { url: SHOP.url })).error).toContain('turned off');
    t.workspace.setManages(t.dot.id, []);
    expect((await choose(t, { url: 'https://b.example/mcp' })).error).toContain(
      'in its settings, under Other Dots',
    );
  });

  it.each([
    ['https://mcp.shop.example/mcp', [], 'shop'],
    ['https://shop.example/mcp', [], 'shop'],
    ['https://mcp.shop.example/mcp', ['Shop'], 'shop 2'],
    ['http://127.0.0.1:4000/mcp', [], 'My server'],
    ['http://[::1]:4000/mcp', ['my server', 'My server 2'], 'My server 3'],
    ['http://nas:4000/mcp', [], 'nas'],
  ])('names %s after its host', (url, taken, name) => {
    expect(nameAt(url, taken)).toBe(name);
  });
});

describe('what a Dot found', () => {
  it('stays marked after an update from a version without that list', () => {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE connectors(id TEXT PRIMARY KEY)');
    db.exec("INSERT INTO connectors VALUES ('old'), ('own')");
    const before = new ConnectorAskStore(db);
    const ask = { dotId: 'd', threadId: 't', approvalId: 'a' };
    before.add({ connectorId: 'old', ...ask });
    db.exec('DROP TABLE connector_found');
    const after = new ConnectorAskStore(db);
    expect(after.wasFound('old')).toBe(true);
    // The owner's own, which the Dot only asks to use.
    after.add({ connectorId: 'own', ...ask });
    expect(new ConnectorAskStore(db).wasFound('own')).toBe(false);
    db.close();
  });

  it('still waits when the first start after an update is cut off', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE connectors(id TEXT PRIMARY KEY);
      INSERT INTO connectors VALUES ('one');
      CREATE TABLE connector_asks(connectorId TEXT PRIMARY KEY, dotId TEXT NOT NULL, threadId TEXT NOT NULL,
        approvalId TEXT NOT NULL, createdAt INTEGER NOT NULL, waiting INTEGER NOT NULL) WITHOUT ROWID;
      INSERT INTO connector_asks VALUES ('one', 'd', 't', 'a', ${Date.now()}, 1);`);
    const exec = db.exec.bind(db);
    const cut = vi.spyOn(db, 'exec').mockImplementation((sql) => {
      if (sql.includes('INSERT INTO')) throw new Error('cut off');
      exec(sql);
    });
    expect(() => new ConnectorAskStore(db)).toThrow('cut off');
    cut.mockRestore();
    // As SQLite does by itself with what was not finished.
    if (db.isTransaction) db.exec('ROLLBACK');
    const asks = new ConnectorAskStore(db);
    expect(asks.waiting()).toMatchObject([{ connectorId: 'one' }]);
    expect(asks.wasFound('one')).toBe(true);
    db.close();
  });

  it('still waits after an update from a version with one row a connector', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`CREATE TABLE connectors(id TEXT PRIMARY KEY);
      INSERT INTO connectors VALUES ('one');
      CREATE TABLE connector_asks(connectorId TEXT PRIMARY KEY, dotId TEXT NOT NULL, threadId TEXT NOT NULL,
        approvalId TEXT NOT NULL, createdAt INTEGER NOT NULL, waiting INTEGER NOT NULL) WITHOUT ROWID;
      INSERT INTO connector_asks VALUES ('one', 'd', 't', 'a', ${Date.now()}, 1), ('gone', 'd', 't', 'b', 1, 1);`);
    for (let start = 0; start < 2; start++) {
      const asks = new ConnectorAskStore(db);
      expect(asks.waiting()).toMatchObject([
        { connectorId: 'one', dotId: 'd', threadId: 't', approvalId: 'a' },
      ]);
      expect(asks.wasFound('one')).toBe(true);
      expect(asks.byRef('d', 'b')).toBeUndefined();
      asks.add({
        connectorId: 'one',
        dotId: 'e',
        threadId: 'u',
        approvalId: 'c',
      });
      expect(asks.waiting('one')).toHaveLength(2);
      asks.remove({
        connectorId: 'one',
        dotId: 'e',
        threadId: 'u',
        approvalId: 'c',
      });
    }
    // The version before writes six columns, so going back works too.
    db.exec(
      "INSERT OR REPLACE INTO connector_asks VALUES ('one','d','t2','z',5,1)",
    );
    db.close();
  });
});
