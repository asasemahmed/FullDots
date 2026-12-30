// The receipt under a reply: what a turn really did, from its tool calls and never from its words.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { inboxSnapshot } from '../src/server/inbox-routes.js';
import { Platform } from '../src/server/platform.js';
import { claimsIn } from '../src/server/receipt/claims.js';
import {
  lineOf,
  linesOf,
  MAX_LINES,
  type FinishedCall,
} from '../src/server/receipt/lines.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { Receipt } from '../src/shared/receipt.js';
import type { TurnSource } from '../src/shared/types.js';
import { buildTranscriptItems } from '../src/client/chat-turns';
import { ReceiptList } from '../src/client/receipt/ReceiptList';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const call = (
  tool: string,
  args: Record<string, unknown> = {},
  result: unknown = {},
  more: Partial<FinishedCall> = {},
): FinishedCall => ({ tool, args, result, ok: true, ...more });
const write = { readOnly: false, destructive: false };

describe('the line of a call', () => {
  it('names what FullDots did itself', () => {
    const lines = [
      call('create_space_page', { title: 'Asked' }, { title: 'Prices' }),
      call('edit_space_page', { id: '1' }, { title: 'Prices' }),
      call('save_space_file', {}, { saved: true, file: { name: 'a.csv' } }),
      call('update_space_file', {}, { saved: true, file: { name: 'a.csv' } }),
      call('delegate_to_dot', { dot: 'Nova' }, { status: 'queued' }),
      call('mark_goal_done', { summary: 'x' }, { ok: true }),
    ].map(lineOf);
    expect(lines.map((line) => line?.text)).toEqual([
      'Created the page “Prices”',
      'Edited the page “Prices”',
      'Saved the file “a.csv”',
      'Changed the file “a.csv”',
      'Handed work to “Nova”',
      'Marked the goal as reached',
    ]);
    expect(lines.every((line) => line?.state === 'done')).toBe(true);
  });

  it('says only that something outside FullDots was called', () => {
    const sites = { target: { name: 'Send', site: 'mail.example.com' } };
    expect(
      [
        call('mcp__crm__send_email', {}, {}, { mcp: write }),
        call('composio__GMAIL_SEND_EMAIL'),
        call('computer_exec', { command: 'npm test' }, { exitCode: 0 }),
        call('computer_click', { ref: 'e1' }, {}, sites),
        call('computer_click', {}, {}, { target: { site: 'example.com' } }),
        call('a_new_tool'),
      ].map(lineOf),
    ).toEqual([
      { state: 'called', text: 'Called “send_email” in crm' },
      { state: 'called', text: 'Called “send email” in Gmail' },
      { state: 'called', text: 'Ran “npm test” on its computer' },
      { state: 'called', text: 'Used “Send” on mail.example.com' },
      { state: 'called', text: 'Did clicks and typing on example.com' },
      { state: 'called', text: 'Called “a_new_tool”' },
    ]);
  });

  it('has nothing to say about reading, and about what waits for the owner', () => {
    const read = { mcp: { readOnly: true, destructive: false } };
    for (const quiet of [
      call('search_web'),
      call('read_space_page'),
      call('computer_navigate'),
      call('mcp__crm__list', {}, {}, read),
      call('composio__GMAIL_FETCH_EMAILS'),
      call('create_space_page', {}, { status: 'pending_approval' }),
      call('composio__GMAIL_SEND_EMAIL', {}, { status: 'handoff' }),
      call('edit_space_page', {}, { paused: 'approval pending', ref: 'a' }),
    ])
      expect(lineOf(quiet), quiet.tool).toBeUndefined();
  });

  it('never shows a call that failed as done', () => {
    expect(
      [
        call('edit_space_page', { title: 'A' }, { error: 'Changed since' }),
        call('create_space_page', { title: 'A' }, undefined, { ok: false }),
        call('mcp__crm__send', {}, { isError: true }, { mcp: write }),
        call('computer_exec', { command: 'make' }, { exitCode: 2 }),
      ].map(lineOf),
    ).toEqual([
      { state: 'failed', text: 'Could not edit the page “A”' },
      { state: 'failed', text: 'Could not create the page “A”' },
      { state: 'failed', text: 'Called “send” in crm, which failed' },
      {
        state: 'failed',
        text: 'Ran “make” on its computer, which ended with an error (2)',
      },
    ]);
  });

  it('hides secrets in what it repeats', () => {
    const key = `sk-${'a1B2c3D4'.repeat(5)}`;
    const line = lineOf(call('computer_exec', { command: `login ${key}` }));
    expect(line!.text).not.toContain(key);
  });
});

describe('the lines of a turn', () => {
  it('drops a failure that a second try made good, and keeps one that stayed', () => {
    const edit = (id: string, result: unknown) =>
      call('edit_space_page', { id, title: id }, result);
    expect(
      linesOf([
        edit('A', { error: 'Changed since' }),
        edit('B', { error: 'Changed since' }),
        edit('A', { title: 'A' }),
      ]),
    ).toEqual([
      { state: 'failed', text: 'Could not edit the page “B”' },
      { state: 'done', text: 'Edited the page “A”', inSpace: true },
    ]);
  });

  it('counts messages, but not savings of the same page', () => {
    const send = (to: string) =>
      call('mcp__crm__send', { to }, {}, { mcp: write });
    const edit = call('edit_space_page', { id: 'A' }, { title: 'A' });
    expect(
      linesOf([send('a'), edit, send('b'), edit]).map(({ text }) => text),
    ).toEqual(['Called “send” in crm (2 times)', 'Edited the page “A”']);
  });

  it('says how many more there are, and does not hide a failure among them', () => {
    const pages = Array.from({ length: MAX_LINES + 3 }, (_, index) =>
      call('create_space_page', { title: `Page ${index}` }),
    );
    expect(linesOf(pages)).toHaveLength(MAX_LINES);
    expect(linesOf(pages).at(-1)).toMatchObject({
      text: 'And 4 more, which the chat shows above',
    });
    const failed = call('create_space_page', { title: 'Z' }, { error: 'No' });
    expect(linesOf([...pages, failed]).at(-1)!.state).toBe('failed');
  });
});

describe('claims in a reply', () => {
  it('finds what the Dot says it did just now', () => {
    expect(claimsIn('I sent the invoice to Daniel.')).toEqual(['sent']);
    expect(
      claimsIn("All good!\nI've saved the notes and I have also emailed Ana."),
    ).toEqual(['sent', 'saved']);
    expect(claimsIn('I’ve just scheduled the meeting.')).toEqual(['scheduled']);
    expect(claimsIn('Then I deleted the old draft.')).toEqual(['deleted']);
  });

  it('raises no false alarm', () => {
    for (const reply of [
      'I will send the invoice tomorrow.',
      'Shall I send it? I can also save it.',
      'Once I have sent it, I will tell you.',
      'If I sent it now, it would arrive late.',
      'I have not sent anything.',
      'I never sent it.',
      'I already sent it in an earlier message.',
      'I sent it on Monday.',
      'I sent you a summary above.',
      'I saved you two hours of work.',
      'I saved 20% by choosing the other plan.',
      'The invoice was sent by Daniel.',
      'He wrote: "I sent the contract."',
      'He wrote: “I sent the contract.”',
      '> I sent the contract.',
      'Use this text:\n```\nI sent the contract.\n```',
      'Here is a draft: `I sent the contract`.',
      'Did you think I sent it?',
      'Ich habe die Rechnung gesendet.',
    ])
      expect(claimsIn(reply), reply).toEqual([]);
  });
});

type Reply = string | [tool: string, args: Record<string, unknown>];

/** An install whose model gives the listed answers, one after the other. */
function install(...answers: Reply[]) {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'fixture',
    model: 'custom-model',
    baseUrl: 'https://unused.invalid/v1',
    voiceName: 'marin',
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  vi.spyOn(globalThis, 'fetch').mockImplementation(async () => {
    const answer = answers.shift() ?? 'Done.';
    if (typeof answer === 'string')
      return completion({ role: 'assistant', content: answer });
    const [name, args] = answer;
    return completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            // As from a provider that counts from zero in every reply.
            id: 'call_0',
            type: 'function',
            function: { name, arguments: JSON.stringify(args) },
          },
        ],
      },
      'tool_calls',
    );
  });
  const dot = workspace.dots()[0]!;
  workspace.bindThread('chat', dot.id, 'Work');
  const say = (text: string, source?: TurnSource) =>
    platform.turn(
      'chat',
      text,
      new AbortController().signal,
      source ? { source, ref: 'none' } : undefined,
    );
  return { store, workspace, platform, dot, say };
}

describe('a turn', () => {
  it('leaves a receipt under its reply', async () => {
    const t = install(
      ['create_space_page', { title: 'Prices', content: 'Ten' }],
      'I saved the page and I sent it to Daniel.',
    );
    await t.say('Save the prices.');
    const [receipt] = t.workspace.receipts.list('chat');
    expect(receipt!.lines).toEqual([
      { state: 'done', text: 'Created the page “Prices”', inSpace: true },
    ]);
    // The chat finds the reply it stands under by the id of the stored message.
    const reply = t.platform.runner.getThreadMessages('chat').at(-1)!;
    expect(reply).toMatchObject({ id: receipt!.messageId, role: 'assistant' });
    t.workspace.deleteThread('chat');
    expect(t.workspace.receipts.list('chat')).toEqual([]);
  });

  it('has none when nothing changed', async () => {
    const t = install(['list_space_pages', {}], 'There are no pages.');
    await t.say('Which pages are there?');
    expect(t.workspace.receipts.list('chat')).toEqual([]);
  });

  it('says so when the reply claims what nothing did', async () => {
    const t = install('I sent the invoice to Daniel.');
    await t.say('Send the invoice.');
    expect(t.workspace.receipts.list('chat')[0]!.lines).toEqual([
      {
        state: 'unproven',
        text: 'The reply says something was sent, but no step of this work did that',
      },
    ]);
  });

  it('leaves out a call that FullDots refused, also when it has the id of one that ran', async () => {
    const t = install(
      ['create_space_page', { title: 'Prices', content: 'Ten' }],
      ['edit_space_page', { id: 'any', expectedRevision: 1, title: 'Prices' }],
      'I may not edit it.',
    );
    t.workspace.rules.set(t.dot.id, { edit_pages: 'never' });
    await t.say('Save the prices.');
    expect(t.workspace.receipts.list('chat')[0]!.lines).toEqual([
      { state: 'done', text: 'Created the page “Prices”', inSpace: true },
    ]);
  });

  it('does not doubt a chat about work of an earlier turn, but does doubt a scheduled run', async () => {
    const t = install(
      ['create_space_page', { title: 'Prices', content: 'Ten' }],
      'Saved.',
      'Yes, I saved the prices.',
      'I saved the prices.',
    );
    await t.say('Save the prices.');
    await t.say('Did you save them?');
    expect(t.workspace.receipts.list('chat')).toHaveLength(1);
    await t.say('Save the prices.', 'task');
    expect(t.workspace.receipts.list('chat')[0]!.lines).toMatchObject([
      { state: 'unproven' },
    ]);
  });

  it('lists what was done before the owner stopped it', async () => {
    const t = install(
      ['create_space_page', { title: 'Prices', content: 'Ten' }],
      'Never said.',
    );
    const stop = new AbortController();
    const answered = vi.mocked(globalThis.fetch).getMockImplementation()!;
    let asked = 0;
    vi.mocked(globalThis.fetch).mockImplementation((url, init) => {
      if (++asked === 1) return answered(url, init);
      return new Promise((_resolve, reject) => {
        const { signal } = init!;
        signal!.addEventListener('abort', () => reject(signal!.reason));
        stop.abort();
      });
    });
    await t.platform.turn('chat', 'Save it.', stop.signal).catch(() => {});
    expect(t.workspace.receipts.list('chat')).toMatchObject([
      { lines: [{ state: 'done', text: 'Created the page “Prices”' }] },
    ]);
  });

  it('goes with finished background work into the inbox, each to its own item', async () => {
    const t = install(
      ['create_space_page', { title: 'Monday', content: 'x' }],
      'Done.',
      'Nothing to do.',
    );
    await t.say('Report.', 'task');
    t.platform.finishedWork('chat', 'task', 'Done.');
    await t.say('Report.', 'task');
    t.platform.finishedWork('chat', 'task', 'Nothing to do.');
    const results = inboxSnapshot(t.workspace).results;
    expect(
      results
        .map(({ text, receipt }) => [text, receipt?.lines[0]?.text])
        .sort(),
    ).toEqual([
      ['Done.', 'Created the page “Monday”'],
      ['Nothing to do.', undefined],
    ]);
  });

  it('does not hang an old receipt on a later item', async () => {
    const t = install(
      ['create_space_page', { title: 'Monday', content: 'x' }],
      'Done.',
      'Nothing to do.',
    );
    await t.say('Report.', 'approval');
    await t.say('Report.', 'task');
    t.platform.finishedWork('chat', 'task', 'Nothing to do.');
    expect(inboxSnapshot(t.workspace).results[0]!.receipt).toBeUndefined();
  });

  it('is there for the chat to read', async () => {
    const t = install(
      ['create_space_page', { title: 'Prices', content: 'Ten' }],
      'Saved.',
    );
    await t.say('Save the prices.');
    const research = { mode: 'sample' as const, baseUrl: '' };
    const app = createApp({
      store: t.store,
      runner: new Runner(t.store, research),
      config: research,
      platform: t.platform,
    });
    const read = (id: string) =>
      app.request(`/api/conversations/${id}/receipts`);
    const { receipts } = (await (await read('chat')).json()) as {
      receipts: Receipt[];
    };
    expect(receipts).toHaveLength(1);
    expect((await read('none')).status).toBe(404);
  });
});

describe('on the screen', () => {
  it('stands under the reply and its cards, above the guesses', () => {
    const messages = [
      { id: 'u1', role: 'user', content: 'Save it.' },
      {
        id: 'a1',
        role: 'assistant',
        content: 'Saved.',
        toolCalls: [
          {
            id: 'c1',
            type: 'function',
            function: { name: 'create_space_page', arguments: '{}' },
          },
        ],
      },
      { id: 'u2', role: 'user', content: 'Thanks.' },
    ] as never;
    const lines = [{ state: 'done' as const, text: 'Created the page “A”' }];
    const items = buildTranscriptItems(
      messages,
      [],
      undefined,
      new Map([['a1', { messageId: 'a1', lines }]]),
    );
    expect(items.map(({ kind }) => kind)).toEqual([
      'bubble',
      'steps',
      'bubble',
      'done',
      'bubble',
    ]);
  });

  it('says in words what the icons show', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(
        <ReceiptList
          receipt={{
            messageId: 'a1',
            lines: [
              { state: 'done', text: 'Created the page “A”' },
              { state: 'unproven', text: 'The reply says something was sent' },
            ],
          }}
        />,
      );
    });
    cleanups.push(() => act(async () => view.unmount()));
    const hidden = view.root
      .findAllByProps({ className: 'sr-only' })
      .map((node) => node.children.join(''));
    expect(hidden).toEqual(['Done: ', 'Please check: ']);
    expect(view.root.findByType('section').props['aria-label']).toBe(
      'What was done',
    );
  });
});
