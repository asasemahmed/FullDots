// "What you ask again and again": found by comparing words on this computer, only when the owner asks.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
import { api } from '../src/client/api';
import { RepeatedRequests } from '../src/client/handover/RepeatedRequests';
import { createApp } from '../src/server/app.js';
import { findGroups } from '../src/server/handover/groups.js';
import { isAbout, requestIn } from '../src/server/handover/words.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { HandoverReport } from '../src/shared/handover.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const DAY = 86_400_000;
const START = Date.UTC(2026, 9, 1, 9);

describe('comparing two requests', () => {
  const same = (a: string, b: string) =>
    isAbout(requestIn(a)!.words, requestIn(b)!.words);

  it.each([
    [
      'Rewrite this email to my client about the late invoice',
      'Please rewrite this email for a client, and make it friendlier',
    ],
    [
      'Summarise the sales numbers of this week',
      'Can you summarise last week’s sales numbers?',
    ],
    [
      'Kannst du mir bitte die Rechnung für den Kunden schreiben?',
      'Schreib bitte Rechnungen für zwei Kunden',
    ],
    [
      'Peux-tu corriger les fautes de cette lettre ?',
      'Corrige les fautes dans ma lettre s’il te plaît',
    ],
    ['この議事録を要約してください', '会議の議事録を要約して'],
    ['请帮我翻译这封邮件', '把这封邮件翻译一下'],
  ])('sees that %j and %j ask for the same', (a, b) => {
    expect(same(a, b)).toBe(true);
  });

  it.each([
    [
      'Can you please help me with the capital of France?',
      'Can you please help me with learning Go?',
    ],
    ['What is the best way to cook rice?', 'What is the capital of Peru?'],
    ['この議事録を要約してください', 'この写真を説明してください'],
  ])('sees that %j and %j do not', (a, b) => {
    expect(same(a, b)).toBe(false);
  });

  it('leaves out what was pasted below the request', () => {
    const { text, words } = requestIn(
      'Rewrite this email for a client:\n\nDear Daniel, the parcel from https://shop.example/1 has not arrived.',
    )!;
    expect(text).toBe('Rewrite this email for a client:');
    expect([...words]).toEqual(['rewrit', 'email', 'client']);
    // A greeting is no request; the text below it is.
    expect(requestIn('Hi!\n\nTranslate this contract.')!.text).toContain(
      'Translate this contract.',
    );
  });

  it.each([
    'Hello',
    'Thanks!',
    '42 100 2026',
    '',
    'Can you help me with this?',
  ])('has nothing to compare in %j', (text) =>
    expect(requestIn(text)).toBeUndefined(),
  );
});

describe('the groups', () => {
  const asked = (texts: string[], hours = 24) =>
    texts.map((text, index) => ({
      ...requestIn(text)!,
      at: START + index * hours * 3_600_000,
    }));
  const invoice = [
    'Write an invoice for the garden project',
    'Write the invoice for a garden',
    'Write one invoice, garden work',
  ];

  it('needs three requests on more than one day', () => {
    expect(findGroups(asked(invoice.slice(0, 2)), 5)).toEqual([]);
    expect(findGroups(asked(invoice, 1), 5)).toEqual([]);
    expect(findGroups(asked(invoice), 5)).toMatchObject([
      { all: { length: 3 } },
    ]);
  });

  it('puts the largest first, and each request in one group only', () => {
    const translate = Array.from(
      { length: 5 },
      (_, n) => `Translate the menu into Italian, page ${n}`,
    );
    const groups = findGroups(asked([...invoice, ...translate]), 5);
    expect(groups.map(({ all }) => all.length)).toEqual([5, 3]);
    expect(findGroups(asked([...invoice, ...translate]), 1)).toHaveLength(1);
  });

  it('sees a habit behind details that differ each time', () => {
    const groups = findGroups(
      asked([
        'Write a LinkedIn post about our new product',
        'Translate this to German: I will be late',
        'LinkedIn post about hiring a designer',
        'Python script to rename the files in a folder',
        'translate to german: the meeting moved',
        'Draft a LinkedIn post on remote work',
        'Python: read a CSV file and add up a column',
        'Translate into German please: see you tomorrow',
        'Explain recursion in Python',
      ]),
      5,
    );
    expect(groups.map(({ all }) => all.length)).toEqual([3, 3]);
    expect(groups.map(({ plainest }) => plainest.text).sort()).toEqual([
      'Translate this to German: I will be late',
      'Write a LinkedIn post about our new product',
    ]);
  });

  it('keeps two jobs for the same garden apart', () => {
    const plan = invoice.map((text) =>
      text.replace('invoice', 'planting plan'),
    );
    const groups = findGroups(asked([...invoice, ...plan]), 5);
    expect(groups.map(({ all }) => all.length)).toEqual([3, 3]);
  });

  it('stays quick with as many chats as it reads', () => {
    const many = Array.from(
      { length: 2000 },
      (_, n) => `Translate the menu into Italian, dish ${n} of the kitchen`,
    );
    const start = performance.now();
    expect(findGroups(asked(many), 5)[0]!.all).toHaveLength(2000);
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'key',
    model: 'fake',
    baseUrl: 'https://model.invalid/v1',
    voiceName: 'marin',
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const dot = workspace.dots()[0]!;
  let day = 0;
  /** A chat that began with this message, one day after the last one. */
  const chat = (text: string, metadata?: object) => {
    const at = START + day++ * DAY;
    const id = `chat-${day}`;
    workspace.bindThread(id, dot.id, `Chat ${day}`);
    platform.runner.importThread(
      id,
      dot.id,
      [
        {
          id: `${id}-1`,
          role: 'user',
          content: text,
          ...(metadata ? { metadata } : {}),
        },
        { id: `${id}-2`, role: 'assistant', content: 'Done.' },
      ],
      { createdAt: at, updatedAt: at },
    );
    return id;
  };
  const config = { mode: 'live' as const, baseUrl: 'https://model.invalid' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  const post = (path: string, body: object = {}) =>
    app.request(`/api${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const look = async () =>
    (await (await post('/handover')).json()) as HandoverReport;
  return { store, workspace, platform, chat, post, look };
}
const EMAILS = [
  'Rewrite this email for a client:\n\nHi Sara, where is my money?',
  'Please rewrite this email to my client',
  'Rewrite the email to the client, friendlier',
];

describe('looking through the chats', () => {
  it('shows what comes back, with its messages, and asks no model', async () => {
    const t = install();
    const fetched = vi.spyOn(globalThis, 'fetch');
    EMAILS.forEach((text) => t.chat(text));
    t.chat('What is the capital of Peru?');
    const { chats, requests } = await t.look();
    expect(chats).toBe(4);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      count: 3,
      messages: [
        { threadId: 'chat-3', title: 'Chat 3', text: EMAILS[2] },
        { threadId: 'chat-2', at: START + DAY },
        { threadId: 'chat-1', text: expect.stringContaining('Hi Sara') },
      ],
    });
    expect(requests[0]!.text).not.toContain('Hi Sara');
    expect(fetched).not.toHaveBeenCalled();
  });

  it('counts only what the owner wrote, once', async () => {
    const t = install();
    EMAILS.slice(0, 2).forEach((text) => t.chat(text));
    // A task that runs every day is no request, and neither is a copy of a chat.
    t.chat(EMAILS[2]!, { source: 'task', ref: 'task-1' });
    const source = t.workspace.requireThread('chat-2');
    const copy = 'copy';
    t.workspace.bindBranch(copy, source, null, 'Copy');
    t.platform.runner.branchRuns(source.id, copy, 'chat-2-2');
    expect(t.platform.runner.getThreadMessages(copy)).toHaveLength(2);
    expect((await t.look()).requests).toEqual([]);
  });

  it('leaves out what is a prompt or a repeating task already', async () => {
    const t = install();
    EMAILS.forEach((text) => t.chat(text));
    const input = { scope: 'global' as const, dotId: null, teamId: null };
    const prompt = t.workspace.prompts.create({
      title: 'Email',
      body: 'Rewrite this email for my client.',
      ...input,
    });
    expect((await t.look()).requests).toEqual([]);
    t.workspace.prompts.archive(prompt.id);
    expect((await t.look()).requests).toHaveLength(1);
    t.store.createTask('Rewrite the email for the client.', {
      intervalSeconds: 3600,
    });
    expect((await t.look()).requests).toEqual([]);
  });

  it('does not bring back what the owner left out', async () => {
    const t = install();
    EMAILS.forEach((text) => t.chat(text));
    const { text } = (await t.look()).requests[0]!;
    expect((await t.post('/handover/dismissed', { text })).status).toBe(200);
    for (let n = 0; n < 4; n++) t.chat('Rewrite an email to one more client');
    expect((await t.look()).requests).toEqual([]);
    expect((await t.post('/handover/dismissed', { text: 'Hi' })).status).toBe(
      400,
    );
    expect((await t.post('/handover/dismissed')).status).toBe(400);
  });
});

describe('the section in the settings', () => {
  it('waits for a click, and hands a request over', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const message = {
      threadId: 'c9',
      title: 'Email',
      text: 'Rewrite',
      at: START,
    };
    const report: HandoverReport = {
      chats: 30,
      requests: [
        { text: 'Rewrite this email', count: 14, messages: [message] },
      ],
    };
    vi.mocked(api).mockReset().mockResolvedValue(report);
    const onPrompt = vi.fn();
    const onTask = vi.fn();
    const section = (prompts: number) => (
      <RepeatedRequests prompts={prompts} onPrompt={onPrompt} onTask={onTask} />
    );
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(section(1));
    });
    expect(api).not.toHaveBeenCalled();
    const click = (label: string) =>
      act(async () =>
        view.root
          .findAllByType('button')
          .find(({ children }) => children.join('') === label)!
          .props.onClick(),
      );
    await click('Look through my chats');
    expect(api).toHaveBeenCalledExactlyOnceWith('/handover', 'POST', {});
    expect(JSON.stringify(view.toJSON())).toContain('"14"," times, last on "');
    await click('Save as a prompt');
    expect(onPrompt).toHaveBeenCalledWith('Rewrite this email');
    await click('Make it a task');
    expect(onTask).toHaveBeenCalledWith('Rewrite this email', 'c9');

    // A prompt was saved: looks again, without a click.
    vi.mocked(api).mockResolvedValue({ chats: 30, requests: [] });
    await act(async () => view.update(section(2)));
    expect(api).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(view.toJSON())).toContain('30 chats were compared.');
    act(() => view.unmount());
  });
});
