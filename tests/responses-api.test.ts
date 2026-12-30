// OpenAI's Responses API behind the Chat Completions the rest of FullDots speaks.
import { chat, maxIterations, toolDefinition } from '@tanstack/ai';
import { openaiCompatibleText } from '@tanstack/ai-openai/compatible';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { Platform } from '../src/server/platform.js';
import { withResponsesApi } from '../src/server/responses-api/fetch.js';
import { Reasoning } from '../src/server/responses-api/reasoning.js';
import {
  toResponsesRequest,
  type ChatRequest,
} from '../src/server/responses-api/request.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';

const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0)) await cleanup();
});

const REFUSAL =
  "Function tools with reasoning_effort are not supported for gpt-6-astra in /v1/chat/completions. To use function tools, use /v1/responses or set reasoning_effort to 'none'.";
const refusal = (message = REFUSAL, status = 400) =>
  Response.json(
    { error: { message, type: 'invalid_request_error' } },
    { status },
  );

type Event = { type: string } & Record<string, unknown>;
const reply = (more: Record<string, unknown> = {}) => ({
  id: 'resp_1',
  object: 'response',
  created_at: 1,
  model: 'gpt-6-astra',
  status: 'completed',
  output: [],
  usage: {
    input_tokens: 120,
    input_tokens_details: { cached_tokens: 100 },
    output_tokens: 30,
    output_tokens_details: { reasoning_tokens: 20 },
    total_tokens: 150,
  },
  ...more,
});
const events = (list: Event[], pieceSize = 50) => {
  const bytes = new TextEncoder().encode(
    list
      .map(
        (event, index) =>
          `event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number: index })}\n\n`,
      )
      .join(''),
  );
  // In pieces, as a network delivers it: an event or a letter can be cut in two.
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let at = 0; at < bytes.length; at += pieceSize)
          controller.enqueue(bytes.slice(at, at + pieceSize));
        controller.close();
      },
    }),
    { headers: { 'content-type': 'text/event-stream' } },
  );
};
const begin: Event = { type: 'response.created', response: reply() };
const end: Event = { type: 'response.completed', response: reply() };
const text = (delta: string, place = 0): Event => ({
  type: 'response.output_text.delta',
  item_id: 'msg_1',
  output_index: place,
  content_index: 0,
  delta,
  logprobs: [],
});
const thought = (id: string, place: number): Event => ({
  type: 'response.output_item.done',
  output_index: place,
  item: {
    type: 'reasoning',
    id,
    summary: [],
    encrypted_content: `secret of ${id}`,
  },
});
const call = (
  callId: string,
  name: string,
  args: string,
  place: number,
  { deltas = true } = {},
): Event[] => {
  const item = {
    type: 'function_call',
    id: `fc_${callId}`,
    call_id: callId,
    name,
  };
  return [
    {
      type: 'response.output_item.added',
      output_index: place,
      item: { ...item, arguments: '', status: 'in_progress' },
    },
    ...(deltas
      ? [args.slice(0, 4), args.slice(4)].map((delta) => ({
          type: 'response.function_call_arguments.delta',
          item_id: item.id,
          output_index: place,
          delta,
        }))
      : []),
    {
      type: 'response.output_item.done',
      output_index: place,
      item: { ...item, arguments: args, status: 'completed' },
    },
  ];
};

/** A provider with these answers, in order. */
function provider(...answers: Response[]) {
  const requests: { url: string; body: Record<string, unknown> }[] = [];
  const fetch = async (url: unknown, init?: RequestInit) => {
    requests.push({
      url: String(url),
      body: JSON.parse(String(init?.body)) as Record<string, unknown>,
    });
    return answers[requests.length - 1]!;
  };
  return { requests, fetch: fetch as typeof globalThis.fetch };
}
const URL_CHAT = 'https://api.openai.com/v1/chat/completions';
const ask = (fetch: typeof globalThis.fetch, body: Partial<ChatRequest> = {}) =>
  fetch(URL_CHAT, {
    method: 'POST',
    headers: { authorization: 'Bearer key', 'content-length': '9' },
    body: JSON.stringify({
      model: 'gpt-6-astra',
      stream: true,
      messages: [{ role: 'user', content: 'Hi' }],
      ...body,
    }),
  });
const chunksOf = async (response: Response) =>
  (await response.text())
    .split('\n\n')
    .filter(Boolean)
    .map((line) => line.replace('data: ', ''))
    .map((data) =>
      data === '[DONE]' ? data : (JSON.parse(data) as Record<string, unknown>),
    );

describe('which API a model is asked through', () => {
  it('goes on with the Responses API once a model asks for it, and remembers', async () => {
    const { requests, fetch } = provider(
      refusal(),
      events([begin, text('Hello'), end]),
      events([begin, text('Again'), end]),
    );
    const refused = new Set<string>();
    const first = await ask(withResponsesApi(fetch, refused, 'openai astra'));
    expect(await first.text()).toContain('"content":"Hello"');
    // The next turn has a new function, and the same memory.
    await ask(withResponsesApi(fetch, refused, 'openai astra'));
    expect(requests.map(({ url }) => url.replace(/.*\/v1/, ''))).toEqual([
      '/chat/completions',
      '/responses',
      '/responses',
    ]);
    expect(refused).toEqual(new Set(['openai astra']));
  });

  it('knows the refusal of a model that has no chat at all', async () => {
    const { requests, fetch } = provider(
      refusal(
        'This model is only supported in v1/responses and not in v1/chat/completions.',
        404,
      ),
      events([begin, text('Hello'), end]),
    );
    const answer = await ask(withResponsesApi(fetch, new Set(), 'a'));
    expect(answer.ok).toBe(true);
    expect(requests).toHaveLength(2);
  });

  it.each([
    ['a wrong request', refusal('Unknown parameter: foo.')],
    ['a wrong model', refusal('The model does not exist.', 404)],
    ['a wrong key that names the other API', refusal(REFUSAL, 401)],
    ['an answer', new Response('data: [DONE]\n\n')],
  ])('leaves %s alone', async (_, answer) => {
    const { requests, fetch } = provider(answer);
    const refused = new Set<string>();
    const got = await ask(withResponsesApi(fetch, refused, 'a'));
    expect(got).toBe(answer);
    expect(got.bodyUsed).toBe(false);
    expect(requests).toHaveLength(1);
    expect(refused.size).toBe(0);
  });

  it('shows the first refusal when a server has no Responses API', async () => {
    const refused = new Set<string>();
    const { fetch } = provider(refusal(), refusal('Not found', 404));
    const answer = await ask(withResponsesApi(fetch, refused, 'a'));
    expect(await answer.text()).toContain('use /v1/responses');
    expect(refused.size).toBe(0);
  });

  it('passes on that the provider is busy, so that a second model can take over', async () => {
    const { fetch } = provider(refusal(), refusal('Slow down', 429));
    const answer = await ask(withResponsesApi(fetch, new Set(), 'a'));
    expect(answer.status).toBe(429);
  });
});

describe('the request', () => {
  const convert = (chatRequest: Partial<ChatRequest>, reasoning?: Reasoning) =>
    JSON.parse(
      JSON.stringify(
        toResponsesRequest(
          { model: 'gpt-6-astra', messages: [], ...chatRequest },
          reasoning ?? new Reasoning(),
        ),
      ),
    ) as Record<string, unknown>;

  it('carries the conversation, with images, tool calls and their results', () => {
    expect(
      convert({
        stream: true,
        max_completion_tokens: 2200,
        reasoning_effort: 'low',
        messages: [
          { role: 'system', content: 'Be brief.' },
          { role: 'system', content: 'Be kind.' },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'What is this?' },
              {
                type: 'image_url',
                image_url: { url: 'data:image/png;base64,AA' },
              },
            ],
          },
          {
            role: 'assistant',
            content: 'Let me look.',
            tool_calls: [
              { id: 'a', function: { name: 'look', arguments: '{"at":1}' } },
              { id: 'b', function: { name: 'look', arguments: '{"at":2}' } },
            ],
          },
          { role: 'tool', tool_call_id: 'a', content: 'A cat' },
          { role: 'tool', tool_call_id: 'b', content: 'A dog' },
          { role: 'assistant', content: 'A cat and a dog.' },
          { role: 'user', content: 'Thanks' },
        ],
        tools: [
          {
            function: {
              name: 'look',
              description: 'Looks.',
              parameters: { type: 'object' },
            },
          },
          { function: { name: 'sure', strict: true } },
        ],
      }),
    ).toEqual({
      model: 'gpt-6-astra',
      instructions: 'Be brief.\nBe kind.',
      input: [
        {
          role: 'user',
          content: [
            { type: 'input_text', text: 'What is this?' },
            {
              type: 'input_image',
              image_url: 'data:image/png;base64,AA',
              detail: 'auto',
            },
          ],
        },
        { role: 'assistant', content: 'Let me look.' },
        {
          type: 'function_call',
          call_id: 'a',
          name: 'look',
          arguments: '{"at":1}',
        },
        {
          type: 'function_call',
          call_id: 'b',
          name: 'look',
          arguments: '{"at":2}',
        },
        { type: 'function_call_output', call_id: 'a', output: 'A cat' },
        { type: 'function_call_output', call_id: 'b', output: 'A dog' },
        { role: 'assistant', content: 'A cat and a dog.' },
        { role: 'user', content: 'Thanks' },
      ],
      tools: [
        {
          type: 'function',
          name: 'look',
          description: 'Looks.',
          parameters: { type: 'object' },
          strict: false,
        },
        { type: 'function', name: 'sure', strict: true },
      ],
      max_output_tokens: 2200,
      reasoning: { effort: 'low' },
      stream: true,
      store: false,
      include: ['reasoning.encrypted_content'],
    });
  });

  it('never lets the provider keep the reply, and respects its smallest limit', () => {
    expect(convert({ max_tokens: 5, tool_choice: 'auto' })).toEqual({
      model: 'gpt-6-astra',
      input: [],
      tool_choice: 'auto',
      max_output_tokens: 16,
      store: false,
      include: ['reasoning.encrypted_content'],
    });
    expect(
      convert({ tool_choice: { function: { name: 'look' } } }).tool_choice,
    ).toEqual({ type: 'function', name: 'look' });
  });
});

describe('the reply', () => {
  const through = (list: Event[], pieceSize?: number) =>
    ask(
      withResponsesApi(
        provider(events(list, pieceSize)).fetch,
        new Set(['a']),
        'a',
      ),
    );

  it.each([1, 7, 100_000])(
    'arrives as chunks, in pieces of %i bytes',
    async (pieceSize) => {
      const chunks = await chunksOf(
        await through([begin, text('Grüße, '), text('🐧'), end], pieceSize),
      );
      const head = {
        id: 'resp_1',
        created: 1,
        model: 'gpt-6-astra',
        object: 'chat.completion.chunk',
      };
      const choice = (delta: unknown, finish: string | null = null) => ({
        ...head,
        choices: [{ index: 0, delta, finish_reason: finish }],
      });
      expect(chunks).toEqual([
        choice({ content: 'Grüße, ' }),
        choice({ content: '🐧' }),
        choice({}, 'stop'),
        {
          ...head,
          choices: [],
          usage: {
            prompt_tokens: 120,
            completion_tokens: 30,
            total_tokens: 150,
            prompt_tokens_details: { cached_tokens: 100 },
            completion_tokens_details: { reasoning_tokens: 20 },
          },
        },
        '[DONE]',
      ]);
    },
  );

  it.each([
    ['max_output_tokens', 'length'],
    ['content_filter', 'content_filter'],
  ])('says why it was cut off: %s', async (reason, finish) => {
    const body = await (
      await through([
        begin,
        text('Half'),
        {
          type: 'response.incomplete',
          response: reply({ incomplete_details: { reason } }),
        },
      ])
    ).text();
    expect(body).toContain(`"finish_reason":"${finish}"`);
  });

  it('comes whole for a request that does not stream', async () => {
    const { requests, fetch } = provider(
      Response.json(
        reply({
          output: [
            { type: 'reasoning', id: 'rs_1', summary: [] },
            {
              type: 'message',
              content: [
                { type: 'output_text', text: 'One. ' },
                { type: 'refusal', refusal: 'Not two.' },
              ],
            },
            {
              type: 'function_call',
              call_id: 'a',
              name: 'look',
              arguments: '{}',
            },
          ],
        }),
      ),
    );
    const answer = await ask(withResponsesApi(fetch, new Set(['a']), 'a'), {
      stream: undefined,
    });
    expect(await answer.json()).toMatchObject({
      choices: [
        {
          message: {
            role: 'assistant',
            content: 'One. Not two.',
            tool_calls: [
              {
                id: 'a',
                type: 'function',
                function: { name: 'look', arguments: '{}' },
              },
            ],
          },
          finish_reason: 'tool_calls',
        },
      ],
      usage: { prompt_tokens: 120, completion_tokens: 30 },
    });
    expect(requests[0]!.body).not.toHaveProperty('stream');
  });
});

describe('a turn with the model library', () => {
  const look = toolDefinition({
    name: 'look',
    description: 'Looks at a place.',
    inputSchema: z.object({ at: z.string(), close: z.boolean().optional() }),
  }).server(async ({ at }) => `Seen ${at}`);

  /** What a turn yields, without ids and times, and the requests it made. */
  async function turn(
    api: 'chat-completions' | 'responses',
    answers: Response[],
  ) {
    const { requests, fetch } = provider(...answers);
    const stream = chat({
      adapter: openaiCompatibleText('gpt-6-astra', {
        apiKey: 'key',
        baseURL: 'https://api.openai.com/v1',
        api,
        maxRetries: 0,
        fetch:
          api === 'responses'
            ? fetch
            : withResponsesApi(fetch, new Set(['a']), 'a'),
      }),
      promptCache: 'none',
      threadId: 'thread',
      systemPrompts: ['Be brief.'],
      messages: [{ role: 'user', content: 'Look around.' }],
      tools: [look],
      agentLoopStrategy: maxIterations(3),
    });
    const seen: unknown[] = [];
    for await (const event of stream) {
      const { type, delta, toolCallName, finishReason, usage, message } =
        event as unknown as Record<string, unknown>;
      if (/REASONING|STEP|CUSTOM/.test(String(type))) continue;
      const tokens = usage as Record<string, unknown> | undefined;
      seen.push(
        JSON.parse(
          JSON.stringify({
            type,
            delta,
            toolCallName,
            finishReason,
            message,
            tokens: tokens && [tokens.promptTokens, tokens.completionTokens],
          }),
        ),
      );
    }
    return { seen, requests };
  }

  it.each([true, false])(
    'is the same as through its own Responses adapter (arguments in pieces: %s)',
    async (deltas) => {
      const answers = () => [
        events([
          begin,
          text('Let me look.'),
          thought('rs_1', 1),
          ...call('a', 'look', '{"at":"left","close":null}', 2, { deltas }),
          ...call('b', 'look', '{"at":"right","close":true}', 3, { deltas }),
          end,
        ]),
        events([begin, text('Both sides are clear.'), end]),
      ];
      const ours = await turn('chat-completions', answers());
      const theirs = await turn('responses', answers());
      const of = (type: string, { seen }: typeof ours) =>
        seen.filter((event) => (event as Event).type === type);
      for (const type of [
        'TEXT_MESSAGE_CONTENT',
        'TOOL_CALL_START',
        'TOOL_CALL_RESULT',
        'RUN_FINISHED',
      ]) {
        expect(of(type, ours).length, type).toBeGreaterThan(0);
        expect(of(type, ours), type).toEqual(of(type, theirs));
      }
      // The second request has the thoughts, the calls and the results, in the order of the first reply.
      expect(ours.requests).toHaveLength(2);
      expect(ours.requests[1]!.body.input).toEqual([
        { role: 'user', content: 'Look around.' },
        { role: 'assistant', content: 'Let me look.' },
        {
          type: 'reasoning',
          id: 'rs_1',
          summary: [],
          encrypted_content: 'secret of rs_1',
        },
        expect.objectContaining({ type: 'function_call', call_id: 'a' }),
        expect.objectContaining({ type: 'function_call', call_id: 'b' }),
        expect.objectContaining({
          type: 'function_call_output',
          call_id: 'a',
          output: expect.stringContaining('Seen left') as string,
        }),
        expect.objectContaining({
          type: 'function_call_output',
          call_id: 'b',
          output: expect.stringContaining('Seen right') as string,
        }),
      ]);
      expect(ours.requests[0]!.body.tools).toEqual(
        theirs.requests[0]!.body.tools,
      );
    },
  );

  it.each([
    {
      type: 'response.failed',
      response: reply({
        error: { code: 'server_error', message: 'The model broke down.' },
      }),
    },
    { type: 'error', code: 'server_error', message: 'The model broke down.' },
  ])('ends with the error of the model ($type)', async (failure) => {
    const { seen } = await turn('chat-completions', [
      events([begin, text('Half'), failure]),
    ]);
    expect(seen.at(-1)).toMatchObject({
      type: 'RUN_ERROR',
      message: expect.stringContaining('The model broke down.') as string,
    });
  });
});

describe('a turn of a Dot', () => {
  it('works with a model that takes tools only there', async () => {
    const store = new Store(':memory:');
    const workspace = new WorkspaceStore(':memory:', 'owner');
    const platform = new Platform(store, workspace, {
      apiKey: 'key',
      model: 'gpt-6-astra',
      baseUrl: 'https://api.openai.com/v1',
      voiceName: 'marin',
    });
    cleanups.push(async () => {
      await platform.stop();
      store.close();
      workspace.close();
    });
    const dot = workspace.dots()[0]!;
    workspace.bindThread('chat', dot.id, 'Prices');
    const openai = provider(
      refusal(),
      events([
        begin,
        ...call(
          'a',
          'create_space_page',
          '{"title":"Prices","content":"Ten"}',
          0,
        ),
        end,
      ]),
      events([begin, text('Saved.'), end]),
      events([begin, text('You are welcome.'), end]),
    );
    vi.spyOn(globalThis, 'fetch').mockImplementation(openai.fetch);
    for (const message of ['Save the prices.', 'Thanks'])
      await platform.turn('chat', message, new AbortController().signal);

    expect(openai.requests.map(({ url }) => url.replace(/.*\/v1/, ''))).toEqual(
      ['/chat/completions', '/responses', '/responses', '/responses'],
    );
    expect(
      workspace.pages
        .list(dot.spaceId)
        .filter(({ title }) => title === 'Prices'),
    ).toHaveLength(1);
    expect(
      platform.runner
        .getThreadMessages('chat')
        .filter(({ role, content }) => role === 'assistant' && content)
        .map(({ content }) => content),
    ).toEqual(['Saved.', 'You are welcome.']);
    expect(workspace.costs.models()).toMatchObject([
      {
        model: 'gpt-6-astra',
        tokens: { input: 360, cachedInput: 300, output: 90 },
      },
    ]);
    for (const { body } of openai.requests.slice(1))
      expect(body).toMatchObject({ store: false, model: 'gpt-6-astra' });
  });
});
