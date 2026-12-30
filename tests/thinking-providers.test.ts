// Providers whose models think in a way of their own: DeepSeek and Mistral.
import { chat, maxIterations } from '@tanstack/ai';
import { openaiCompatibleText } from '@tanstack/ai-openai/compatible';
import { describe, expect, it } from 'vitest';
import { providerFetch } from '../src/server/model-providers.js';
import {
  modelPreset,
  type ModelPresetId,
} from '../src/shared/model-presets.js';

const thinking = (text: string) => ({
  type: 'thinking',
  thinking: [{ type: 'text', text }],
});
const stream = (contents: unknown[]) =>
  new Response(
    [
      ...contents.map((content) => ({
        choices: [{ index: 0, delta: { content }, finish_reason: null }],
      })),
      { choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
    ]
      .map((chunk) => `data: ${JSON.stringify(chunk)}\n\n`)
      .join('') + 'data: [DONE]\n\n',
    { headers: { 'content-type': 'text/event-stream; charset=utf-8' } },
  );

/** The fetch of a provider that gives this answer, and the requests it got. */
function provider(id: ModelPresetId, answer: () => Response) {
  const preset = modelPreset(id)!;
  const bodies: Record<string, unknown>[] = [];
  const fetch = providerFetch(preset, preset.baseUrl!, {
    fetch: (async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)) as Record<string, unknown>);
      return answer();
    }) as typeof globalThis.fetch,
  });
  const ask = (body: object) =>
    fetch(`${preset.baseUrl}/chat/completions`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  return { preset, bodies, fetch, ask };
}

describe('DeepSeek', () => {
  it('is told not to think, unless the request says otherwise', async () => {
    const { ask, bodies } = provider('deepseek', () => stream(['Hi']));
    await ask({ model: 'deepseek-flash' });
    await ask({ model: 'deepseek-flash', thinking: { type: 'enabled' } });
    expect(bodies.map((body) => body.thinking)).toEqual([
      { type: 'disabled' },
      { type: 'enabled' },
    ]);
  });

  it('is the only one that gets this field', async () => {
    const { ask, bodies } = provider('openai', () => stream(['Hi']));
    await ask({ model: 'gpt-5' });
    expect(bodies).toEqual([{ model: 'gpt-5' }]);
  });
});

describe('Mistral', () => {
  const answer = [
    [thinking('Two and ')],
    [thinking('two.'), { type: 'text', text: 'It ' }],
    'is ',
    [{ type: 'text', text: 'four.' }],
  ];

  it('is read by the model library, with the thinking beside the text', async () => {
    const { preset, fetch } = provider('mistral', () => stream(answer));
    const events = chat({
      adapter: openaiCompatibleText('mistral-large-4', {
        apiKey: 'key',
        baseURL: preset.baseUrl!,
        api: 'chat-completions',
        fetch,
      }),
      promptCache: 'none',
      threadId: 'thread',
      messages: [{ role: 'user', content: 'Two and two?' }],
      agentLoopStrategy: maxIterations(1),
    });
    const seen: Record<string, string> = {};
    let last = '';
    for await (const event of events) {
      last = event.type;
      if ('delta' in event && typeof event.delta === 'string')
        seen[event.type] = (seen[event.type] ?? '') + event.delta;
    }
    expect(last).toBe('RUN_FINISHED');
    expect(seen).toMatchObject({
      TEXT_MESSAGE_CONTENT: 'It is four.',
      REASONING_MESSAGE_CONTENT: 'Two and two.',
    });
  });

  it('is read in one piece too', async () => {
    const { ask } = provider('mistral', () =>
      Response.json({
        choices: [
          {
            message: {
              role: 'assistant',
              content: [thinking('Hm.'), { type: 'text', text: 'Four.' }],
            },
          },
        ],
        usage: { total_tokens: 5 },
      }),
    );
    expect(await (await ask({})).json()).toEqual({
      choices: [
        {
          message: {
            role: 'assistant',
            content: 'Four.',
            reasoning_content: 'Hm.',
          },
        },
      ],
      usage: { total_tokens: 5 },
    });
  });

  it('keeps the error of a refused request', async () => {
    const { ask } = provider('mistral', () =>
      Response.json({ message: 'Wrong model' }, { status: 422 }),
    );
    const response = await ask({});
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ message: 'Wrong model' });
  });
});
