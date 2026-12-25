// Private files: only a model on the owner's own computer reads them, and nothing but its answers leaves.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { classify } from '../src/server/approvals.js';
import {
  ANSWER_CHARS,
  answerFrom,
  QUOTE_CHARS,
} from '../src/server/local-reader/answer.js';
import { whyNotLocal } from '../src/server/local-reader/local-model.js';
import {
  LocalReader,
  PART_CHARS,
  partsOf,
} from '../src/server/local-reader/reader.js';
import { stayedLines } from '../src/server/local-reader/receipt.js';
import type { FinishedCall } from '../src/server/receipt/lines.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { ASK_SPACE_FILE, isCloudModel } from '../src/shared/file-reader.js';
import { ModelPicker } from '../src/client/ModelPicker';
import { PrivateFiles } from '../src/client/private-files/PrivateFiles';
import { ReceiptList } from '../src/client/receipt/ReceiptList';
import { completion } from './fixtures/model-stream.js';

// The test renderer has no page to draw the panel on.
vi.mock('react-dom', () => ({ createPortal: (children: unknown) => children }));

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const HOME = 'http://localhost:11434/v1';
const provider = (baseUrl: string, more = {}) => ({
  get: () => ({ name: 'Ollama', baseUrl, enabled: true, ...more }) as never,
});
const reader = { providerId: 'home', model: 'qwen4:8b' };
const { signal } = new AbortController();

describe('a model that may read private files', () => {
  it.each([
    HOME,
    'http://127.0.0.1:1234/v1',
    'http://[::1]:1234/v1',
    'http://192.168.1.20:11434/v1',
    'http://ollama.local:11434/v1',
  ])('runs at %s', (url) => {
    expect(whyNotLocal(provider(url), reader)).toBeUndefined();
  });

  it.each([
    'https://api.openai.com/v1',
    'https://203.0.113.9/v1',
    'https://localhost.example.com/v1',
    'https://127.0.0.1.example.com/v1',
    'not an address',
  ])('does not run at %s', (url) => {
    expect(whyNotLocal(provider(url), reader)).toContain('does not run on');
  });

  it('is not one that Ollama passes on to its own servers', () => {
    for (const model of ['gpt-oss:120b-cloud', 'glm-5:cloud', 'KIMI:Cloud '])
      expect(isCloudModel(model)).toBe(true);
    for (const model of ['qwen4:8b', 'cloudy:7b', 'icloud'])
      expect(isCloudModel(model)).toBe(false);
    expect(
      whyNotLocal(provider(HOME), { ...reader, model: 'glm-5:cloud' }),
    ).toContain('cloud');
  });

  it('has a provider that is there and turned on', () => {
    expect(whyNotLocal({ get: () => undefined }, reader)).toContain('gone');
    expect(whyNotLocal(provider(HOME, { enabled: false }), reader)).toContain(
      'turned off',
    );
  });
});

describe('what leaves of an answer', () => {
  const file = Array.from(
    { length: 40 },
    (_, n) => `Clause ${n}: the tenant pays ${n * 7} euros on day ${n}.`,
  ).join('\n');

  it('is a short answer, with the short quotes it needs', () => {
    const answer = 'The rent is due on day 3: “the tenant pays 21 euros”.';
    expect(answerFrom(answer, file)).toBe(answer);
  });

  it('is never a passage of the file, also with other line breaks', () => {
    const passage = file.slice(0, 500);
    const left = answerFrom(`Here it is: ${passage} That is all.`, file)!;
    expect(left).toBe('Here it is: [long quote left out] That is all.');
    expect(answerFrom(passage.replaceAll('\n', '  '), file)).toBe(
      '[long quote left out]',
    );
    expect(passage.length).toBeGreaterThan(QUOTE_CHARS);
  });

  it('has a limit, and no keys', () => {
    const long = answerFrom('word '.repeat(500), file)!;
    expect(Array.from(long)).toHaveLength(ANSWER_CHARS);
    expect(
      answerFrom('The key is sk-proj-abcdefghijklmnopqrstuvwxyz123456.', file),
    ).not.toContain('abcdefghijklmnop');
  });

  it('is nothing when the part had no answer', () => {
    for (const raw of ['NOTHING', 'NOTHING.', '**NOTHING**', 'nothing', ' '])
      expect(answerFrom(raw, file)).toBeUndefined();
    expect(answerFrom('<think>Clause 3 says…</think>NOTHING', file)).toBe(
      undefined,
    );
    expect(answerFrom('<think>never finished', file)).toBeUndefined();
    expect(answerFrom('Nothing is due before May.', file)).toBe(
      'Nothing is due before May.',
    );
  });
});

describe('reading in parts', () => {
  const long = Array.from({ length: 900 }, (_, n) => `Line ${n} of it.`).join(
    '\n',
  );
  const rig = (
    write: (prompt: string) => Promise<string>,
    more: { get?: () => never; now?: () => number } = {},
  ) => {
    const prompts: string[] = [];
    const local = new LocalReader({
      models: { get: more.get ?? provider(HOME).get },
      now: more.now,
      write: ({ prompt, dot }) => {
        expect(dot).toMatchObject({
          modelProviderId: 'home',
          model: 'qwen4:8b',
          fallbackModel: null,
        });
        prompts.push(prompt);
        return write(prompt);
      },
    });
    const ask = (over: Partial<Parameters<LocalReader['ask']>[0]> = {}) =>
      local.ask({
        reader,
        dotId: 'dot',
        text: long,
        question: 'Which line?',
        from: 1,
        most: 40,
        signal,
        ...over,
      });
    return { ask, prompts };
  };

  it('leaves nothing out, and repeats a little', () => {
    const parts = partsOf(long);
    expect(parts.length).toBeGreaterThan(2);
    for (const part of parts)
      expect(part.length).toBeLessThanOrEqual(PART_CHARS);
    for (let n = 0; n < 900; n++)
      expect(parts.some((part) => part.includes(`Line ${n} of it.`))).toBe(
        true,
      );
    expect(partsOf('x'.repeat(PART_CHARS * 2)).join('').length).toBeGreaterThan(
      PART_CHARS * 2,
    );
    expect(partsOf('')).toEqual([]);
  });

  it('collects the answers of the parts that have one', async () => {
    const r = rig(async (prompt) =>
      prompt.includes('Line 5 of') ? 'It is line 5.' : 'NOTHING',
    );
    const parts = partsOf(long).length;
    expect(await r.ask()).toEqual({
      answers: ['It is line 5.'],
      read: parts,
      parts,
    });
    expect(r.prompts[0]).toContain('Question: Which line?');
  });

  it('stops in time, or after enough answers, and can go on from there', async () => {
    let clock = 0;
    const slow = rig(async () => 'Yes.', { now: () => (clock += 30_000) });
    expect(await slow.ask()).toMatchObject({ read: 2 });
    const r = rig(async () => 'Yes.');
    expect(await r.ask({ most: 1 })).toMatchObject({ read: 1 });
    const rest = await r.ask({ from: 2 });
    expect(r.prompts[1]).toContain('Part 2 of');
    expect(rest.read).toBe(rest.parts);
    await expect(r.ask({ from: 99 })).rejects.toThrow('has only');
    await expect(r.ask({ text: '' })).rejects.toThrow('empty');
  });

  it('stops before the next part when the provider moves away', async () => {
    let url = HOME;
    const r = rig(
      async () => {
        url = 'https://api.example.com/v1';
        return 'Yes.';
      },
      { get: () => provider(url).get() },
    );
    await expect(r.ask()).rejects.toThrow('The file was not read');
    expect(r.prompts).toHaveLength(1);
  });

  it('says what went wrong without repeating the file', async () => {
    const r = rig(async () => {
      throw new Error('HTTP 500: could not handle "Line 1 of it."');
    });
    const error = await r.ask().catch((e: Error) => e.message);
    expect(error).toContain('(HTTP 500)');
    expect(error).not.toContain('Line 1');
  });
});

const MARKER = 'zebra-4417-quartz';
const CONTRACT = `Rent: 900 euros.\nNotice period: three months.\nNote to self: ${MARKER}\n`;

/** FullDots with a hosted model and one at home. Each hosted request takes the next answer. */
function platformRig(
  hosted: (string | [tool: string, args: Record<string, unknown>])[],
  local = 'The notice period is three months.',
) {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'hosted-key',
    model: 'custom-model',
    baseUrl: 'https://hosted.invalid/v1',
    voiceName: 'marin',
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const sent = { hosted: [] as string[], local: [] as string[] };
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const body = String(init?.body);
    if (String(url).startsWith('http://localhost')) {
      sent.local.push(body);
      return completion({ role: 'assistant', content: local });
    }
    sent.hosted.push(body);
    const answer = hosted[sent.hosted.length - 1] ?? 'Done.';
    if (typeof answer === 'string')
      return completion({ role: 'assistant', content: answer });
    const [name, args] = answer;
    return completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call_${sent.hosted.length}`,
            type: 'function',
            function: { name, arguments: JSON.stringify(args) },
          },
        ],
      },
      'tool_calls',
    );
  });
  const config = { mode: 'sample' as const, baseUrl: '' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  const request = (path: string, method = 'GET', body?: unknown) =>
    app.request(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
  const home = workspace.modelProviders.create({
    presetId: 'ollama',
    name: 'Ollama',
    baseUrl: HOME,
    key: { kind: 'none' },
  });
  const dot = workspace.dots()[0]!;
  const space = workspace.spaces()[0]!;
  workspace.spaceFiles.create(
    space.id,
    { name: 'contract.md', data: Buffer.from(CONTRACT) },
    { maxBytes: 10_000 },
  );
  workspace.bindThread('chat', dot.id, 'Contract');
  const useReader = () =>
    workspace.setFileReader(space.id, {
      providerId: home.id,
      model: 'qwen4:8b',
    });
  const say = (text: string) =>
    platform.turn('chat', text, new AbortController().signal);
  return { platform, workspace, request, home, space, sent, say, useReader };
}

describe('a Dot in a Space with private files', () => {
  it('never sends the text of a file to its own model', async () => {
    const r = platformRig([
      ['read_space_file', { name: 'contract.md' }],
      [ASK_SPACE_FILE, { name: 'contract.md', question: 'Notice period?' }],
      ['list_space_files', {}],
      'Three months.',
    ]);
    r.useReader();
    await r.say('How long is the notice period in contract.md?');
    expect(r.sent.hosted).toHaveLength(4);
    expect(r.sent.hosted.join('\n')).not.toContain(MARKER);
    expect(r.sent.hosted[1]).toContain(`Use ${ASK_SPACE_FILE}`);
    expect(r.sent.hosted[2]).toContain('The notice period is three months.');
    expect(r.sent.local).toHaveLength(1);
    expect(r.sent.local[0]).toContain(MARKER);
    expect(r.sent.local[0]).toContain('qwen4:8b');
    const receipts = Object.values(r.workspace.receipts.list('chat'));
    expect(JSON.stringify(receipts)).toContain(
      'Only your local model read “contract.md”',
    );
  });

  it('gets nothing when the model is no longer at home, instead of another model', async () => {
    const r = platformRig([
      [ASK_SPACE_FILE, { name: 'contract.md', question: 'Notice period?' }],
      'I could not read it.',
    ]);
    r.useReader();
    r.workspace.modelProviders.delete(r.home.id);
    await r.say('How long is the notice period?');
    expect(r.sent.local).toEqual([]);
    expect(r.sent.hosted.join('\n')).not.toContain(MARKER);
    expect(r.sent.hosted[1]).toContain('gone or turned off');
  });

  it('reads the file itself where the owner chose no such model', async () => {
    const r = platformRig([['read_space_file', { name: 'contract.md' }], 'Ok']);
    await r.say('Read contract.md');
    expect(r.sent.hosted[0]).not.toContain(ASK_SPACE_FILE);
    expect(r.sent.hosted[1]).toContain(MARKER);
  });

  it('may ask without an approval, as it may read', () => {
    for (const mode of ['off', 'sensitive', 'writes'] as const)
      expect(classify({ tool: ASK_SPACE_FILE, args: {} }, mode).gated).toBe(
        false,
      );
  });
});

describe('the setting', () => {
  it('takes a local model only, and can be turned off', async () => {
    const r = platformRig([]);
    const path = `/spaces/${r.space.id}/file-reader`;
    const put = (fileReader: unknown, at = path) =>
      r.request(at, 'PUT', { fileReader });
    const chosen = { providerId: r.home.id, model: 'qwen4:8b' };
    expect(await (await put(chosen)).json()).toMatchObject({
      fileReader: chosen,
    });
    expect(r.workspace.space(r.space.id)?.fileReader).toEqual(chosen);
    const hosted = r.platform.models.list().find(({ id }) => id !== r.home.id)!;
    for (const wrong of [
      { providerId: hosted.id, model: 'custom-model' },
      { providerId: r.home.id, model: 'glm-5:cloud' },
      { providerId: r.home.id, model: ' ' },
      { providerId: 'none', model: 'x' },
      'yes',
    ])
      expect((await put(wrong)).status).toBe(400);
    expect((await put(null, '/spaces/none/file-reader')).status).toBe(404);
    expect(r.workspace.space(r.space.id)?.fileReader).toEqual(chosen);
    expect((await put(null)).status).toBe(200);
    expect(r.workspace.space(r.space.id)?.fileReader).toBeNull();
  });

  it('tells the picker which providers are at home', async () => {
    const r = platformRig([]);
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      Response.json({ data: [{ id: 'qwen4:8b' }] }),
    );
    const { providers } = (await (await r.request('/models')).json()) as {
      providers: { id: string; local: boolean }[];
    };
    expect(
      providers.map(({ id, local }) => [id === r.home.id, local]).sort(),
    ).toEqual([
      [false, false],
      [true, true],
    ]);
  });
});

describe('the receipt', () => {
  const asked = (
    answers: string[],
    file = 'a.md',
    ok = true,
  ): FinishedCall => ({
    tool: ASK_SPACE_FILE,
    args: {},
    result: { file, answers },
    ok,
  });

  it('counts the answers of each file, and holds each one', () => {
    expect(
      stayedLines([
        asked(['One.']),
        asked(['Two.', 'Three.']),
        asked([], 'b.md'),
        asked(['Lost.'], 'c.md', false),
      ]),
    ).toEqual([
      {
        state: 'stayed',
        text: 'Only your local model read “a.md”. The model of this Dot got 3 short answers',
        details: ['One.', 'Two.', 'Three.'],
      },
      {
        state: 'stayed',
        text: 'Only your local model read “b.md”. The model of this Dot got no answer from it',
      },
    ]);
  });

  it('shows them with a click', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(
        <ReceiptList
          receipt={{ messageId: 'm', lines: stayedLines([asked(['One.'])]) }}
        />,
      );
    });
    cleanups.push(() => act(async () => view.unmount()));
    expect(view.root.findByType('summary').children.join('')).toContain(
      '1 short answer',
    );
    expect(view.root.findByType('ol').findByType('li').children).toEqual([
      'One.',
    ]);
  });
});

describe('the panel', () => {
  const models = {
    default: 'Hosted · big-1',
    providers: [
      {
        id: 'far',
        name: 'Hosted',
        presetId: 'custom',
        local: false,
        models: [{ id: 'big-1' }],
      },
      {
        id: 'home',
        name: 'Ollama',
        presetId: 'ollama',
        local: true,
        models: [{ id: 'qwen4:8b' }, { id: 'glm-5:cloud' }],
      },
    ],
  };
  const render = async (element: React.ReactElement) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('document', {
      activeElement: null,
      body: { style: {} },
      getElementById: () => null,
      addEventListener() {},
      removeEventListener() {},
    });
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(element, {
        createNodeMock: () => ({
          focus() {},
          scrollIntoView() {},
          contains: () => false,
          querySelectorAll: () => [],
          querySelector: () => null,
        }),
      });
    });
    cleanups.push(() => act(async () => view.unmount()));
    return view;
  };

  it('offers only models at home', async () => {
    const view = await render(
      <ModelPicker
        value={{ providerId: null, model: '' }}
        onChange={() => {}}
        localOnly
        none={{ title: 'Every Dot', detail: 'With its own model.' }}
        initialOpen
        initialData={models}
      />,
    );
    const text = JSON.stringify(view.toJSON());
    expect(text).toContain('qwen4:8b');
    expect(text).not.toContain('big-1');
    expect(text).not.toContain('glm-5:cloud');
  });

  it('saves the choice, and shows why it could not', async () => {
    const sent: { url: string; body: unknown }[] = [];
    let status = 400;
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      if ((init?.method ?? 'GET') === 'GET') return Response.json(models);
      sent.push({
        url: `${init!.method} ${url}`,
        body: JSON.parse(String(init!.body)),
      });
      return Response.json(status === 400 ? { error: 'Not at home.' } : {}, {
        status,
      });
    });
    const onChanged = vi.fn();
    const onClose = vi.fn();
    const view = await render(
      <PrivateFiles
        space={{ id: 's', name: 'Contracts', fileReader: reader }}
        onChanged={onChanged}
        onClose={onClose}
      />,
    );
    const submit = () =>
      act(async () =>
        view.root.findByType('form').props.onSubmit({ preventDefault() {} }),
      );
    await submit();
    expect(view.root.findByProps({ role: 'alert' }).children.join('')).toBe(
      'Not at home.',
    );
    expect(onClose).not.toHaveBeenCalled();
    status = 200;
    await act(async () =>
      view.root
        .findByType(ModelPicker)
        .props.onChange({ providerId: null, model: '' }),
    );
    await submit();
    expect(sent).toEqual([
      { url: 'PUT /api/spaces/s/file-reader', body: { fileReader: reader } },
      { url: 'PUT /api/spaces/s/file-reader', body: { fileReader: null } },
    ]);
    expect(onChanged).toHaveBeenCalledOnce();
    expect(onClose).toHaveBeenCalledOnce();
  });
});
