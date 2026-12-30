// Names a hosted model must not see: it gets stand-ins, and everybody else the real ones.
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn() }));
import { api } from '../src/client/api';
import { PrivateNamesSettings } from '../src/client/private-names/PrivateNamesSettings';
import {
  NAME_MAX,
  NAMES_MAX,
  StandIns,
  type NameKind,
  type PrivateName,
  type PrivateNameList,
} from '../src/shared/private-names.js';
import type { Dot } from '../src/shared/types.js';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { withPrivateNames } from '../src/server/private-names/fetch.js';
import { hiddenLines } from '../src/server/private-names/receipt.js';
import { withRealNames } from '../src/server/private-names/reply.js';
import {
  hideInRequest,
  type HiddenFromModel,
} from '../src/server/private-names/request.js';
import { PrivateNameStore } from '../src/server/private-names/store.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { VoiceService } from '../src/server/voice.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { replyAsMarkdown } from '../src/shared/reply-parts/as-text.js';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const name = (text: string, standIn: string, kind: NameKind = 'person') =>
  ({ id: standIn, kind, text, standIn }) satisfies PrivateName;
const HADDAD = name('Dr. Haddad', 'PersonK4T');
const INVOICE = name('4471', 'NumberM2X', 'number');
const ACME = name('Haddad & "Sons"', 'CompanyR7D', 'company');
const list = new StandIns([HADDAD, INVOICE, ACME]);

describe('stand-ins', () => {
  it('replaces names and puts them back', () => {
    const text = 'Write to Dr. Haddad about invoice 4471.';
    const hidden = 'Write to PersonK4T about invoice NumberM2X.';
    expect(list.hide(text)).toBe(hidden);
    expect(list.restore(hidden)).toBe(text);
    expect(new StandIns([]).hide(text)).toBe(text);
  });

  it('takes the longest name first', () => {
    const both = new StandIns([
      name('Haddad', 'PersonB2B'),
      name('Haddad Group', 'CompanyC3C', 'company'),
    ]);
    expect(both.hide('Haddad Group, and Haddad')).toBe(
      'CompanyC3C, and PersonB2B',
    );
  });

  it('keeps small and capital letters', () => {
    const text = 'dr. haddad, DR. HADDAD, haddad & "sons"';
    const hidden = list.hide(text);
    expect(hidden).toBe('personk4t, PERSONK4T, companyr7d');
    expect(list.restore(hidden)).toBe(text);
  });

  it('finds a short name only as a whole word, and a longer one everywhere', () => {
    const names = new StandIns([
      name('Ali', 'PersonB2B'),
      name('Martin', 'PersonC3C'),
      name('田中', 'PersonD4D'),
      name('4471', 'NumberM2X', 'number'),
    ]);
    expect(names.hide("Ali's quality, ali_report, 14471, #4471")).toBe(
      "PersonB2B's quality, personb2b_report, 14471, #NumberM2X",
    );
    expect(names.hide('Martins Rechnung, 田中さん')).toBe(
      'PersonC3Cs Rechnung, PersonD4Dさん',
    );
  });

  it('finds a name in every form it is written in', () => {
    const names = new StandIns([
      name('José Müller', 'PersonB2B'),
      name('C:\\Work', 'ItemC3C', 'other'),
      ACME,
    ]);
    for (const text of [
      'José Müller'.normalize('NFD'),
      'José\n  Müller',
      JSON.stringify('José\nMüller').slice(1, -1),
    ])
      expect(names.hide(`x ${text} y`)).toBe('x PersonB2B y');
    expect(names.hide(JSON.stringify({ a: ACME.text, b: 'C:\\Work' }))).toBe(
      '{"a":"CompanyR7D","b":"ItemC3C"}',
    );
  });

  it('understands a stand-in a model wrote in its own way', () => {
    for (const text of ['Person K4T', 'Person-K4T', 'Person_K4T'])
      expect(list.restore(text)).toBe('Dr. Haddad');
    // A code that is not on the list, or belongs to another word.
    expect(list.restore('PersonB2B CompanyK4T')).toBe('PersonB2B CompanyK4T');
  });

  it('puts a name into JSON without breaking it', () => {
    const args = list.restore('{"to":"CompanyR7D","invoice":NumberM2X}', {
      json: true,
    });
    expect(JSON.parse(args)).toEqual({ to: ACME.text, invoice: 4471 });
  });

  it('shows the places with a stand-in and no name', () => {
    const long = 'word '.repeat(60);
    const excerpts = list.excerpts(
      list.hide(`${long}for Dr. Haddad, invoice 4471. ${long}and Dr. Haddad`),
    );
    expect(excerpts).toHaveLength(2);
    expect(excerpts[0]).toMatch(
      /^….*for PersonK4T, invoice NumberM2X\. word.*…$/,
    );
    expect(excerpts[1]).toMatch(/^….*and PersonK4T$/);
  });
});

describe('a request', () => {
  const request = (more: object, sendMedia = false) => {
    const result = hideInRequest(
      JSON.stringify({ model: 'gpt-4471', ...more }),
      { standIns: list, sendMedia },
    );
    return { ...result, sent: JSON.parse(result.body) as never };
  };

  it('hides names wherever a text can be, and leaves its form alone', () => {
    const { body, sent, hidden } = request({
      messages: [
        { role: 'system', content: 'You work for Haddad & "Sons".' },
        { role: 'user', name: '4471', content: 'Dr. Haddad paid 4471?' },
        {
          role: 'assistant',
          content: null,
          reasoning_content: 'Look for Dr. Haddad',
          tool_calls: [
            {
              id: '4471',
              type: 'function',
              function: {
                name: 'find-4471',
                arguments: '{"who":"Dr. Haddad","number":4471,"4471":[true]}',
              },
            },
          ],
        },
        { role: 'tool', tool_call_id: '4471', content: '{"paid":4471}' },
        { role: 'user', content: [{ type: 'text', text: 'And Dr. Haddad?' }] },
      ],
      tools: [
        {
          type: 'function',
          function: {
            name: 'find-4471',
            description: 'Finds Dr. Haddad',
            parameters: {
              type: 'object',
              properties: { who: { type: 'string', enum: ['Dr. Haddad'] } },
              required: ['who'],
            },
          },
        },
      ],
    });
    expect(body).not.toMatch(/Haddad/);
    expect(sent).toMatchObject({
      model: 'gpt-4471',
      messages: [
        {
          content: expect.stringMatching(
            /^You work for CompanyR7D\.\n\nSome names and numbers here are stand-ins/,
          ),
        },
        { name: 'NumberM2X', content: 'PersonK4T paid NumberM2X?' },
        {
          content: null,
          reasoning_content: 'Look for PersonK4T',
          tool_calls: [{ id: '4471', function: { name: 'find-4471' } }],
        },
        { tool_call_id: '4471', content: '{"paid":NumberM2X}' },
        { content: [{ type: 'text', text: 'And PersonK4T?' }] },
      ],
      tools: [
        {
          function: {
            name: 'find-4471',
            description: 'Finds PersonK4T',
            parameters: { properties: { who: { enum: ['PersonK4T'] } } },
          },
        },
      ],
    });
    const { messages } = sent as {
      messages: { tool_calls: { function: { arguments: string } }[] }[];
    };
    // Providers refuse a call whose arguments are not JSON.
    expect(JSON.parse(messages[2].tool_calls[0].function.arguments)).toEqual({
      who: 'PersonK4T',
      number: 'NumberM2X',
      NumberM2X: [true],
    });
    // Only what is new since the owner wrote: the rest had its own receipt.
    expect(hidden).toEqual({
      standIns: ['PersonK4T'],
      excerpts: ['And PersonK4T?'],
      leftOut: 0,
    });
  });

  it('says nothing about stand-ins when there are none', () => {
    const messages = [
      { role: 'system', content: 'Be brief.' },
      { role: 'user', content: 'Hello' },
    ];
    const { sent, hidden } = request({ messages });
    expect(sent).toEqual({ model: 'gpt-4471', messages });
    expect(hidden).toBeUndefined();
  });

  it('explains stand-ins also without a system message', () => {
    const { sent } = request({
      messages: [{ role: 'user', content: 'Dr. Haddad' }],
    });
    expect(sent).toMatchObject({
      messages: [{ role: 'system' }, { role: 'user', content: 'PersonK4T' }],
    });
  });

  it('leaves pictures out until the owner allows them', () => {
    const picture = {
      type: 'image_url',
      image_url: { url: 'data:image/png;base64,4471' },
    };
    const messages = [
      { role: 'user', content: [{ type: 'text', text: 'Look' }, picture] },
    ];
    const without = request({ messages });
    expect(without.body).not.toContain('base64');
    expect(without.body).toContain('A picture or a recording was here');
    expect(without.hidden).toMatchObject({ leftOut: 1, standIns: [] });

    const allowed = request({ messages }, true);
    expect(allowed.sent).toMatchObject({ messages });
    expect(allowed.hidden).toBeUndefined();
  });
});

/** A store with these names, and what a model behind it is asked and answers. */
function model(
  answer: () => Response,
  names: [NameKind, string][] = [['person', 'Dr. Haddad']],
) {
  const store = new PrivateNameStore(new DatabaseSync(':memory:'), KEY);
  const added = names.map(([kind, text]) => store.add(kind, text));
  const asked: RequestInit[] = [];
  const reports: HiddenFromModel[] = [];
  const fetch = withPrivateNames(
    async (_input, init) => {
      asked.push(init!);
      return answer();
    },
    {
      model: 'gpt-x',
      names: () => store.list(),
      onHidden: (hidden) => reports.push(hidden),
    },
  );
  const ask = (content: string) =>
    fetch('https://model.test/v1/chat/completions', {
      method: 'POST',
      body: JSON.stringify({ messages: [{ role: 'user', content }] }),
    });
  return { store, added, asked, reports, fetch, ask };
}
const KEY = randomBytes(32);

const event = (delta: object, finish_reason: string | null = null) => ({
  id: 'one',
  choices: [{ index: 0, delta, finish_reason }],
});
const stream = (...events: object[]) =>
  new Response(
    [...events.map((item) => JSON.stringify(item)), '[DONE]']
      .map((data) => `data: ${data}\n\n`)
      .join(''),
    { headers: { 'content-type': 'text/event-stream' } },
  );
type Sent = ReturnType<typeof event>;
const eventsOf = async (response: Response) =>
  (await response.text())
    .split('\n\n')
    .map((line) => line.replace('data: ', ''))
    .filter((line) => line.startsWith('{'))
    .map((line) => (JSON.parse(line) as Sent).choices[0]);

describe('a reply', () => {
  it('gets the real names back, also when a stand-in comes in pieces', async () => {
    let standIn = '';
    const pieces = () => [...`Dear ${standIn}, the person you know`];
    const t = model(() =>
      stream(
        ...pieces().map((content) => event({ content })),
        event({}, 'stop'),
      ),
    );
    standIn = t.added[0].standIn;
    const events = await eventsOf(await t.ask('Write to Dr. Haddad'));
    const texts = events.map(
      ({ delta }) => (delta as { content?: string }).content ?? '',
    );
    expect(texts.join('')).toBe('Dear Dr. Haddad, the person you know');
    // Never half of a stand-in, and nothing after the end.
    expect(texts.join('|')).not.toContain('Pers');
    expect(events.at(-1)).toMatchObject({ finish_reason: 'stop', delta: {} });
    expect(String(t.asked[0].body)).not.toContain('Haddad');
    expect(t.reports).toEqual([
      {
        model: 'gpt-x',
        standIns: [standIn],
        excerpts: [`Write to ${standIn}`],
        leftOut: 0,
      },
    ]);
  });

  it('puts a name with quotes into a drawing without breaking it', async () => {
    const pieces = [
      'About CompanyR7D:\n\n```openui-lang\nroot = Table(["Who"], [["Comp',
      'anyR7D", 3]])\n```\n\nCompanyR7D again',
    ];
    const quoted = new StandIns([{ ...ACME, text: 'Haddad "Sons", Inc.' }]);
    const events = await eventsOf(
      await withRealNames(
        stream(...pieces.map((content) => event({ content }))),
        quoted,
      ),
    );
    // Its first line can arrive letter by letter.
    const slow = await eventsOf(
      await withRealNames(
        stream(
          ...[...pieces.join('').replaceAll('```', '~~~')].map((content) =>
            event({ content }),
          ),
        ),
        quoted,
      ),
    );
    const textOf = (all: typeof events) =>
      all
        .map(({ delta }) => (delta as { content?: string }).content ?? '')
        .join('');
    expect(replyAsMarkdown(textOf(slow))).toBe(replyAsMarkdown(textOf(events)));
    expect(replyAsMarkdown(textOf(events))).toBe(
      'About Haddad "Sons", Inc.:\n\n| Who |  |\n| --- | --- |\n| Haddad "Sons", Inc. | 3 |\n\nHaddad "Sons", Inc. again',
    );
  });

  it('keeps thinking, answer and tool calls apart', async () => {
    const t = model(() => {
      const [{ standIn }] = t.added;
      const call = (index: number, text: string) =>
        event({ tool_calls: [{ index, function: { arguments: text } }] });
      return stream(
        event({ reasoning_content: `About ${standIn} or a per` }),
        event({ content: `I ask ${standIn.slice(0, 7)}` }),
        event({ content: standIn.slice(7) }),
        call(0, `{"to":"${standIn.slice(0, 3)}`),
        call(0, `${standIn.slice(3)}"}`),
        call(1, '{"who":"a perso'),
        // This provider ends without a last event.
      );
    });
    const events = await eventsOf(await t.ask('Dr. Haddad'));
    const seen: Record<string, string> = {};
    const order: string[] = [];
    for (const { delta } of events as { delta: Record<string, never> }[])
      for (const [field, value] of Object.entries(delta)) {
        const [call] = field === 'tool_calls' ? (value as Call[]) : [];
        const key = call ? `call ${call.index}` : field;
        if (order.at(-1) !== key) order.push(key);
        seen[key] = (seen[key] ?? '') + (call?.function.arguments ?? value);
      }
    expect(seen).toEqual({
      reasoning_content: 'About Dr. Haddad or a per',
      content: 'I ask Dr. Haddad',
      'call 0': '{"to":"Dr. Haddad"}',
      'call 1': '{"who":"a perso',
    });
    expect(order).toEqual(['reasoning_content', 'content', 'call 0', 'call 1']);
  });
  type Call = { index: number; function: { arguments: string } };

  it('gets them back in one piece too', async () => {
    const t = model(() =>
      Response.json({
        choices: [{ message: { content: `Hi ${t.added[0].standIn}` } }],
      }),
    );
    const answer = await (await t.ask('Dr. Haddad')).json();
    expect(answer).toEqual({
      choices: [{ message: { content: 'Hi Dr. Haddad' } }],
    });
  });

  it('refuses a recording until the owner allows it', async () => {
    const t = model(() => Response.json({ text: 'ok' }));
    const send = () =>
      t.fetch('https://model.test/v1/audio/transcriptions', {
        method: 'POST',
        body: new FormData(),
      });
    const refused = await send();
    expect(refused.status).toBe(400);
    expect(await refused.text()).toContain('Settings → Private names');
    expect(t.asked).toHaveLength(0);
    t.store.setSendMedia(true);
    expect((await send()).status).toBe(200);
  });
});

describe('the list', () => {
  it('is encrypted, and gives each name a stand-in of its own', () => {
    const db = new DatabaseSync(':memory:');
    const store = new PrivateNameStore(db, KEY);
    const names = Array.from({ length: 40 }, (_, index) =>
      store.add('company', `Client ${index}`),
    );
    expect(new Set(names.map(({ standIn }) => standIn)).size).toBe(40);
    expect(names[0].standIn).toMatch(/^Company[B-Z][2-9][B-Z]$/);
    expect(store.list().names).toEqual(names);
    expect(
      JSON.stringify(db.prepare('SELECT * FROM private_names').all()),
    ).not.toContain('Client');
  });

  it('stops hosted models when it cannot be read any more', async () => {
    const t = model(() => Response.json({}));
    const db = new DatabaseSync(':memory:');
    const [{ id }] = [new PrivateNameStore(db, KEY).add('person', 'Haddad')];
    const store = new PrivateNameStore(db, randomBytes(32));
    expect(store.list()).toMatchObject({ names: [], unreadable: [id] });
    const base = vi.fn();
    const fetch = withPrivateNames(base, {
      model: 'gpt-x',
      names: () => store.list(),
    });
    const response = await fetch('https://model.test', { body: '{}' });
    expect(response.status).toBe(400);
    expect(await response.text()).toContain('cannot read some of your private');
    expect(base).not.toHaveBeenCalled();
    store.delete(id);
    expect(store.list().unreadable).toEqual([]);
    expect(t.asked).toHaveLength(0);
  });
});

describe('receipt lines', () => {
  it('count what a turn hid, for each model', () => {
    const one = { model: 'a', standIns: ['X'], excerpts: ['to X'], leftOut: 0 };
    expect(
      hiddenLines([
        one,
        {
          ...one,
          standIns: ['X', 'Y'],
          excerpts: ['to X', 'and Y'],
          leftOut: 2,
        },
        { ...one, model: 'b', leftOut: 1, standIns: [], excerpts: [] },
      ]),
    ).toEqual([
      {
        state: 'hidden',
        text: 'a got stand-ins for 2 private names',
        details: ['to X', 'and Y'],
      },
      {
        state: 'hidden',
        text: 'a did not get 2 pictures, because private names in them cannot be hidden',
      },
      {
        state: 'hidden',
        text: 'b did not get 1 picture, because private names in it cannot be hidden',
      },
    ]);
  });
});

type Reply = string | Error | [tool: string, args: Record<string, unknown>];
const HOME = 'http://localhost:11434/v1';

/** FullDots with a hosted model and one at home. */
function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'fixture',
    model: 'big-model',
    baseUrl: 'https://hosted.invalid/v1',
    voiceName: 'marin',
  });
  const config = { mode: 'live' as const, baseUrl: 'https://hosted.invalid' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const sent = { hosted: [] as string[], home: [] as string[] };
  /** What the models answer, one after the other. */
  const answers: Reply[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const place = String(url).startsWith(HOME) ? 'home' : 'hosted';
    sent[place].push(String(init?.body));
    const answer = answers.shift() ?? 'Done.';
    if (answer instanceof Error) throw answer;
    if (typeof answer === 'string')
      return completion({ role: 'assistant', content: answer });
    const [tool, args] = answer;
    return completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call_${sent[place].length}`,
            type: 'function',
            function: { name: tool, arguments: JSON.stringify(args) },
          },
        ],
      },
      'tool_calls',
    );
  });
  const home = workspace.modelProviders.create({
    presetId: 'ollama',
    name: 'Ollama',
    baseUrl: HOME,
    key: { kind: 'none' },
  });
  const dot = workspace.dots()[0]!;
  const space = workspace.spaces()[0]!;
  workspace.bindThread('chat', dot.id, 'Letters');
  const { standIn } = workspace.privateNames.add('person', 'Dr. Haddad');
  return {
    platform,
    workspace,
    store,
    home,
    space,
    sent,
    answers,
    standIn,
    change: (more: Partial<Dot>) =>
      workspace.updateDot(dot.id, { ...dot, ...more }),
    useFallback: (fallback: { providerId: string; model: string }) =>
      workspace.setFallbackModel(dot.id, fallback),
    say: (text: string) =>
      platform.turn('chat', text, new AbortController().signal),
    titles: () => workspace.pages.list(space.id).map(({ title }) => title),
    hidden: () =>
      Object.values(workspace.receipts.list('chat'))
        .flatMap(({ lines }) => lines)
        .filter(({ state }) => state === 'hidden'),
    request: (path: string, method = 'GET', body?: unknown) =>
      app.request(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
  };
}

describe('a Dot with a hosted model', () => {
  it('works with the real name, and its model never gets it', async () => {
    const t = install();
    const { standIn } = t;
    const spaceId = t.space.id;
    // Everywhere a request takes text from.
    t.change({ instructions: 'You write letters for Dr. Haddad.' });
    t.store.saveMemory('Dr. Haddad likes short letters.');
    const { id } = t.workspace.pages.create(spaceId, {
      title: 'Dr. Haddad',
      content: 'Owes Dr. Haddad a reply.',
    });
    t.answers.push(
      ['list_space_pages', { spaceId }],
      ['read_space_page', { spaceId, id }],
      [
        'create_space_page',
        { spaceId, title: `Letter to ${standIn}`, content: `Dear ${standIn},` },
      ],
      `The letter to ${standIn} is ready.`,
    );
    expect(await t.say('Write to Dr. Haddad')).toBe(
      'The letter to Dr. Haddad is ready.',
    );
    expect(t.sent.hosted).toHaveLength(4);
    const all = t.sent.hosted.join('\n');
    expect(all).not.toMatch(/haddad/i);
    for (const text of [
      `You write letters for ${standIn}.`,
      `${standIn} likes short letters.`,
      `Owes ${standIn} a reply.`,
      `Write to ${standIn}`,
    ])
      expect(all).toContain(text);
    expect(t.titles()).toContain('Letter to Dr. Haddad');

    // The receipt shows what went out, and holds no name itself.
    const [line, ...others] = t.hidden();
    expect(others).toEqual([]);
    expect(line.text).toBe('big-model got stand-ins for 1 private name');
    expect(line.details).toContain(`Write to ${standIn}`);
    expect(JSON.stringify(line)).not.toContain('Haddad');

    // The next message has no name, and the history is sent with the same stand-in.
    await t.say('Thanks');
    expect(t.sent.hosted[4]).toContain(`Write to ${standIn}`);
    expect(t.sent.hosted[4]).not.toMatch(/haddad/i);
    expect(t.hidden()).toHaveLength(1);
  });

  it('asks the owner with the real name before a tool gets it', async () => {
    const t = install();
    t.change({ approvalMode: 'writes' });
    t.answers.push([
      'create_space_page',
      { spaceId: t.space.id, title: `Letter to ${t.standIn}`, content: 'Hi' },
    ]);
    const turn = t.say('Write it').catch(() => undefined);
    await vi.waitFor(() =>
      expect(t.workspace.approvals.list({ status: 'pending' })).toHaveLength(1),
    );
    const [approval] = t.workspace.approvals.list({ status: 'pending' });
    expect(JSON.stringify(approval)).toContain('Letter to Dr. Haddad');
    expect(JSON.stringify(approval)).not.toContain(t.standIn);
    expect(t.titles()).not.toContain('Letter to Dr. Haddad');
    t.platform.approvals.decide(approval.id, 'approve');
    await turn;
  });

  it('gives a model at home the real name, but not one in a cloud', async () => {
    const t = install();
    const at = (model: string) =>
      t.change({ modelProviderId: t.home.id, model });
    at('qwen4:8b');
    await t.say('Write to Dr. Haddad');
    expect(t.sent.home[0]).toContain('Dr. Haddad');
    expect(t.hidden()).toEqual([]);
    at('glm-5:cloud');
    await t.say('And again');
    expect(t.sent.home[1]).toContain(t.standIn);
    expect(t.sent.home[1]).not.toMatch(/haddad/i);
  });

  it('hides the name from its fallback, unless that one is at home', async () => {
    const t = install();
    t.useFallback({ providerId: t.home.id, model: 'qwen4:8b' });
    t.answers.push(new TypeError('fetch failed'), 'Hello Dr. Haddad');
    expect(await t.say('Write to Dr. Haddad')).toBe('Hello Dr. Haddad');
    expect(t.sent.hosted).toHaveLength(1);
    expect(t.sent.hosted.join('\n')).not.toMatch(/haddad/i);
    expect(t.sent.home[0]).toContain('Dr. Haddad');
  });

  it('cannot be called while there are names', async () => {
    const t = install();
    const transport = vi.fn();
    const voice = new VoiceService(
      Object.assign(Object.create(t.platform) as Platform, {
        setup: () => ({ voice: true }),
        requireReady: () => undefined,
      }),
      transport,
    );
    await expect(
      voice.begin('chat', 'v=0 m=audio', new AbortController().signal),
    ).rejects.toThrow('Calls are off');
    expect(transport).not.toHaveBeenCalled();
  });
});

describe('the list in Settings', () => {
  it('takes names, and says what is wrong with others', async () => {
    const t = install();
    const post = async (text: string, kind = 'company') => {
      const response = await t.request('/private-names', 'POST', {
        text,
        kind,
      });
      return [response.status, await response.json()] as const;
    };
    expect(await post('  Acme \n GmbH ')).toEqual([
      201,
      expect.objectContaining({
        text: 'Acme GmbH',
        kind: 'company',
        standIn: expect.stringMatching(/^Company/),
      }),
    ]);
    expect((await post('ACME gmbh'))[0]).toBe(409);
    for (const text of ['', 'A', '--', 'x'.repeat(NAME_MAX + 1)])
      expect((await post(text))[0], text).toBe(400);
    expect((await post('Acme 2', 'planet'))[0]).toBe(400);

    const list = async () =>
      (await (await t.request('/private-names')).json()) as PrivateNameList;
    const { names, ...rest } = await list();
    expect(names.map(({ text }) => text)).toEqual(['Dr. Haddad', 'Acme GmbH']);
    expect(rest).toEqual({ unreadable: [], sendMedia: false });

    const remove = () => t.request(`/private-names/${names[0].id}`, 'DELETE');
    expect((await remove()).status).toBe(200);
    expect((await remove()).status).toBe(404);
    const settings = (sendMedia: unknown) =>
      t.request('/private-names/settings', 'PUT', { sendMedia });
    expect((await settings('yes')).status).toBe(400);
    expect((await settings(true)).status).toBe(200);
    expect(await list()).toMatchObject({
      sendMedia: true,
      names: [{ text: 'Acme GmbH' }],
    });
  });

  it('has an end', async () => {
    const t = install();
    for (let count = 1; count < NAMES_MAX; count++)
      t.workspace.privateNames.add('number', `Number ${count}`);
    const response = await t.request('/private-names', 'POST', {
      kind: 'person',
      text: 'One more',
    });
    expect(response.status).toBe(409);
  });

  const page = async (list: PrivateNameList) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const calls: [path: string, method?: string, body?: unknown][] = [];
    vi.mocked(api).mockImplementation(async (path, method, body) => {
      calls.push([path, method, body]);
      return (method ? {} : list) as never;
    });
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(<PrivateNamesSettings />);
    });
    cleanups.push(() => act(async () => view.unmount()));
    return { root: view.root, calls };
  };
  const textOf = (node: ReactTestInstance | string): string =>
    typeof node === 'string' ? node : node.children.map(textOf).join('');
  const button = (root: ReactTestInstance, label: string) =>
    root.find(
      (node) =>
        node.type === 'button' &&
        (node.props['aria-label'] ?? textOf(node)) === label,
    );
  const NAMES = { names: [HADDAD, INVOICE], unreadable: [], sendMedia: false };

  it('adds, deletes and shows what a model would get', async () => {
    const { root, calls } = await page(NAMES);
    expect(textOf(root.findByType('ul'))).toBe(
      'Dr. HaddadPersonK4T4471NumberM2X',
    );
    expect(button(root, 'Add').props.disabled).toBe(true);

    const [input] = root.findAllByType('input');
    await act(async () => {
      input.props.onChange({ target: { value: 'Acme' } });
      root
        .findByType('select')
        .props.onChange({ target: { value: 'company' } });
    });
    await act(async () => button(root, 'Add').props.onClick());
    expect(calls).toContainEqual([
      '/private-names',
      'POST',
      { kind: 'company', text: 'Acme' },
    ]);
    expect(root.findAllByType('input')[0].props.value).toBe('');

    await act(async () =>
      root
        .findByType('textarea')
        .props.onChange({ target: { value: 'Dr. Haddad paid 4471' } }),
    );
    expect(textOf(root.findByType('output'))).toBe(
      'A hosted model getsPersonK4T paid NumberM2X',
    );

    await act(async () => button(root, 'Delete 4471').props.onClick());
    expect(calls).toContainEqual([
      '/private-names/NumberM2X',
      'DELETE',
      undefined,
    ]);
    const box = root.findByProps({ type: 'checkbox' });
    await act(async () => box.props.onChange({ target: { checked: true } }));
    expect(calls).toContainEqual([
      '/private-names/settings',
      'PUT',
      { sendMedia: true },
    ]);
  });

  it('says so when it cannot be read any more, and when it is empty', async () => {
    const lost = await page({
      names: [],
      unreadable: ['a', 'b'],
      sendMedia: false,
    });
    expect(textOf(lost.root.findByProps({ role: 'alert' }))).toContain(
      'cannot read 2 of your names',
    );
    await act(async () => button(lost.root, 'Delete them').props.onClick());
    expect(lost.calls.map(([path]) => path)).toEqual(
      expect.arrayContaining(['/private-names/a', '/private-names/b']),
    );
    const empty = await page({ names: [], unreadable: [], sendMedia: false });
    expect(textOf(empty.root)).toContain('No private names yet.');
    expect(empty.root.findAllByType('textarea')).toEqual([]);
  });
});
