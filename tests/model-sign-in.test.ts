import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it } from 'vitest';
import { ModelProviderStore } from '../src/server/model-provider-store.js';
import {
  ModelProviderRegistry,
  parseModelList,
} from '../src/server/model-providers.js';
import { modelSignInRoutes } from '../src/server/model-sign-in/routes.js';
import { ModelSignIn } from '../src/server/model-sign-in/service.js';
import {
  modelPreset,
  modelPresets,
  starterModel,
} from '../src/shared/model-presets.js';
import {
  keyPresets,
  modelChoices,
  providerOfKey,
  waitingProvider,
} from '../src/client/start/connect-model.js';

const HOUR = 3_600_000;
const ORIGIN = 'http://127.0.0.1:4310';

/** OpenAI's and OpenRouter's servers, as far as a sign-in and one question need them. */
function setup(publicOrigin = ORIGIN) {
  let clock = 1_800_000_000_000;
  const world = {
    nonce: '',
    subject: 'user-1',
    scope: 'openid resource.invoke chatgpt.tokens.use.direct',
    refreshStatus: 200,
    limit: false,
    renewed: 0,
    tokenCalls: [] as URLSearchParams[],
    asked: [] as { auth: string | null; body: Record<string, unknown> }[],
    revoked: [] as string[],
  };
  const idToken = () =>
    `h.${Buffer.from(
      JSON.stringify({
        iss: 'https://auth.openai.com',
        aud: 'oaiapp_1',
        sub: world.subject,
        email: 'sam@example.com',
        nonce: world.nonce,
        exp: clock / 1000 + 3600,
      }),
    ).toString('base64url')}.s`;
  const fake = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    const auth = new Headers(init?.headers).get('authorization');
    if (url.endsWith('/oauth/token')) {
      const body = new URLSearchParams(String(init?.body));
      world.tokenCalls.push(body);
      const refresh = body.get('grant_type') === 'refresh_token';
      if (refresh && world.refreshStatus !== 200)
        return Response.json(
          { error: 'invalid_grant' },
          { status: world.refreshStatus },
        );
      if (refresh) world.renewed += 1;
      return Response.json({
        access_token: `access-token-${world.renewed}`,
        refresh_token: `refresh-token-${world.renewed}`,
        ...(refresh ? {} : { id_token: idToken() }),
        expires_in: 3600,
        scope: world.scope,
      });
    }
    if (url.endsWith('/oauth/revoke')) {
      world.revoked.push(
        new URLSearchParams(String(init?.body)).get('token') ?? '',
      );
      return new Response();
    }
    if (url === 'https://openrouter.ai/api/v1/auth/keys')
      return Response.json({ key: 'sk-or-v1-made-by-openrouter' });
    if (url.startsWith('https://openrouter.ai/api/v1/'))
      return Response.json({ data: [{ id: 'openrouter/auto' }] });
    if (url === 'https://api.openai.com/v1/models')
      return Response.json({
        models: [
          { slug: 'gpt-9-sol', display_name: 'GPT-9', visibility: 'list' },
          { slug: 'gpt-10-mini', visibility: 'list' },
          { slug: 'secret', visibility: 'hide' },
        ],
      });
    if (url === 'https://api.openai.com/v1/responses') {
      world.asked.push({ auth, body: JSON.parse(String(init?.body)) });
      if (world.limit)
        return Response.json(
          { error: { code: 'subscription_sharing_usage_limit_exceeded' } },
          { status: 429 },
        );
      const item = {
        type: 'message',
        content: [{ type: 'output_text', text: 'Hello' }],
      };
      const events = [
        { type: 'response.output_item.done', output_index: 0, item },
        {
          type: 'response.completed',
          response: { id: 'r', model: 'gpt-9-sol', created_at: 1, output: [] },
        },
      ];
      return new Response(
        events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join(''),
        { headers: { 'content-type': 'text/event-stream' } },
      );
    }
    throw new Error(`Unexpected request to ${url}`);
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
  const begin = (presetId: string, providerId?: string) => {
    const { id, url } = signIn.start(presetId, providerId);
    const query = new URL(url).searchParams;
    world.nonce = query.get('nonce') ?? '';
    return { id, url, query, state: query.get('state')! };
  };
  const connect = async () => {
    const { id, state } = begin('chatgpt');
    await signIn.finish({ state, code: 'c', client_id: 'oaiapp_1' });
    const status = signIn.status(id);
    if (status.status !== 'done') throw new Error(JSON.stringify(status));
    return status.providerId;
  };
  const ask = (providerId: string) => {
    const model = registry.resolve({ providerId, model: 'gpt-9-sol' });
    return model.fetch(`${model.baseURL}/chat/completions`, {
      method: 'POST',
      headers: { authorization: `Bearer ${model.apiKey}` },
      body: JSON.stringify({
        model: 'gpt-9-sol',
        temperature: 1,
        max_tokens: 50,
        messages: [
          { role: 'system', content: 'Be kind.' },
          { role: 'user', content: 'Hi' },
        ],
      }),
    });
  };
  return {
    world,
    store,
    registry,
    signIn,
    begin,
    connect,
    ask,
    later: (ms: number) => (clock += ms),
  };
}

describe('signing in with ChatGPT', () => {
  it('asks OpenAI for a client of its own, on the loopback address it accepts', () => {
    const { begin } = setup('http://localhost:4310');
    const { query } = begin('chatgpt');
    expect(query.get('client_id')).toBe('dynamic_agent_client');
    expect(query.get('redirect_uri')).toBe(
      'http://127.0.0.1:4310/api/model-sign-in/callback',
    );
    expect(query.get('code_challenge_method')).toBe('S256');
    expect(query.get('scope')).toContain('chatgpt.tokens.use.direct');
    // The same installation, another attempt.
    const again = begin('chatgpt').query;
    expect(again.get('ext_agent_host_id')).toBe(query.get('ext_agent_host_id'));
    expect(again.get('state')).not.toBe(query.get('state'));
  });

  it('makes a provider that shows the account and never a token', async () => {
    const { connect, registry } = setup();
    const id = await connect();
    const view = registry.get(id)!;
    expect(view.key).toEqual({
      kind: 'stored',
      set: true,
      signedIn: true,
      account: 'sam@example.com',
    });
    expect(view.lastError).toBeNull();
    expect(JSON.stringify(registry.list())).not.toMatch(/-token-/);
    expect(registry.redact('x access-token-0')).toBe('x [redacted]');
    expect((await registry.models(id)).models.map((m) => m.id)).toEqual([
      'gpt-9-sol',
      'gpt-10-mini',
    ]);
  });

  it('takes each answer once, and only the one it asked for', async () => {
    const { begin, signIn, registry, world, later } = setup();
    const first = begin('chatgpt');
    const answer = { state: first.state, code: 'c', client_id: 'oaiapp_1' };
    expect((await signIn.finish({ ...answer, state: 'other' })).error).toMatch(
      /expired/,
    );
    await signIn.finish(answer);
    expect((await signIn.finish(answer)).error).toMatch(/already used/);
    expect(world.tokenCalls).toHaveLength(1);

    const wrong = begin('chatgpt');
    world.nonce = 'someone else’s';
    await signIn.finish({ ...answer, state: wrong.state });
    expect(signIn.status(wrong.id)).toMatchObject({ status: 'failed' });

    const late = begin('chatgpt');
    later(11 * 60_000);
    expect((await signIn.finish({ ...answer, state: late.state })).error).toBe(
      'This sign-in link has expired or was already used.',
    );
    expect(registry.list()).toHaveLength(1);
  });

  it('saves nothing when the owner says no, or keeps the plan out', async () => {
    const { begin, signIn, registry, world } = setup();
    const no = begin('chatgpt');
    await signIn.finish({ state: no.state, error: 'access_denied' });
    expect(world.tokenCalls).toHaveLength(0);
    world.scope = 'openid email';
    const part = begin('chatgpt');
    await signIn.finish({
      state: part.state,
      code: 'c',
      client_id: 'oaiapp_1',
    });
    expect(signIn.status(part.id)).toMatchObject({
      status: 'failed',
      error: expect.stringMatching(/did not allow/),
    });
    expect(registry.list()).toEqual([]);
  });

  it('signs in again to the same account only', async () => {
    const { connect, begin, signIn, registry, world } = setup();
    const id = await connect();
    const again = begin('chatgpt', id);
    expect(again.query.get('client_id')).toBe('oaiapp_1');
    await signIn.finish({ state: again.state, code: 'c' });
    expect(signIn.status(again.id)).toEqual({
      status: 'done',
      providerId: id,
    });
    const other = begin('chatgpt', id);
    world.subject = 'user-2';
    await signIn.finish({ state: other.state, code: 'c' });
    expect(signIn.status(other.id)).toMatchObject({ status: 'failed' });
    expect(registry.list()).toHaveLength(1);
  });

  it('is offered only where FullDots runs on the owner’s computer', () => {
    expect(() => setup('https://dots.example.com').begin('chatgpt')).toThrow(
      /own computer/,
    );
  });
});

describe('asking with a ChatGPT plan', () => {
  it('sends what the plan takes and puts a whole reply together', async () => {
    const { connect, ask, world } = setup();
    const response = await ask(await connect());
    const reply = (await response.json()) as {
      choices: { message: { content: string } }[];
    };
    expect(reply.choices[0]!.message.content).toBe('Hello');
    const { auth, body } = world.asked[0]!;
    expect(auth).toBe('Bearer access-token-0');
    expect(body).toMatchObject({
      stream: true,
      store: false,
      instructions: 'Be kind.',
    });
    for (const field of ['temperature', 'max_output_tokens', 'top_p'])
      expect(body).not.toHaveProperty(field);
  });

  it('renews the sign-in once for questions at the same moment', async () => {
    const { connect, ask, world, later, store } = setup();
    const id = await connect();
    const before = store.get(id)!.updatedAt;
    later(HOUR);
    await Promise.all([ask(id), ask(id), ask(id)]);
    expect(world.renewed).toBe(1);
    expect(world.asked.map(({ auth }) => auth)).toEqual(
      Array(3).fill('Bearer access-token-1'),
    );
    expect(world.tokenCalls.at(-1)!.get('client_id')).toBe('oaiapp_1');
    expect(store.get(id)!.updatedAt).toBe(before);
    // The next renewal uses the new refresh token: each works once.
    later(HOUR);
    await ask(id);
    expect(world.tokenCalls.at(-1)!.get('refresh_token')).toBe(
      'refresh-token-1',
    );
  });

  it('says so when the sign-in has ended, but not when OpenAI is only down', async () => {
    const { connect, ask, world, later, registry } = setup();
    const id = await connect();
    later(HOUR);
    world.refreshStatus = 503;
    await expect(ask(id)).rejects.toThrow(/Try again in a minute/);
    expect(registry.get(id)!.key.set).toBe(true);
    world.refreshStatus = 400;
    await expect(ask(id)).rejects.toThrow(/Sign in again/);
    expect(registry.get(id)!.key.set).toBe(false);
    expect(() => ask(id)).toThrow(/Sign in again/);
  });

  it('does not ask again and again once the plan is used up', async () => {
    const { connect, ask, world } = setup();
    const id = await connect();
    world.limit = true;
    const response = await ask(id);
    expect(response.status).toBe(429);
    expect(await response.text()).toContain('no usage left');
    expect(world.asked).toHaveLength(1);
  });

  it('ends the sign-in at OpenAI when the provider goes', async () => {
    const { connect, signIn, world } = setup();
    await signIn.forget(await connect());
    expect(world.revoked).toEqual(['refresh-token-0']);
  });
});

describe('signing in with OpenRouter', () => {
  it('gets a key made for FullDots, with a name of its own', async () => {
    const { begin, signIn, registry, store } = setup();
    for (const name of ['OpenRouter', 'OpenRouter 2']) {
      const { id, query, state } = begin('openrouter');
      expect(query.get('callback_url')).toBe(
        'http://localhost:4310/api/model-sign-in/callback',
      );
      await signIn.finish({ state, code: 'c' });
      const status = signIn.status(id);
      if (status.status !== 'done') throw new Error('not done');
      expect(registry.get(status.providerId)!.name).toBe(name);
      expect(store.readKey(status.providerId)).toBe(
        'sk-or-v1-made-by-openrouter',
      );
    }
    expect(() => setup('http://192.168.1.5').begin('openrouter')).toThrow(
      /https/,
    );
  });

  it('shows a page of its own when the owner comes back', async () => {
    const { begin, signIn } = setup();
    const app = modelSignInRoutes(signIn, ORIGIN);
    const { state } = begin('openrouter');
    const page = await app.request(
      `/model-sign-in/callback?state=${state}&code=c`,
    );
    expect(page.headers.get('content-security-policy')).toContain(
      "default-src 'none'",
    );
    expect(await page.text()).toContain('OpenRouter connected');
    const bad = await app.request('/model-sign-in/callback?state=%3Cscript%3E');
    expect(await bad.text()).not.toContain('<script>"');
  });
});

describe('the first model', () => {
  const ids = (...list: string[]) => list.map((id) => ({ id }));
  it('suggests the newest of the kind a provider is known for', () => {
    const pick = (preset: string, ...list: string[]) =>
      starterModel(modelPreset(preset), ids(...list));
    expect(
      pick('openai', 'gpt-6.9', 'gpt-6.10-sol', 'gpt-image-7', 'gpt-6-mini'),
    ).toBe('gpt-6.10-sol');
    expect(pick('anthropic', 'claude-sonnet-5', 'claude-sonnet-5-6')).toBe(
      'claude-sonnet-5-6',
    );
    // OpenAI's own order counts for a plan.
    expect(pick('chatgpt', 'gpt-9-sol', 'gpt-10-mini')).toBe('gpt-9-sol');
    expect(pick('ollama', 'llama')).toBe('llama');
    expect(pick('ollama', 'llama', 'qwen')).toBeUndefined();
  });

  it('knows a provider by how its key starts', () => {
    const presets = keyPresets(modelPresets);
    const of = (key: string, chosen = 'opencode') =>
      providerOfKey(key, chosen, presets);
    expect(of('sk-ant-abc')).toBe('anthropic');
    expect(of('sk-or-v1-abc')).toBe('openrouter');
    expect(of(' gsk_abc')).toBe('groq');
    // OpenAI's and DeepSeek's old keys start the same, and others may too.
    expect(of('sk-abc')).toBe('opencode');
    expect(of('')).toBe('opencode');
    // OpenCode's two take the same key: the chosen one stays, and Go comes first otherwise.
    expect(of('oc_sk_abc')).toBe('opencode');
    expect(of('oc_sk_abc', 'openai')).toBe('opencode-go');
    expect(presets.map(({ id }) => id).slice(0, 2)).toEqual([
      'openai',
      'anthropic',
    ]);
  });

  it('goes on where a connection without a model was left', () => {
    const view = {
      enabled: true,
      lastError: null,
      lastTestedAt: 5,
      key: { kind: 'none' },
    };
    const untried = { ...view, lastTestedAt: null };
    const data = {
      providers: [untried, view],
      presets: [],
      defaultModel: null,
    };
    expect(waitingProvider(data as never)).toBe(view);
    expect(
      waitingProvider({
        ...data,
        defaultModel: { providerId: 'x', model: 'y' },
      } as never),
    ).toBeUndefined();
  });

  it('finds models by words, those without tools last', () => {
    const models = [
      { id: 'a/kimi-old', tools: false },
      { id: 'b/kimi-new', tools: true },
      { id: 'c/glm' },
    ];
    expect(modelChoices(models, 'KIMI').map(({ id }) => id)).toEqual([
      'b/kimi-new',
      'a/kimi-old',
    ]);
  });

  it('lists only the OpenCode models that FullDots can ask', () => {
    const model = (id: string, type: string, price?: number) => ({
      id,
      type,
      cost: { text: { input: { price } } },
    });
    expect(
      parseModelList('opencode', {
        data: [
          model('kimi-k3', 'chat', 3),
          model('claude-opus-5', 'chat', 5),
          model('untold', 'chat'),
          // Its free ones answer only its own program.
          model('hy4-flash-free', 'chat', 0),
          model('big-pickle', 'chat', 0),
          model('gpt-image', 'image', 5),
        ],
      }).map(({ id }) => id),
    ).toEqual(['claude-opus-5', 'kimi-k3', 'untold']);
  });
});
