// OpenCode Go and Zen: the sign-in with a code, what each request carries, the plan, and refusals.
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ModelProviderStore } from '../src/server/model-provider-store.js';
import { ModelProviderRegistry } from '../src/server/model-providers.js';
import { modelProviderRoutes } from '../src/server/model-provider-routes.js';
import { modelSignInRoutes } from '../src/server/model-sign-in/routes.js';
import { ModelSignIn } from '../src/server/model-sign-in/service.js';
import type {
  ModelProviderView,
  SignInStatus,
} from '../src/shared/model-presets.js';

const GO = 'https://opencode.ai/inference/go';
const AUTH = 'https://opencode.ai/console/auth';
const KEY = 'oc_sk_made_up_for_this_test';

interface Asked {
  url: string;
  headers: Headers;
  body: Record<string, unknown>;
}

/** OpenCode's servers, as far as a sign-in, a plan and one question need them. */
function setup(publicOrigin = 'http://127.0.0.1:4310') {
  let clock = 1_800_000_000_000;
  const world = {
    /** What the token address says until the owner has confirmed the code. */
    pending: 'authorization_pending' as string | undefined,
    renewStatus: 200,
    plan: true,
    refusal: undefined as Response | undefined,
    tokens: 0,
    asked: [] as Asked[],
  };
  const fake = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    const text = String(init?.body ?? '');
    const body = text.startsWith('{')
      ? (JSON.parse(text) as Record<string, unknown>)
      : Object.fromEntries(new URLSearchParams(text));
    world.asked.push({ url, headers, body });
    const known = [KEY, `access-${world.tokens}`].includes(
      headers.get('authorization')?.replace('Bearer ', '') ?? '',
    );
    const refuse = (status: number, type: string, message: string) =>
      Response.json({ type: 'error', error: { type, message } }, { status });
    if (url === `${AUTH}/device/code`)
      return Response.json({
        device_code: 'device-1',
        user_code: 'ABCD-EFGH',
        verification_uri_complete: '/console/device?user_code=ABCD-EFGH',
        expires_in: 600,
        interval: 5,
      });
    if (url === `${AUTH}/device/token`) {
      const renewing = body.grant_type === 'refresh_token';
      if (renewing && world.renewStatus !== 200)
        return Response.json(
          { error: 'invalid_grant' },
          { status: world.renewStatus },
        );
      if (!renewing && world.pending)
        return Response.json({ error: world.pending }, { status: 400 });
      world.tokens += 1;
      return Response.json({
        access_token: `access-${world.tokens}`,
        refresh_token: `refresh-${world.tokens}`,
        expires_in: 3600,
      });
    }
    if (url === `${AUTH}/oauth/revoke`) return new Response();
    if (!known) return refuse(401, 'AuthError', 'Unauthorized');
    if (url === `${GO}/v1/usage`)
      return world.plan
        ? Response.json({
            usage: {
              rolling: {
                status: 'ok',
                percent: 30,
                resetsAt: '2027-01-15T12:00:00.000Z',
              },
              weekly: {
                status: 'rate-limited',
                percent: 100,
                resetsAt: '2027-01-18T00:00:00.000Z',
              },
            },
          })
        : refuse(403, 'EntitlementError', 'OpenCode Go subscription required.');
    if (url.endsWith('/openai/v1/models'))
      return Response.json({
        data: [
          {
            id: 'kimi-k3.1-pro',
            name: 'Kimi K3.1 Pro',
            type: 'chat',
            capabilities: { tools: { supported: true } },
            limit: { context: 1_048_576 },
            go: { training: false },
          },
          { id: 'beam-contributor', type: 'chat', go: { training: true } },
        ],
      });
    if (world.refusal) return world.refusal.clone();
    if (url.endsWith('/responses'))
      return Response.json({ id: 'r', model: 'm', output: [] });
    return Response.json({
      id: 'r',
      choices: [{ message: { role: 'assistant', content: 'Hello' } }],
    });
  }) as typeof fetch;

  const store = new ModelProviderStore(
    new DatabaseSync(':memory:'),
    randomBytes(32),
    { now: () => clock },
  );
  const registry = new ModelProviderRegistry(store, {
    env: { baseUrl: '', voiceName: 'marin' } as never,
    processEnv: {},
    fetch: fake,
    now: () => clock,
  });
  const signIn = new ModelSignIn({
    store,
    registry,
    publicOrigin,
    fetch: fake,
    now: () => clock,
  });
  const signInApp = modelSignInRoutes(signIn, publicOrigin);
  const providers = modelProviderRoutes({
    registry,
    store,
    usage: () => [],
    onForget: (id) => signIn.forget(id),
    now: () => clock,
  });
  const json = (body: unknown, method = 'POST') => ({
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const begin = async (presetId = 'opencode-go', providerId?: string) =>
    (await (
      await signInApp.request(
        '/model-sign-in',
        json({ presetId, ...(providerId ? { providerId } : {}) }),
      )
    ).json()) as { id: string; url: string; code: string };
  const check = async (id: string) =>
    (await (
      await signInApp.request(`/model-sign-in/${id}`)
    ).json()) as SignInStatus;
  const connect = async (presetId?: string, providerId?: string) => {
    const { id } = await begin(presetId, providerId);
    world.pending = undefined;
    clock += 5000;
    const status = await check(id);
    if (status.status !== 'done') throw new Error(JSON.stringify(status));
    return status.providerId;
  };
  const withKey = (presetId: 'opencode' | 'opencode-go' = 'opencode-go') =>
    store.create({
      presetId,
      name: presetId,
      baseUrl:
        presetId === 'opencode'
          ? 'https://opencode.ai/inference/openai/v1'
          : `${GO}/openai/v1`,
      key: { kind: 'stored', value: KEY },
    }).id;
  const ask = (
    providerId: string,
    conversation?: string,
    model = 'kimi-k3.1-pro',
  ) => {
    const resolved = registry.resolve(
      { providerId, model },
      { retryDelaysMs: [0], ...(conversation ? { conversation } : {}) },
    );
    return resolved.fetch(`${resolved.baseURL}/chat/completions`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${resolved.apiKey}`,
        'user-agent': 'OpenAI/JS 6',
      },
      body: JSON.stringify({ model, messages: [] }),
    });
  };
  const chats = () =>
    world.asked.filter(({ url }) =>
      /\/(chat\/completions|responses)$/.test(url),
    );
  return {
    world,
    store,
    registry,
    providers,
    begin,
    check,
    connect,
    withKey,
    ask,
    chats,
    json,
    later: (ms: number) => (clock += ms),
    to: (address: string) =>
      world.asked.filter(({ url }) => url === `${AUTH}/${address}`),
  };
}

describe('signing in to OpenCode', () => {
  it('shows a code, waits for the owner, and never shows a token', async () => {
    const { begin, check, world, later, registry, to } = setup(
      // Nothing comes back to FullDots, so a server on http works too.
      'http://dots.example.com',
    );
    const { id, url, code } = await begin();
    expect(code).toBe('ABCD-EFGH');
    expect(url).toBe('https://opencode.ai/console/device?user_code=ABCD-EFGH');
    // Its own name, never that of OpenCode's program.
    expect(to('device/code')[0]!.body.client_id).toBe('fulldots');

    expect(await check(id)).toEqual({ status: 'waiting' });
    expect(to('device/token')).toHaveLength(0);
    later(5000);
    expect(await check(id)).toEqual({ status: 'waiting' });
    world.pending = 'slow_down';
    later(5000);
    await check(id);
    world.pending = undefined;
    later(5000);
    // Asked too often: it leaves more time now.
    expect(await check(id)).toEqual({ status: 'waiting' });
    expect(to('device/token')).toHaveLength(2);
    later(5000);
    const status = await check(id);
    expect(status).toMatchObject({ status: 'done' });

    const [view] = registry.list();
    expect(view).toMatchObject({
      presetId: 'opencode-go',
      name: 'OpenCode Go',
      lastError: null,
      key: { kind: 'stored', set: true, signedIn: true },
    });
    expect(view!.key).not.toHaveProperty('last4');
    expect(JSON.stringify(registry.list())).not.toMatch(/access-|refresh-/);
    expect(registry.redact('x access-1')).toBe('x [redacted]');
  });

  it('asks once at a time, also when the page asks twice', async () => {
    const { begin, check, world, later, to, registry } = setup();
    const { id } = await begin();
    world.pending = undefined;
    later(5000);
    await Promise.all([check(id), check(id)]);
    expect(await check(id)).toMatchObject({ status: 'done' });
    expect(to('device/token')).toHaveLength(1);
    expect(registry.list()).toHaveLength(1);
  });

  it('saves nothing when the owner says no or takes too long', async () => {
    const { begin, check, world, later, registry } = setup();
    const no = await begin();
    world.pending = 'access_denied';
    later(5000);
    expect(await check(no.id)).toEqual({
      status: 'failed',
      error: 'OpenCode was not connected: you said no there.',
    });
    const late = await begin();
    later(11 * 60_000);
    expect(await check(late.id)).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/took too long/),
    });
    expect(registry.list()).toEqual([]);
  });

  it('says so when the account has no Go plan', async () => {
    const { begin, check, world, later } = setup();
    world.plan = false;
    const { id } = await begin();
    world.pending = undefined;
    later(5000);
    expect(await check(id)).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/has no Go plan.*use OpenCode Zen/),
    });
  });

  it('renews the sign-in once for questions at the same moment', async () => {
    const { connect, ask, later, chats, to, world, registry } = setup();
    const id = await connect();
    later(3_600_000);
    await Promise.all([ask(id), ask(id)]);
    const renewals = to('device/token').filter(
      ({ body }) => body.grant_type === 'refresh_token',
    );
    expect(renewals.map(({ body }) => body.refresh_token)).toEqual([
      'refresh-1',
    ]);
    expect(chats().map(({ headers }) => headers.get('authorization'))).toEqual(
      Array(2).fill('Bearer access-2'),
    );

    // OpenCode being down for a moment does not end the sign-in; OpenCode ending it does.
    later(3_600_000);
    world.renewStatus = 503;
    await expect(ask(id)).rejects.toThrow(/Try again in a minute/);
    expect(registry.get(id)!.key.set).toBe(true);
    world.renewStatus = 400;
    await expect(ask(id)).rejects.toThrow(/Sign in again/);
    expect(registry.get(id)!.key).toMatchObject({ set: false, signedIn: true });
    expect(() => ask(id)).toThrow(/Sign in again/);
  });

  it('ends the sign-in at OpenCode when it is replaced or deleted', async () => {
    const { connect, providers, json, to, registry } = setup();
    const revoked = () =>
      to('oauth/revoke').map(({ body }) => [body.token, body.client_id]);
    const id = await connect();
    expect(await connect('opencode-go', id)).toBe(id);
    expect(revoked()).toEqual([['refresh-1', 'fulldots']]);
    const patched = (await (
      await providers.request(
        `/model-providers/${id}`,
        json({ key: { kind: 'stored', value: KEY } }, 'PATCH'),
      )
    ).json()) as ModelProviderView;
    expect(patched.key).toEqual({ kind: 'stored', set: true, last4: 'test' });
    expect(revoked()).toHaveLength(2);
    // A key is the owner's: deleting the provider leaves it alone.
    await providers.request(`/model-providers/${id}`, { method: 'DELETE' });
    expect(revoked()).toHaveLength(2);
    expect(registry.list()).toEqual([]);
  });
});

describe('asking OpenCode', () => {
  it('names FullDots and the conversation, which Go requires', async () => {
    const { withKey, ask, chats } = setup();
    const id = withKey();
    await ask(id, 'chat-1');
    await ask(id, 'chat-1');
    await ask(id, 'chat-2');
    await ask(id);
    const sent = chats().map(({ headers }) => ({
      agent: headers.get('user-agent'),
      session: headers.get('x-opencode-session')!,
    }));
    expect(new Set(sent.map(({ agent }) => agent))).toEqual(
      new Set(['fulldots/2 (+https://github.com/asasemahmed/FullDots)']),
    );
    const [first, again, other, none] = sent.map(({ session }) => session);
    expect(first).toMatch(/^fd_[0-9a-f]{32}$/);
    expect(again).toBe(first);
    expect(new Set([first, other, none]).size).toBe(3);
    expect(chats()[0]!.url).toBe(`${GO}/openai/v1/chat/completions`);
  });

  it('uses the API each model speaks', async () => {
    const { withKey, ask, chats } = setup();
    const id = withKey();
    for (const model of ['gpt-6-luna', 'subq-savant-1.5', 'claude-haiku-5-5'])
      await ask(id, 'chat', model);
    expect(chats().map(({ url }) => url.split('/').at(-1))).toEqual([
      'responses',
      'responses',
      'completions',
    ]);
  });

  it('does not ask again and again once the plan is used up', async () => {
    const { withKey, ask, world, chats } = setup();
    const id = withKey();
    world.refusal = Response.json(
      {
        type: 'error',
        error: { type: 'GoUsageLimitError', message: 'Resets in 2 hours.' },
      },
      { status: 429 },
    );
    const used = await ask(id);
    expect(used.status).toBe(429);
    expect(await used.text()).toMatch(
      /no usage left for now.*OpenCode said: Resets in 2 hours/,
    );
    expect(chats()).toHaveLength(1);
    // Only busy: the same request goes out once more.
    world.refusal = Response.json(
      { error: { type: 'rate_limit_error', message: 'Slow down.' } },
      { status: 429 },
    );
    expect(await (await ask(id)).text()).toMatch(/Slow down/);
    expect(chats()).toHaveLength(3);
  });
});

describe('the plan and its models', () => {
  it('lists what a Dot can use, with how much it reads', async () => {
    const { withKey, registry } = setup();
    expect((await registry.models(withKey())).models).toEqual([
      {
        id: 'kimi-k3.1-pro',
        name: 'Kimi K3.1 Pro',
        tools: true,
        contextLength: 1_048_576,
        images: false,
      },
    ]);
  });

  it('says how much of a Go plan is used', async () => {
    const { withKey, providers, world } = setup();
    const id = withKey();
    const plan = async (of = id) =>
      (await providers.request(`/model-providers/${of}/plan`)).json();
    expect(await plan()).toEqual({
      limits: [
        {
          id: 'rolling',
          percent: 30,
          usedUp: false,
          resetsAt: Date.parse('2027-01-15T12:00:00Z'),
        },
        {
          id: 'weekly',
          percent: 100,
          usedUp: true,
          resetsAt: Date.parse('2027-01-18T00:00:00Z'),
        },
      ],
    });
    world.plan = false;
    expect(await plan()).toEqual({
      error: expect.stringMatching(/has no Go plan/),
    });
    expect(await plan(withKey('opencode'))).toEqual({
      error: 'This provider has no plan.',
    });
    expect((await providers.request('/model-providers/nope/plan')).status).toBe(
      404,
    );
  });

  it('knows Go from Zen in a .env address', () => {
    const presetOf = (baseUrl: string) =>
      new ModelProviderRegistry(
        new ModelProviderStore(new DatabaseSync(':memory:'), randomBytes(32)),
        {
          env: { baseUrl, apiKey: KEY, voiceName: 'marin' } as never,
          processEnv: {},
        },
      ).list()[0]!.presetId;
    expect(presetOf(`${GO}/openai/v1`)).toBe('opencode-go');
    expect(presetOf('https://opencode.ai/inference/openai/v1')).toBe(
      'opencode',
    );
    expect(presetOf('https://opencode.ai/zen/v1')).toBe('opencode');
  });
});
