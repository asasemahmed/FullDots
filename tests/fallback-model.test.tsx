// The second model of a Dot: it answers when the first one is down, and only then.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ModelPicker } from '../src/client/ModelPicker';
import { createApp } from '../src/server/app.js';
import { withFallback } from '../src/server/fallback-model.js';
import type { ResolvedModel } from '../src/server/model-providers.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { modelPreset } from '../src/shared/model-presets.js';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

type Answer = Response | Error | (() => Response | Promise<Response>);

/** A model whose provider gives these answers, the last one again and again. */
function model(
  name: string,
  answers: Answer[],
  more: Partial<ResolvedModel> = {},
) {
  const requests: { url: string; init: RequestInit }[] = [];
  const resolved: ResolvedModel = {
    providerId: name.toLowerCase(),
    providerName: name,
    model: `${name.toLowerCase()}-1`,
    baseURL: `https://${name.toLowerCase()}.invalid/v1`,
    apiKey: `key-of-${name}`,
    maxTokensKey: 'max_tokens',
    preset: modelPreset('custom')!,
    defaultHeaders: {},
    fetch: async (url, init) => {
      const answer = answers[Math.min(requests.length, answers.length - 1)]!;
      requests.push({ url: String(url), init: init! });
      if (answer instanceof Error) throw answer;
      return answer instanceof Response ? answer.clone() : answer();
    },
    ...more,
  };
  return { resolved, requests };
}
const failing = (status: number, message = 'Down') =>
  Response.json({ error: { message } }, { status });
const fine = () => new Response('fine');
const offline = () => new TypeError('fetch failed (ECONNREFUSED)');

const body = {
  model: 'first-1',
  max_completion_tokens: 900,
  stream: true,
  messages: [
    { role: 'system', content: 'Be brief.' },
    {
      role: 'user',
      content: [
        { type: 'text', text: 'What is this?' },
        { type: 'image_url', image_url: { url: 'data:image/png;base64,AA' } },
      ],
    },
  ],
};
const request = (signal?: AbortSignal): RequestInit => ({
  method: 'POST',
  headers: { authorization: 'Bearer key-of-First', 'x-first': 'yes' },
  body: JSON.stringify(body),
  ...(signal ? { signal } : {}),
});

describe('a model with a fallback', () => {
  function pair(
    firstAnswers: Answer[],
    secondAnswers: Answer[] = [fine()],
    options: { images?: boolean; answerWithinMs?: number } = {},
  ) {
    const first = model('First', firstAnswers, {
      maxTokensKey: 'max_completion_tokens',
    });
    const second = model('Second', secondAnswers, {
      defaultHeaders: { 'x-second': 'yes' },
    });
    const onSwitch = vi.fn();
    const turn = withFallback({
      first: first.resolved,
      second: second.resolved,
      images: false,
      onSwitch,
      ...options,
    });
    const ask = (signal?: AbortSignal) =>
      turn.resolved.fetch(
        'https://first.invalid/v1/chat/completions',
        request(signal),
      );
    return { first, second, turn, onSwitch, ask };
  }

  it.each([
    [failing(429), 'is busy or over its limit (HTTP 429)'],
    [failing(500), 'is not available (HTTP 500)'],
    [failing(503), 'is not available (HTTP 503)'],
    [failing(529), 'is not available (HTTP 529)'],
    [failing(408), 'is not available (HTTP 408)'],
    [offline(), 'could not be reached'],
  ])('goes to the second model after %o', async (answer, why) => {
    const t = pair([answer]);
    expect(await (await t.ask()).text()).toBe('fine');
    expect(t.turn.answering().model).toBe('second-1');
    expect(t.onSwitch).toHaveBeenCalledExactlyOnceWith(
      `Answered by second-1 (Second), because First ${why}`,
    );
  });

  it.each([400, 401, 403, 404, 422, 501])(
    'shows the error of a request that is wrong (HTTP %i)',
    async (status) => {
      const t = pair([failing(status)]);
      expect((await t.ask()).status).toBe(status);
      expect(t.second.requests).toEqual([]);
      expect(t.turn.answering().model).toBe('first-1');
    },
  );

  it('shows an address that FullDots refuses, and stops when the owner stops', async () => {
    const refused = pair([new Error('Refused request to http://10.0.0.1')]);
    await expect(refused.ask()).rejects.toThrow('Refused');
    const stop = new AbortController();
    const stopped = pair([
      () => {
        stop.abort();
        throw offline();
      },
    ]);
    await expect(stopped.ask(stop.signal)).rejects.toThrow();
    for (const { second } of [refused, stopped])
      expect(second.requests).toEqual([]);
  });

  it('gives the second provider its own key and nothing of the first', async () => {
    const t = pair([failing(503)]);
    await t.ask();
    const [{ url, init }] = t.second.requests as [
      { url: string; init: RequestInit },
    ];
    expect(url).toBe('https://second.invalid/v1/chat/completions');
    expect(Object.fromEntries(new Headers(init.headers))).toEqual({
      authorization: 'Bearer key-of-Second',
      'content-type': 'application/json',
      'x-second': 'yes',
    });
    expect(JSON.parse(String(init.body))).toEqual({
      model: 'second-1',
      max_tokens: 900,
      stream: true,
      messages: [
        body.messages[0],
        {
          role: 'user',
          content: [
            { type: 'text', text: 'What is this?' },
            {
              type: 'text',
              text: 'An image was here. This model cannot look at images.',
            },
          ],
        },
      ],
    });
  });

  it('leaves images for a second model that sees them', async () => {
    const t = pair([failing(503)], [fine()], { images: true });
    await t.ask();
    expect(JSON.parse(String(t.second.requests[0]!.init.body))).toMatchObject({
      messages: body.messages,
    });
  });

  it('stays with the second model for the rest of the turn', async () => {
    const t = pair([fine(), failing(503), fine()]);
    await t.ask();
    expect(t.turn.answering().model).toBe('first-1');
    await t.ask();
    await t.ask();
    expect(t.first.requests).toHaveLength(2);
    expect(t.second.requests).toHaveLength(2);
    expect(t.onSwitch).toHaveBeenCalledOnce();
  });

  it('does not wait forever for the first word, but never cuts an answer off', async () => {
    const silent = (signal: AbortSignal) =>
      new Promise<Response>((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason as Error)),
      );
    const t = pair([fine()], [fine()], { answerWithinMs: 20 });
    await t.ask();
    const { signal } = t.first.requests[0]!.init;
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(signal!.aborted).toBe(false);

    const quiet = pair(
      [() => silent(quiet.first.requests[0]!.init.signal!)],
      [fine()],
      {
        answerWithinMs: 20,
      },
    );
    await quiet.ask();
    expect(quiet.onSwitch).toHaveBeenCalledExactlyOnceWith(
      'Answered by second-1 (Second), because First did not answer in time',
    );
  });

  it.each([
    [
      failing(401, 'Wrong key'),
      401,
      'did not answer either (HTTP 401: Wrong key)',
    ],
    [offline(), 503, 'could not be reached'],
  ])('names both when both fail', async (answer, status, why) => {
    const t = pair([failing(503)], [answer]);
    const response = await t.ask();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({
      error: {
        message: `First is not available (HTTP 503). The fallback Second ${why}.`,
      },
    });
    expect(t.onSwitch).not.toHaveBeenCalled();
  });
});

function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'first-key',
    model: 'first-1',
    baseUrl: 'https://first.invalid/v1',
    voiceName: 'marin',
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const provider = workspace.modelProviders.create({
    presetId: 'custom',
    name: 'Second',
    baseUrl: 'https://second.example/v1',
    key: { kind: 'stored', value: 'second-key' },
  });
  const dot = () => workspace.dots()[0]!;
  const config = { mode: 'live' as const, baseUrl: 'https://first.invalid' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  return { store, workspace, platform, provider, dot, app };
}

describe('a turn of a Dot with a fallback', () => {
  it('goes on with the second model, does no step twice and says so', async () => {
    const t = install();
    t.workspace.setFallbackModel(t.dot().id, {
      providerId: t.provider.id,
      model: 'second-1',
    });
    t.workspace.bindThread('chat', t.dot().id, 'Prices');
    const task = t.store.createTask('Save the prices.', {
      intervalSeconds: 3600,
    });
    t.workspace.bindTask(task.id, 'chat');
    const usage = { prompt_tokens: 100, completion_tokens: 10 };
    const asked: { host: string; key: string | null }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const { host } = new URL(String(url));
      asked.push({
        host,
        key: new Headers(init?.headers).get('authorization'),
      });
      if (host === 'second.example')
        return completion(
          { role: 'assistant', content: 'Saved.' },
          'stop',
          usage,
        );
      if (asked.length > 1) return failing(503);
      return completion(
        {
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: 'call_0',
              type: 'function',
              function: {
                name: 'create_space_page',
                arguments: '{"title":"Prices","content":"Ten"}',
              },
            },
          ],
        },
        'tool_calls',
        usage,
      );
    });
    await t.platform.turn(
      'chat',
      'Save the prices.',
      new AbortController().signal,
      { source: 'task', ref: task.id },
    );
    const first = { host: 'first.invalid', key: 'Bearer first-key' };
    expect(asked).toEqual([
      first,
      first,
      first,
      { host: 'second.example', key: 'Bearer second-key' },
    ]);
    expect(
      t.workspace.pages
        .list(t.dot().spaceId)
        .filter(({ title }) => title === 'Prices'),
    ).toHaveLength(1);
    const line =
      'Answered by second-1 (Second), because Default (from .env) is not available (HTTP 503)';
    expect(t.workspace.receipts.list('chat')[0]!.lines).toEqual([
      { state: 'done', text: 'Created the page “Prices”', inSpace: true },
      { state: 'switched', text: line },
    ]);
    expect(t.store.detail(task.id)!.events.map(({ text }) => text)).toContain(
      line,
    );
    expect(
      t.workspace.costs.models().map(({ model: id, tokens }) => [id, tokens]),
    ).toEqual(
      expect.arrayContaining([
        ['first-1', { input: 100, cachedInput: 0, output: 10 }],
        ['second-1', { input: 100, cachedInput: 0, output: 10 }],
      ]),
    );
  });

  it('keeps its own model when the fallback cannot be used', () => {
    const t = install();
    const choose = (providerId: string, id: string) => {
      t.workspace.setFallbackModel(t.dot().id, { providerId, model: id });
      return t.platform.models.forDot(t.dot()).resolved;
    };
    expect(choose('gone', 'second-1')).toMatchObject({
      model: 'first-1',
      warning: 'The provider of its fallback model no longer exists.',
    });
    t.workspace.modelProviders.update(t.provider.id, { enabled: false });
    expect(choose(t.provider.id, 'second-1')).toMatchObject({
      model: 'first-1',
      warning: expect.stringContaining('disabled'),
    });
    expect(choose('env', 'first-1').warning).toBeUndefined();
  });
});

describe('choosing a fallback', () => {
  it('needs a provider and a model, and stays when it is left out', async () => {
    const t = install();
    const { id, name, instructions } = t.dot();
    const save = (more: object) =>
      t.app.request(`/api/dots/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          instructions,
          researchAllowed: true,
          memoryAllowed: true,
          ...more,
        }),
      });
    const both = {
      fallbackModel: 'second-1',
      fallbackProviderId: t.provider.id,
    };
    expect((await save({ fallbackModel: 'second-1' })).status).toBe(400);
    expect((await save({ ...both, fallbackProviderId: 'gone' })).status).toBe(
      400,
    );
    expect(await (await save(both)).json()).toMatchObject(both);
    expect(await (await save({})).json()).toMatchObject(both);
    expect(
      await (
        await save({ fallbackModel: null, fallbackProviderId: null })
      ).json(),
    ).toMatchObject({ fallbackModel: null, fallbackProviderId: null });
  });

  it('takes the first match when the owner types and presses Enter', () => {
    vi.stubGlobal('document', {
      addEventListener: () => {},
      removeEventListener: () => {},
      getElementById: () => null,
    });
    const onChange = vi.fn();
    let view!: ReactTestRenderer;
    act(() => {
      view = create(
        <ModelPicker
          value={{ providerId: null, model: '' }}
          onChange={onChange}
          initialOpen
          initialData={{
            default: 'First · first-1',
            providers: [
              {
                id: 'p2',
                name: 'Second',
                presetId: 'custom',
                models: [{ id: 'second-1' }, { id: 'second-2' }],
              },
            ],
          }}
        />,
      );
    });
    const search = () => view.root.findByProps({ role: 'combobox' });
    act(() => search().props.onChange({ target: { value: 'second-2' } }));
    act(() =>
      search().props.onKeyDown({
        key: 'Enter',
        nativeEvent: {},
        preventDefault: () => {},
      }),
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith({
      providerId: 'p2',
      model: 'second-2',
    });
  });

  it('says in the form that there is none', () => {
    let view!: ReactTestRenderer;
    act(() => {
      view = create(
        <ModelPicker
          value={{ providerId: null, model: '' }}
          onChange={() => {}}
          none={{ title: 'No other model', detail: 'It stops.' }}
        />,
      );
    });
    expect(JSON.stringify(view.toJSON())).toContain('No other model');
  });
});
