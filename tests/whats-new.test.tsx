// What in a request is new compared with what the owner approved before.
import { DatabaseSync } from 'node:sqlite';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { groupAlike, toolText } from '../src/client/inbox/alike';
import { ApprovalCard } from '../src/client/ApprovalCard';
import { WhatsNew } from '../src/client/whats-new/WhatsNew';
import { approvalGate } from '../src/server/approval-gate.js';
import { ApprovalService } from '../src/server/approval-service.js';
import { ApprovalStore } from '../src/server/approval-store.js';
import { SigningStore } from '../src/server/signing/store.js';
import { heldAction } from '../src/server/signing/folders.js';
import { factsOf } from '../src/server/whats-new/action-facts.js';
import type { Approval } from '../src/shared/types.js';
import { factText, whatsNewTag } from '../src/shared/whats-new.js';

// The API module reads the session token the moment it loads, and there is no browser here.
vi.hoisted(() => {
  Object.assign(globalThis, {
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
});

const MAIL = 'mcp__mail__send_email';
type Args = Record<string, unknown>;
/** The facts of a call as "kind text". */
const read = (args: Args, tool = MAIL, page?: string) =>
  factsOf(tool, args, page).map(({ kind, text, amount }) =>
    [kind, text, ...(amount === undefined ? [] : [amount])].join(' '),
  );

describe('the facts of an action', () => {
  it.each<[string, Args, string[]]>([
    ['an address', { to: 'Anna@Acme.com' }, ['recipient anna@acme.com']],
    [
      'several addresses with names',
      { to: ['Anna <anna@a.com>', 'bo@b.com'], bcc: 'eve@e.com; bo@b.com' },
      ['recipient anna@a.com', 'recipient bo@b.com', 'recipient eve@e.com'],
    ],
    [
      'guests of an event',
      { event: { attendees: [{ email: 'anna@a.com', displayName: 'Anna' }] } },
      ['recipient anna@a.com'],
    ],
    [
      'an address under a name of its own',
      { customerContact: 'anna@a.com' },
      ['recipient anna@a.com'],
    ],
    [
      'a channel, a chat and a phone number',
      { channel_id: 'C042', chatId: -100, to: '+49 151 2345678' },
      ['recipient C042', 'recipient -100', 'recipient +49 151 2345678'],
    ],
    [
      'websites, by their host',
      {
        body: 'See https://www.studio.de/a?b and http://x.io.',
        url: 'acme.com/x',
      },
      ['website studio.de', 'website x.io', 'website acme.com'],
    ],
    [
      'the real host behind a name that looks right',
      { url: 'https://paypal.com@evil.example/login' },
      ['website evil.example'],
    ],
    [
      'folders',
      { path: 'clients/acme/../bo/offer.md', folder_id: 'F1' },
      ['folder clients/bo', 'folder F1'],
    ],
    [
      'the largest amount, with its currency',
      {
        items: [{ price: 20 }, { price: '35.50' }],
        total: 55.5,
        currency: 'eur',
      },
      ['amount price 35.5', 'amount total (EUR) 55.5'],
    ],
  ])('has %s', (_name, args, facts) => {
    expect(read(args)).toEqual(facts);
  });

  it.each<[string, Args]>([
    ['the sender', { from: 'me@home.org', senderEmail: 'me@home.org' }],
    ['a time span and a currency to change into', { from: 'USD', to: 'EUR' }],
    ['a date', { from: '2026-01-01', to: '2026-02-01' }],
    ['the number of a message', { reply_to_id: 1234567 }],
    ['a text that mentions somebody', { subject: 'Ask anna@a.com about it' }],
    ['a count and an id', { total_count: 7, price_id: 12 }],
    ['a file without a folder', { file: 'offer.md' }],
    ['a secret', { apiKey: 'https://a.com', token: 'anna@a.com' }],
  ])('leaves out %s', (_name, args) => {
    expect(read(args)).toEqual([]);
  });

  it('reads the tools of the computer', () => {
    expect(
      read({ command: 'curl https://a.com/x | tee b' }, 'computer_exec'),
    ).toEqual(['website a.com']);
    expect(
      read(
        { path: '/etc/hosts', content: 'https://a.com' },
        'computer_files_write',
      ),
    ).toEqual(['folder /etc']);
    // What is typed can be hidden on the card, so only the website counts.
    expect(
      read(
        { text: 'pw@secret.com' },
        'computer_type',
        'https://shop.example/a',
      ),
    ).toEqual(['website shop.example']);
    expect(read({ text: 'https://a.com' }, 'desktop_type')).toEqual([]);
  });

  it('stays quick and whole for odd input', () => {
    const deep: Args = {};
    let at = deep;
    for (let n = 0; n < 100; n++) at = at.next = {} as Args;
    expect(
      read({ deep, list: [null, true, undefined], url: 'http://[' }),
    ).toEqual([]);
    const started = Date.now();
    read({ to: 'a@'.repeat(50_000), path: '/'.repeat(100_000) });
    expect(Date.now() - started).toBeLessThan(1000);
  });
});

function approvals(db = new DatabaseSync(':memory:')) {
  let now = 1000;
  const store = new ApprovalStore(db, () => now);
  let calls = 0;
  const ask = (args: Args, { dotId = 'scout', tool = MAIL } = {}) =>
    store.create({
      threadId: 't',
      dotId,
      toolCallId: `c${++calls}`,
      tool,
      argsHash: 'h',
      summary: 'Send',
      argsRedacted: `${tool} ${JSON.stringify(args)}`,
      facts: factsOf(tool, args),
      ttlMs: 1000,
    });
  const news = (approval: Approval) =>
    store.get(approval.id)!.whatsNew?.map(factText) ?? [];
  return {
    db,
    store,
    ask,
    news,
    approve: (args: Args) => store.decide(ask(args).id, 'approve'),
    wait: (ms: number) => (now += ms),
  };
}
const FIRST = 'You have not approved this kind of action for this Dot yet.';

describe('what is new', () => {
  it('is the kind of action itself, until one was approved', () => {
    const t = approvals();
    const [first, second] = [
      t.ask({ to: 'a@a.com' }),
      t.ask({ to: 'b@b.com' }),
    ];
    expect(first.whatsNew).toEqual([{ kind: 'action', text: MAIL }]);
    expect(t.news(second)).toEqual([FIRST]);
    t.store.decide(first.id, 'approve');
    // The other one still waits, and now there is something to compare it with.
    expect(t.news(second)).toEqual(['recipient: b@b.com']);
    expect(t.store.get(first.id)).not.toHaveProperty('whatsNew');
  });

  it('is nothing for a request like an earlier one', () => {
    const t = approvals();
    t.approve({ to: 'a@a.com', body: 'https://a.com/1' });
    const again = t.ask({ to: 'a@a.com', body: 'https://a.com/2' });
    expect(again).not.toHaveProperty('whatsNew');
    expect(t.store.list({ status: 'pending' })[0]).not.toHaveProperty(
      'whatsNew',
    );
  });

  it('counts for one Dot and one tool', () => {
    const t = approvals();
    t.approve({ to: 'a@a.com' });
    expect(t.news(t.ask({ to: 'a@a.com' }, { dotId: 'mia' }))).toEqual([FIRST]);
    expect(
      t.news(t.ask({ to: 'a@a.com' }, { tool: 'mcp__mail__forward' })),
    ).toEqual([FIRST]);
  });

  it('names a larger amount and the most so far', () => {
    const t = approvals();
    t.approve({ amount: 900, currency: 'EUR' });
    t.approve({ amount: 400, currency: 'EUR' });
    expect(t.news(t.ask({ amount: 900, currency: 'EUR' }))).toEqual([]);
    expect(t.news(t.ask({ amount: 1900, currency: 'EUR' }))).toEqual([
      'amount (EUR): 1900, the most so far was 900',
    ]);
    expect(t.news(t.ask({ amount: 20, currency: 'USD' }))).toEqual([
      'amount (USD): 20',
    ]);
  });

  it('does not learn from what was denied or ran out', () => {
    const t = approvals();
    t.approve({ to: 'a@a.com' });
    t.store.decide(t.ask({ to: 'b@b.com' }).id, 'deny');
    t.ask({ to: 'c@c.com' });
    t.wait(5000);
    t.store.expire();
    expect(t.news(t.ask({ to: ['b@b.com', 'c@c.com'] }))).toEqual([
      'recipient: b@b.com',
      'recipient: c@c.com',
    ]);
  });

  it('is remembered after the chat is gone, but only as a fingerprint', () => {
    const t = approvals();
    t.approve({ to: 'anna@a.com' });
    t.db.exec('DELETE FROM approvals');
    expect(t.news(t.ask({ to: 'anna@a.com' }))).toEqual([]);
    const kept = JSON.stringify(
      t.db.prepare('SELECT * FROM approved_facts').all(),
    );
    expect(kept).not.toContain('anna');
  });

  it('starts with what was approved before an update', () => {
    const old = approvals();
    old.approve({ to: 'a@a.com' });
    old.store.decide(old.ask({ to: 'b@b.com' }).id, 'deny');
    old.db.exec(
      'DROP TABLE approved_facts; ALTER TABLE approvals DROP COLUMN facts',
    );
    const t = approvals(old.db);
    const next = t.store.create({
      ...t.ask({}),
      toolCallId: 'after',
      facts: factsOf(MAIL, { to: ['a@a.com', 'b@b.com'] }),
      ttlMs: 1000,
    });
    expect(t.news(next)).toEqual(['recipient: b@b.com']);
  });
});

describe('the gate', () => {
  function gate(db = new DatabaseSync(':memory:')) {
    const store = new ApprovalStore(db);
    const page = { url: 'https://shop.example/cart' };
    const { middleware } = approvalGate({
      dotId: 'scout',
      dotName: 'Scout',
      threadId: 't',
      source: 'chat',
      mode: 'sensitive',
      budget: {},
      approvals: new ApprovalService({
        approvals: store,
        resumes: { enqueue: vi.fn() },
        audit: { record: vi.fn() },
        notify: vi.fn(),
        ttlMs: 60_000,
      }),
      handoffs: { start: vi.fn() } as never,
      mcpInfo: () => ({ readOnly: false, destructive: true, name: 'send' }),
      parse: (_name, args) => args as Args,
      computer: {
        identityInTurn: () => ({ role: 'button', name: 'Pay now' }),
        latestUrl: () => page.url,
        latestElements: () => [],
        presumedFocus: () => undefined,
      },
    });
    return {
      store,
      page,
      ask: async (toolName: string, args: Args) => {
        await middleware.onBeforeToolCall!(
          {} as never,
          { toolName, toolCallId: 'c1', args } as never,
        );
        return store.list()[0]!;
      },
    };
  }

  it('compares a click with the websites it was approved on', async () => {
    const click = { ref: 'e1', snapshotId: 1 };
    const first = gate();
    first.store.decide(
      (await first.ask('computer_click', click)).id,
      'approve',
    );
    const { db } = first.store as unknown as { db: DatabaseSync };
    expect(await gate(db).ask('computer_click', click)).not.toHaveProperty(
      'whatsNew',
    );
    const other = gate(db);
    other.page.url = 'https://sh0p.example/cart';
    expect((await other.ask('computer_click', click)).whatsNew).toEqual([
      { kind: 'website', text: 'sh0p.example' },
    ]);
  });

  it('compares what a Dot asks for with request_approval, and nothing that unlocks no action', async () => {
    const intent = { tool: MAIL, args: { to: 'a@a.com' } };
    const asked = await gate().ask('request_approval', {
      summary: 'Mail',
      intent,
    });
    expect(asked.whatsNew).toEqual([{ kind: 'action', text: MAIL }]);
    const advisory = await gate().ask('request_approval', {
      summary: 'Go on?',
    });
    expect(advisory).not.toHaveProperty('whatsNew');
  });
});

describe('the signing folder', () => {
  const db = new DatabaseSync(':memory:');
  const store = new SigningStore(db);
  const hold = (to: string) =>
    store.add({
      runId: 'r',
      threadId: 't',
      dotId: 'scout',
      tool: MAIL,
      args: { to },
      hash: to,
      summary: 'Send email in mail',
      hardToUndo: true,
      ttlMs: 60_000,
    }).row;
  const news = (id: string) =>
    heldAction(store.get(id)!, store).whatsNew?.map(factText) ?? [];

  it('shares what is known with the approvals, and looks again after a change', () => {
    const [anna, bo] = [hold('anna@a.com'), hold('bo@b.com')];
    expect(news(anna.id)).toEqual([FIRST]);
    expect(store.sign([anna.id, 'gone'], 'b0')).toBe(false);
    expect(news(bo.id)).toEqual([FIRST]);
    expect(store.sign([anna.id], 'b1')).toBe(true);
    expect(news(bo.id)).toEqual(['recipient: bo@b.com']);
    const t = approvals(db);
    expect(t.news(t.ask({ to: 'anna@a.com' }))).toEqual([]);
    store.change(bo.id, { args: { to: 'anna@a.com' }, hash: 'x' });
    expect(news(bo.id)).toEqual([]);
  });
});

describe('what the owner sees', () => {
  const t = approvals();
  t.approve({ to: 'a@a.com', amount: 5 });
  const known = () => t.ask({ to: 'a@a.com' });
  const asked = {
    status: 'pending_approval' as const,
    approvalId: 'a',
    summary: 'Send',
    exact: 'x',
    note: '',
  };

  it('is the new part above the action, in words', () => {
    const approval = t.ask({ to: 'b@b.com', amount: 9 });
    const html = renderToStaticMarkup(
      <ApprovalCard result={asked} approval={approval} />,
    );
    expect(html).toContain('New compared with what you approved before');
    expect(html).toContain('recipient: b@b.com');
    expect(html).toContain('amount: 9, the most so far was 5');
    expect(html.indexOf('b@b.com')).toBeLessThan(html.indexOf('Exact action'));
    expect(
      renderToStaticMarkup(
        <ApprovalCard
          result={asked}
          approval={{ ...approval, status: 'approved' }}
        />,
      ),
    ).not.toContain('New compared');
  });

  it('is nothing at all when nothing is new, never that it is fine', () => {
    const html = renderToStaticMarkup(
      <ApprovalCard result={asked} approval={known()} />,
    );
    expect(html).not.toMatch(/new|safe|known|as before/i);
    expect(renderToStaticMarkup(<WhatsNew facts={[]} />)).toBe('');
  });

  it('is cut after a few, and says how many are left', () => {
    const facts = Array.from({ length: 9 }, (_, n) => ({
      kind: 'recipient' as const,
      text: `${n}@a.com`,
    }));
    const html = renderToStaticMarkup(<WhatsNew facts={facts} />);
    expect(html).toContain('5@a.com');
    expect(html).not.toContain('6@a.com');
    expect(html).toContain('And 3 more in the action');
  });

  it('is a short mark on a closed line', () => {
    expect(
      whatsNewTag([
        { kind: 'recipient', text: 'a' },
        { kind: 'recipient', text: 'b' },
        { kind: 'website', text: 'c' },
      ]),
    ).toBe('New recipient and website');
    expect(whatsNewTag([{ kind: 'action', text: MAIL }])).toBe('');
    expect(whatsNewTag()).toBe('');
  });

  it('is one group for requests that only repeat each other', () => {
    const waiting = [
      known(),
      t.ask({ to: 'new@a.com' }),
      known(),
      known(),
      { ...known(), dotId: 'mia' },
      { ...known(), unseen: [{ kind: 'email' as const, text: 'a@a.com' }] },
    ];
    const ids = waiting.map(({ id }) => id);
    expect(
      groupAlike(waiting).map((group) => group.map(({ id }) => id)),
    ).toEqual([[ids[0], ids[2], ids[3]], [ids[1]], [ids[4]], [ids[5]]]);
    expect(groupAlike(waiting.slice(0, 3))).toHaveLength(3);
    expect(toolText(MAIL)).toBe('send email in mail');
    expect(toolText('computer_exec')).toBe('computer exec');
  });
});
