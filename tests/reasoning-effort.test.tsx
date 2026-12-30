// How long a Dot's model may think: saved per Dot, sent in the form of its provider.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ReasoningEffortField } from '../src/client/ReasoningEffortField';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  modelPreset,
  type ModelPresetId,
} from '../src/shared/model-presets.js';
import type { ReasoningEffort } from '../src/shared/reasoning-effort.js';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    baseUrl: '',
    voiceName: 'marin',
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const config = { mode: 'live' as const, baseUrl: '' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  const add = (presetId: ModelPresetId) =>
    workspace.modelProviders.create({
      presetId,
      name: presetId,
      baseUrl: modelPreset(presetId)!.baseUrl!,
      key: { kind: 'stored', value: 'some-key' },
    }).id;
  const dot = () => workspace.dots()[0]!;
  /** What a Dot with this effort asks its provider, and what comes back. */
  const ask = async (
    presetId: ModelPresetId,
    reasoningEffort: ReasoningEffort | null,
    answer = new Response('fine'),
  ) => {
    const bodies: unknown[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return answer.clone();
    });
    const { resolved } = platform.models.forDot({
      model: 'some-model',
      modelProviderId: add(presetId),
      reasoningEffort,
    });
    const response = await resolved.fetch(
      `${resolved.baseURL}/chat/completions`,
      { method: 'POST', body: '{"model":"some-model"}' },
    );
    return { bodies, response };
  };
  return { workspace, platform, app, add, dot, ask };
}

describe('the request', () => {
  it.each<[ModelPresetId, object]>([
    ['openai', { reasoning_effort: 'high' }],
    ['groq', { reasoning_effort: 'high' }],
    ['openrouter', { reasoning: { effort: 'high' } }],
    // Takes the field without using it.
    ['anthropic', {}],
    // Its docs do not name such a setting.
    ['lmstudio', {}],
  ])('has it in the form of %s', async (presetId, setting) => {
    const { bodies } = await install().ask(presetId, 'high');
    expect(bodies).toEqual([{ model: 'some-model', ...setting }]);
  });

  it('is as before without the setting', async () => {
    const { bodies } = await install().ask('openai', null);
    expect(bodies).toEqual([{ model: 'some-model' }]);
  });

  it('does not carry it over to the second model', async () => {
    const t = install();
    const bodies: [string, unknown][] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      const { host } = new URL(String(url));
      bodies.push([host, JSON.parse(String(init?.body))]);
      return host.includes('groq')
        ? new Response('fine')
        : new Response('Down', { status: 500 });
    });
    const { resolved } = t.platform.models.forDot({
      model: 'first',
      modelProviderId: t.add('openrouter'),
      fallbackModel: 'second',
      fallbackProviderId: t.add('groq'),
      reasoningEffort: 'low',
    });
    await resolved.fetch(`${resolved.baseURL}/chat/completions`, {
      method: 'POST',
      body: '{"model":"first"}',
    });
    expect(bodies.at(0)).toEqual([
      'openrouter.ai',
      { model: 'first', reasoning: { effort: 'low' } },
    ]);
    expect(bodies.at(-1)).toEqual(['api.groq.com', { model: 'second' }]);
  });
});

describe('a model that does not take it', () => {
  it('leads to an error that says what to do', async () => {
    const { response } = await install().ask(
      'openai',
      'low',
      Response.json(
        {
          error: {
            message: 'Unrecognized request argument supplied: reasoning_effort',
          },
        },
        { status: 400 },
      ),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      error: {
        message:
          'some-model did not accept the thinking effort “Low”. Choose another one or “Model default” in the settings of this Dot. openai said: HTTP 400: Unrecognized request argument supplied: reasoning_effort',
      },
    });
  });

  it('is not blamed for another error', async () => {
    const { response } = await install().ask(
      'openai',
      'low',
      Response.json({ error: { message: 'Too long' } }, { status: 400 }),
    );
    expect(await response.json()).toEqual({ error: { message: 'Too long' } });
  });
});

describe('the setting', () => {
  it('is saved for a Dot, stays when left out, and is taken away again', async () => {
    const t = install();
    const { id, name, instructions } = t.dot();
    const save = async (more: object) => {
      const response = await t.app.request(`/api/dots/${id}`, {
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
      return [response.status, t.dot().reasoningEffort];
    };
    expect(t.dot().reasoningEffort).toBeNull();
    expect(await save({ reasoningEffort: 'high' })).toEqual([200, 'high']);
    expect(await save({})).toEqual([200, 'high']);
    expect(await save({ reasoningEffort: 'huge' })).toEqual([400, 'high']);
    expect(await save({ reasoningEffort: null })).toEqual([200, null]);
  });

  it('can be chosen for a new Dot', async () => {
    const t = install();
    const response = await t.app.request('/api/dots', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        spaceId: t.dot().spaceId,
        name: 'Thinker',
        instructions: 'Think.',
        researchAllowed: false,
        memoryAllowed: false,
        reasoningEffort: 'medium',
      }),
    });
    expect(await response.json()).toMatchObject({ reasoningEffort: 'medium' });
  });
});

describe('the field', () => {
  async function show(providerId: string | null) {
    vi.stubGlobal('fetch', async () =>
      Response.json({
        providers: [
          { id: 'a', name: 'My Claude', presetId: 'anthropic' },
          { id: 'o', name: 'OpenAI', presetId: 'openai' },
        ],
        defaultModel: { providerId: 'a', model: 'some-model' },
      }),
    );
    const onChange = vi.fn();
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(
        <ReasoningEffortField
          value="low"
          onChange={onChange}
          providerId={providerId}
        />,
      );
    });
    cleanups.push(async () => act(() => view.unmount()));
    return { select: view.root.findByType('select'), view, onChange };
  }

  it('offers the levels where the provider takes them', async () => {
    const { select, onChange } = await show('o');
    expect(select.props).toMatchObject({ value: 'low', disabled: false });
    act(() => {
      select.props.onChange({ target: { value: 'high' } });
      select.props.onChange({ target: { value: '' } });
    });
    expect(onChange.mock.calls).toEqual([['high'], [null]]);
  });

  it('says so where it does not, also for the default provider', async () => {
    const { select, view } = await show(null);
    expect(select.props).toMatchObject({ value: '', disabled: true });
    expect(JSON.stringify(view.toJSON())).toContain('My Claude');
  });
});
