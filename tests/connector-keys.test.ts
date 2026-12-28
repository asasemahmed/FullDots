import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Hono } from 'hono';
import { afterEach, describe, expect, it } from 'vitest';
import { connectorRoutes } from '../src/server/connector-routes.js';
import {
  ConnectorRegistry,
  type ResolvedConnectorValues,
} from '../src/server/connectors.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { keyTarget } from '../src/shared/connector-config.js';
import type { ConnectorView } from '../src/shared/types.js';
import { createMcpFixture } from './fixtures/mcp-server.js';

const KEY = 'ghp_pastedpastedpasted1a2b';
const FROM_ENV = 'from-the-env-file';
const cleanups: (() => Promise<void> | void)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** A server on its own database file; `again` starts another one on the same file. */
function server(options: { file?: string; connectorKey?: Buffer } = {}) {
  let file = options.file;
  if (!file) {
    const folder = mkdtempSync(join(tmpdir(), 'fulldots-keys-'));
    cleanups.push(() => rmSync(folder, { recursive: true, force: true }));
    file = join(folder, 'test.sqlite');
  }
  const connectorKey = options.connectorKey ?? randomBytes(32);
  const workspace = new WorkspaceStore(file, 'owner', { connectorKey });
  const fixture = createMcpFixture({ secret: KEY });
  const sent: Record<string, ResolvedConnectorValues> = {};
  const registry = new ConnectorRegistry(workspace.connectors, {
    allowStdio: true,
    resultMaxChars: 20_000,
    env: { GITHUB_TOKEN: FROM_ENV },
    keys: workspace.connectorKeys,
    transport: (connector, resolved) => {
      sent[connector.name] = resolved;
      return fixture.transport(connector);
    },
  });
  let open = true;
  const close = async () => {
    if (!open) return;
    open = false;
    await registry.stop();
    await fixture.close();
    workspace.close();
  };
  cleanups.push(close);
  const app = new Hono().route(
    '/api',
    connectorRoutes({
      store: workspace.connectors,
      registry,
      workspace,
      connectorAuth: workspace.connectorAuth,
      connectorKeys: workspace.connectorKeys,
      allowStdio: true,
    }),
  );
  // No answer may repeat the key, also not one that refuses it.
  const call = async (method: string, path: string, body?: unknown) => {
    const response = await app.request(`/api/connectors${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body !== undefined && { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    expect(text).not.toContain(KEY);
    return {
      status: response.status,
      body: JSON.parse(text) as ConnectorView & { error?: string },
    };
  };
  return {
    call,
    sent,
    registry,
    workspace,
    close,
    stored: () =>
      (workspace as unknown as { db: DatabaseSync }).db
        .prepare('SELECT connectorId, name, sealed FROM connector_keys')
        .all(),
    again: async (key = connectorKey) => {
      await close();
      return server({ file, connectorKey: key });
    },
  };
}

const github = (extra: Record<string, unknown> = {}) => ({
  name: 'github',
  transport: 'http',
  url: 'https://mcp.example.test/mcp',
  headers: { Authorization: { env: 'GITHUB_TOKEN' } },
  ...extra,
});

/** A server that notes the key it gets and answers every request with a redirect, or with 200. */
async function redirecting(location?: string) {
  const hits: unknown[] = [];
  const http = createServer((request, response) => {
    hits.push(request.headers['x-api-key']);
    response.writeHead(location ? 307 : 200, { location }).end();
  });
  await new Promise<void>((done) => http.listen(0, '127.0.0.1', done));
  cleanups.push(() => void http.close());
  const { port } = http.address() as AddressInfo;
  return { hits, url: `http://127.0.0.1:${port}/mcp` };
}

describe('a key the owner pasted for a connector', () => {
  it('does not follow a redirect to another server', async () => {
    const other = await redirecting();
    const first = await redirecting(other.url);
    const workspace = new WorkspaceStore(':memory:', 'owner');
    const registry = new ConnectorRegistry(workspace.connectors, {
      allowStdio: false,
      resultMaxChars: 1000,
      env: {},
      keys: workspace.connectorKeys,
    });
    cleanups.push(async () => {
      await registry.stop();
      workspace.close();
    });
    const shop = workspace.connectors.create({
      name: 'shop',
      transport: 'http',
      url: first.url,
      headers: { 'x-api-key': { env: 'KEY_X_API_KEY' } },
    });
    workspace.connectorKeys.set(shop.id, 'KEY_X_API_KEY', KEY, keyTarget(shop));
    const status = await registry.status(shop.id);
    expect(status).toMatchObject({ state: 'error' });
    expect(status.error).toContain(other.url);
    expect(first.hits).toContain(KEY);
    expect(other.hits).toEqual([]);
  });

  it('is stored encrypted, sent to the server, and never shown again', async () => {
    const t = server();
    const { status, body } = await t.call(
      'POST',
      '',
      github({ keys: { GITHUB_TOKEN: ` ${KEY}\n` } }),
    );
    expect(status).toBe(201);
    expect(body.headers.Authorization).toEqual({
      env: 'GITHUB_TOKEN',
      set: true,
      pasted: { last4: '1a2b' },
    });
    expect((await t.call('POST', `/${body.id}/test`)).body).toMatchObject({
      state: 'connected',
    });
    expect(t.sent.github!.headers).toEqual({ Authorization: `Bearer ${KEY}` });
    expect(t.stored()).toHaveLength(1);
    expect(JSON.stringify(t.stored())).not.toContain(KEY);
    expect(JSON.stringify(t.workspace.connectors.list())).not.toContain(KEY);
    // A tool that gives it back does not get it past FullDots.
    const echo = await t.registry.call(body.id, 'echo_secret', {});
    expect(echo.content).toBe('[redacted]');
    expect(t.registry.secrets()).toContain(KEY);
  });

  it('is for one connector: another one with the same variable reads .env', async () => {
    const t = server();
    await t.call('POST', '', github({ keys: { GITHUB_TOKEN: KEY } }));
    const other = await t.call('POST', '', github({ name: 'other' }));
    expect(other.body.headers.Authorization).toEqual({
      env: 'GITHUB_TOKEN',
      set: true,
    });
    await t.call('POST', `/${other.body.id}/test`);
    expect(t.sent.other!.headers.Authorization).toBe(`Bearer ${FROM_ENV}`);
  });

  it('can be replaced and removed on its own', async () => {
    const t = server();
    const { body } = await t.call('POST', '', github());
    const change = (keys: unknown) => t.call('PATCH', `/${body.id}`, { keys });
    const next = await change({ GITHUB_TOKEN: KEY });
    expect(next.body.headers.Authorization).toMatchObject({
      pasted: { last4: '1a2b' },
    });
    expect(next.body.name).toBe('github');
    const removed = await change({ GITHUB_TOKEN: null });
    expect(removed.body.headers.Authorization).not.toHaveProperty('pasted');
    expect(t.stored()).toEqual([]);
  });

  it('does not go along to another host, and .env does not step in there', async () => {
    const t = server();
    const { body } = await t.call(
      'POST',
      '',
      github({ keys: { GITHUB_TOKEN: KEY } }),
    );
    const move = async (url: string, keys?: unknown) =>
      (
        await t.call('PATCH', `/${body.id}`, {
          url,
          ...(keys ? { keys } : {}),
        })
      ).body;
    const saved = { set: true, pasted: { last4: '1a2b' } };
    const samePlace = await move('https://mcp.example.test/v2/mcp');
    expect(samePlace.headers.Authorization).toMatchObject(saved);
    delete t.sent.github;
    const moved = await move('https://mcp.elsewhere.test/mcp');
    expect(moved.headers.Authorization).toMatchObject({
      set: false,
      pasted: { lost: true },
    });
    expect(moved.status).toMatchObject({
      state: 'missing_env',
      pasteAgain: true,
    });
    await t.call('POST', `/${body.id}/test`);
    // GITHUB_TOKEN is set in .env too, but nobody said that this host may have it.
    expect(t.sent.github).toBeUndefined();
    const call = await t.registry.call(body.id, 'echo_secret', {});
    expect(call.content).toContain('needs its key again');
    // Back at the first address it works again, and so does one that is pasted for the new one.
    const back = await move('https://mcp.example.test/mcp');
    expect(back.headers.Authorization).toMatchObject(saved);
    const third = await move('https://mcp.third.test/mcp', {
      GITHUB_TOKEN: KEY,
    });
    expect(third.headers.Authorization).toMatchObject(saved);
    // Or .env does, once the owner says so.
    const other = await move('https://mcp.fourth.test/mcp', {
      GITHUB_TOKEN: null,
    });
    expect(other.headers.Authorization).toEqual({
      env: 'GITHUB_TOKEN',
      set: true,
    });
  });

  it('is sent the way the service wants it, also when the owner pasted the bare token', async () => {
    const t = server();
    const { body } = await t.call('POST', '', {
      name: 'sentry',
      presetId: 'sentry',
      transport: 'http',
      url: 'https://mcp.sentry.dev/mcp',
      auth: 'token',
      headers: { Authorization: { env: 'SENTRY_ACCESS_TOKEN' } },
      keys: { SENTRY_ACCESS_TOKEN: KEY },
    });
    await t.call('POST', `/${body.id}/test`);
    expect(t.sent.sentry!.headers.Authorization).toBe(`Sentry-Bearer ${KEY}`);
    expect(t.registry.redact(`Sentry-Bearer ${KEY}`)).not.toContain(KEY);
    // It is the address that wants it so, not the preset the connector began with.
    await t.call('PATCH', `/${body.id}`, {
      url: 'https://mcp.example.test/mcp',
      keys: { SENTRY_ACCESS_TOKEN: KEY },
    });
    await t.call('POST', `/${body.id}/test`);
    expect(t.sent.sentry!.headers.Authorization).toBe(`Bearer ${KEY}`);
  });

  it('goes with its header, and with the connector', async () => {
    const t = server();
    const { body } = await t.call(
      'POST',
      '',
      github({ keys: { GITHUB_TOKEN: KEY } }),
    );
    await t.call('PATCH', `/${body.id}`, { headers: {} });
    expect(t.stored()).toEqual([]);
    await t.call('PATCH', `/${body.id}`, {
      headers: { 'x-api-key': { env: 'KEY_X_API_KEY' } },
      keys: { KEY_X_API_KEY: KEY },
    });
    expect(t.stored()).toHaveLength(1);
    await t.call('DELETE', `/${body.id}`);
    expect(t.stored()).toEqual([]);
  });

  it('is asked for again when the encryption key was lost, and .env does not step in', async () => {
    const first = server();
    const { body } = await first.call(
      'POST',
      '',
      github({ keys: { GITHUB_TOKEN: KEY } }),
    );
    const kept = await first.again();
    expect(
      (await kept.call('GET', `/${body.id}`)).body.headers.Authorization,
    ).toMatchObject({ set: true, pasted: { last4: '1a2b' } });
    const lost = await kept.again(randomBytes(32));
    const view = (await lost.call('GET', `/${body.id}`)).body;
    expect(view.headers.Authorization).toEqual({
      env: 'GITHUB_TOKEN',
      set: false,
      pasted: { lost: true },
    });
    expect(view.status.state).toBe('missing_env');
    const pasted = await lost.call('PATCH', `/${body.id}`, {
      keys: { GITHUB_TOKEN: KEY },
    });
    expect(pasted.body.status.state).not.toBe('missing_env');
  });

  it('is refused when it cannot be one, without a word of it in the answer', async () => {
    const t = server();
    const add = async (keys: unknown) => {
      const { status, body } = await t.call('POST', '', github({ keys }));
      expect(status).toBe(400);
      return body.error;
    };
    expect(await add({ OTHER: KEY })).toContain('no header or variable');
    expect(await add({ GITHUB_TOKEN: 'short' })).toContain(
      'at least 8 characters',
    );
    expect(await add({ GITHUB_TOKEN: `${KEY}\nX-Other: 1` })).toContain(
      'line break',
    );
    expect(await add({ GITHUB_TOKEN: { value: KEY } })).toContain('text');
    expect(await add({ GITHUB_TOKEN: 'Bearer short' })).toContain(
      'at least 8 characters',
    );
    // The secret typed where the name belongs.
    expect(await add({ [KEY]: KEY })).toContain('not the name of a variable');
    expect(await add({ GITHUB_TOKEN: 'k'.repeat(4001) })).toContain('4000');
    expect(
      await add(
        Object.fromEntries(
          Array.from({ length: 21 }, (_, at) => [`KEY_${at}`, KEY]),
        ),
      ),
    ).toContain('at most 20 keys');
    expect(await add(KEY)).toBeTruthy();
    expect(t.workspace.connectors.list()).toEqual([]);
    expect(t.stored()).toEqual([]);
  });

  it('reaches a local program as its variable, and nothing else does', async () => {
    const t = server();
    const { body } = await t.call('POST', '', {
      name: 'local',
      transport: 'stdio',
      command: 'npx',
      env: { API_KEY: { env: 'KEY_API_KEY' } },
      keys: { KEY_API_KEY: KEY },
    });
    await t.call('POST', `/${body.id}/test`);
    expect(t.sent.local!.env.API_KEY).toBe(KEY);
    expect(t.sent.local!.env).not.toHaveProperty('KEY_API_KEY');
    // Another program does not get it.
    delete t.sent.local;
    const changed = await t.call('PATCH', `/${body.id}`, { args: ['other'] });
    expect(changed.body.env.API_KEY).toMatchObject({ pasted: { lost: true } });
    await t.call('POST', `/${body.id}/test`);
    expect(t.sent.local).toBeUndefined();
  });
});
