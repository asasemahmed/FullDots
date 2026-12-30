import { chat } from '@tanstack/ai';
import { afterEach, expect, it, vi } from 'vitest';
import {
  ModelProviderRegistry,
  parseModelList,
  providerFetch,
} from '../src/server/model-providers.js';
import { httpErrorText } from '../src/server/provider-error.js';
import {
  modelPreset,
  type ModelPresetId,
} from '../src/shared/model-presets.js';

afterEach(() => vi.useRealTimers());

const registry = (fetch: typeof globalThis.fetch, baseUrl: string) =>
  new ModelProviderRegistry(
    {
      list: () => [],
      get: () => undefined,
      getDefaultModel: () => undefined,
    } as never,
    { env: { apiKey: 'test-key', baseUrl, model: 'm' }, fetch } as never,
  );

/** What the chat hears from a turn, through the real model library. */
async function errorOf(fetch: typeof globalThis.fetch, baseUrl: string) {
  const models = registry(fetch, baseUrl);
  const stream = chat({
    adapter: models.adapterFor(models.resolve({})),
    threadId: 'provider-errors',
    messages: [{ role: 'user', content: 'hi' }],
  });
  try {
    for await (const chunk of stream)
      if (chunk.type === 'RUN_ERROR')
        return String((chunk as { message?: string }).message);
  } catch (error) {
    return (error as Error).message;
  }
  return '';
}

const lost = (code: string) => () =>
  Promise.reject(new TypeError('fetch failed', { cause: { code } }));

it('says which program is not running, instead of “Connection error.”', async () => {
  const fetch = vi.fn(lost('ECONNREFUSED'));
  expect(await errorOf(fetch, 'http://localhost:11434/v1')).toContain(
    'Could not connect to localhost:11434. Is Ollama running?',
  );
  // One more try, and no more.
  expect(fetch).toHaveBeenCalledTimes(2);
});

it('says that a hosted provider could not be reached', async () => {
  expect(
    await errorOf(lost('ENOTFOUND'), 'https://api.groq.com/openai/v1'),
  ).toContain('could not be reached at api.groq.com');
});

it('shows the title of an HTML error page, not the page', async () => {
  const text = await errorOf(
    async () =>
      new Response(
        '<!DOCTYPE html><html><title>Bad gateway</title><body>long</body></html>',
        { status: 403 },
      ),
    'https://api.groq.com/openai/v1',
  );
  expect(text).toContain('Bad gateway');
  expect(text).not.toContain('<');
});

it('finds the reason in the forms of Gemini and OpenRouter', async () => {
  const say = (body: unknown) =>
    httpErrorText(Response.json(body, { status: 400 }));
  expect(await say([{ error: { message: 'API key not valid' } }])).toBe(
    'HTTP 400: API key not valid',
  );
  expect(
    await say({
      error: {
        message: 'Provider returned error',
        metadata: {
          provider_name: 'Acme',
          raw: '{"error":{"message":"Too many images"}}',
        },
      },
    }),
  ).toBe('HTTP 400: Provider returned error (Acme: Too many images)');
});

const send = async (
  presetId: ModelPresetId,
  body: object,
  ...answers: (() => Response)[]
) => {
  const sent: Record<string, unknown>[] = [];
  const url = modelPreset(presetId)!.baseUrl ?? 'https://gateway.example/v1';
  const response = await providerFetch(modelPreset(presetId)!, url, {
    fetch: async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)));
      return answers[sent.length - 1]!();
    },
    retryDelaysMs: [0, 0, 0],
  })(`${url}/chat/completions`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
  return { sent, status: response.status };
};
const refuse =
  (status: number, error: object, headers = {}) =>
  () =>
    Response.json({ error }, { status, headers });
const ok = () => Response.json({});

it('renames the token limit for a gateway that asks for it', async () => {
  const { sent, status } = await send(
    'custom',
    { model: 'gpt', max_tokens: 5 },
    refuse(400, { message: "Use 'max_completion_tokens' instead." }),
    ok,
  );
  expect(status).toBe(200);
  expect(sent[1]).toEqual({ model: 'gpt', max_completion_tokens: 5 });
});

it('asks Groq again after a tool call it could not read, once', async () => {
  const broken = refuse(400, { code: 'tool_use_failed' });
  expect(await send('groq', {}, broken, ok)).toMatchObject({ status: 200 });
  expect((await send('groq', {}, broken, broken)).status).toBe(400);
});

it('does not try again when a quota is used up or the wait is long', async () => {
  const usedUp = refuse(429, { code: 'insufficient_quota' });
  expect((await send('openai', {}, usedUp)).sent).toHaveLength(1);
  const later = refuse(429, { message: 'Later' }, { 'retry-after': '600' });
  expect((await send('openai', {}, later)).sent).toHaveLength(1);
});

it('gives Mistral ids it takes, the same for a call and its result', async () => {
  const { sent } = await send(
    'mistral',
    {
      messages: [
        { role: 'user', content: 'hi' },
        { role: 'assistant', tool_calls: [{ id: 'call_abc123', type: 'x' }] },
        { role: 'tool', tool_call_id: 'call_abc123' },
        { role: 'tool', tool_call_id: 'Abc123xyz' },
      ],
    },
    ok,
  );
  const [first, call, result, own] = sent[0]!.messages as {
    tool_call_id: string;
    tool_calls: { id: string }[];
  }[];
  expect(first).toEqual({ role: 'user', content: 'hi' });
  expect(call!.tool_calls[0]!.id).toMatch(/^[a-z\d]{9}$/);
  expect(result!.tool_call_id).toBe(call!.tool_calls[0]!.id);
  expect(own!.tool_call_id).toBe('Abc123xyz');
});

it('knows a provider in .env by its address', () => {
  const presetOf = (baseUrl: string) =>
    registry(fetch, baseUrl).resolve({}).preset.id;
  expect(presetOf('https://api.deepseek.com/v1')).toBe('deepseek');
  expect(presetOf('http://ollama:11434/v1')).toBe('ollama');
  expect(presetOf('https://api.openai.com/v1')).toBe('openai');
  expect(presetOf('https://llm.example.com/v1')).toBe('custom');
});

it('leaves out models that cannot chat', () => {
  const ids = [
    'gpt-5',
    'text-embedding-3-small',
    'nomic-embed-text',
    'whisper-large-v3',
    'gpt-4o-mini-tts',
    'gpt-image-1',
    'mistral-large',
  ];
  expect(
    parseModelList('openai', { data: ids.map((id) => ({ id })) }).map(
      ({ id }) => id,
    ),
  ).toEqual(['gpt-5', 'mistral-large']);
});
