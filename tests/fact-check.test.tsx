// Addresses and links in an action that the Dot never read anywhere.
import { renderToStaticMarkup } from 'react-dom/server';
import { DatabaseSync } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { UnseenFacts } from '../src/client/ApprovalCard';
import { approvalGate, type GateDeps } from '../src/server/approval-gate.js';
import { ApprovalService } from '../src/server/approval-service.js';
import { ApprovalStore } from '../src/server/approval-store.js';
import { FactLog, factsOf, unseenText } from '../src/server/fact-check.js';

const mail = 'mcp__mail__send';
const owner = (content: string, metadata?: unknown) => ({
  role: 'user',
  content,
  ...(metadata ? { metadata } : {}),
});
/** A tool call and its result, as a conversation stores them. */
const used = (name: string, args: unknown, result: unknown, id = name) => [
  {
    role: 'assistant',
    toolCalls: [{ id, function: { name, arguments: JSON.stringify(args) } }],
  },
  { role: 'tool', toolCallId: id, content: JSON.stringify(result) },
];

describe('what counts as read', () => {
  it('marks an invented address with the closest real one', () => {
    const log = factsOf([
      ...used('mcp__crm__find', { name: 'Acme' }, { mail: 'billing@acme.com' }),
    ]);
    expect(log.unseen(mail, { to: 'billing@acme-corp.com' })).toEqual([
      {
        kind: 'email',
        text: 'billing@acme-corp.com',
        closest: 'billing@acme.com',
      },
    ]);
    // One wrong letter is the most dangerous case.
    expect(log.unseen(mail, { to: 'biling@acme.com' })).toMatchObject([
      { closest: 'billing@acme.com' },
    ]);
    expect(log.unseen(mail, { to: 'Billing@Acme.com' })).toEqual([]);
  });

  it('never marks what the owner typed, attached or wrote in a note', () => {
    const log = factsOf(
      [owner('Write to daniel@studio.de about https://studio.de/offer/')],
      ['Role: support for help@fulldots.example', ['Prefers me@home.org']],
    );
    expect(
      log.unseen(mail, {
        to: ['daniel@studio.de', 'help@fulldots.example', 'me@home.org'],
        body: 'See https://www.studio.de/offer.',
      }),
    ).toEqual([]);
  });

  it('says nothing about an address without a near match', () => {
    expect(new FactLog().unseen(mail, { to: 'a@b.com' })).toEqual([
      { kind: 'email', text: 'a@b.com' },
    ]);
  });

  it('knows links however they are written, and the site of a page it read', () => {
    const log = factsOf([
      owner(
        'Our site is acme.com, the plan is at https://docs.acme.com/Plan?v=2',
      ),
    ]);
    expect(
      log.unseen(mail, {
        body: 'https://acme.com http://www.acme.com/ (https://docs.acme.com/Plan?v=2) https://docs.acme.com',
      }),
    ).toEqual([]);
    expect(
      log.unseen(mail, { body: 'https://docs.acme.com/Pricing' }),
    ).toMatchObject([{ kind: 'link', text: 'docs.acme.com/Pricing' }]);
  });

  it('reads addresses in nested and escaped results', () => {
    const log = factsOf(
      used(
        'mcp__x__get',
        {},
        {
          content:
            '{"text":"Contact\\nbilling@acme.com","url":"https:\\/\\/acme.com\\/pay"}',
        },
      ),
    );
    expect(
      log.unseen(mail, {
        to: 'billing@acme.com',
        body: 'https://acme.com/pay',
      }),
    ).toEqual([]);
  });

  it('does not take the Dot’s own words as a source', () => {
    const invented = { address: 'made@up.com' };
    // It comes back in the same result, then on the page it was typed into.
    const log = factsOf([
      ...used('create_space_page', invented, { saved: invented }, 'a'),
      ...used('read_space_page', { id: 'p' }, { content: 'made@up.com' }, 'b'),
      owner('Approval 1 granted for: write to made@up.com.', {
        source: 'approval',
      }),
      owner(
        'The owner answered your question "Is it made@up.com?": "No, real@up.com". Continue.',
        { source: 'question' },
      ),
    ]);
    expect(log.unseen(mail, { to: 'made@up.com' })).toHaveLength(1);
    expect(log.unseen(mail, { to: 'real@up.com' })).toEqual([]);
    // The owner or a web search can still confirm it.
    log.result(
      'search_web',
      { query: 'made@up.com' },
      { query: 'made@up.com', results: [] },
    );
    expect(log.unseen(mail, { to: 'made@up.com' })).toHaveLength(1);
    log.result(
      'search_web',
      { query: 'made@up.com' },
      { query: 'made@up.com', results: [{ snippet: 'Write to made@up.com' }] },
    );
    expect(log.unseen(mail, { to: 'made@up.com' })).toEqual([]);
  });

  it('takes a page it opened as read, but not one that failed', () => {
    const log = new FactLog();
    log.result('computer_navigate', { url: 'https://a.com/x' }, { ok: true });
    log.result('computer_navigate', { url: 'https://b.com/y' }, null, false);
    expect(
      log.unseen(mail, { body: 'https://a.com/x https://b.com/y' }),
    ).toMatchObject([{ text: 'b.com/y' }]);
  });

  it('shows what was typed into a form when the Dot wants to send it', () => {
    const log = new FactLog();
    log.result(
      'computer_type',
      { ref: 'e1', text: 'made@up.com' },
      { page: { elements: [{ value: 'made@up.com' }] } },
    );
    expect(log.unseen('computer_click', { ref: 'e2' })).toMatchObject([
      { text: 'made@up.com' },
    ]);
    log.result('computer_navigate', { url: 'https://a.com' }, {});
    expect(log.unseen('computer_click', { ref: 'e2' })).toEqual([]);
  });

  it('stays short and quick', () => {
    const many = Array.from({ length: 30 }, (_, n) => `a${n}@x.com`).join(' ');
    expect(new FactLog().unseen(mail, { to: many })).toHaveLength(5);
    const log = new FactLog();
    const started = Date.now();
    log.read('a'.repeat(400_000));
    log.read('a.'.repeat(200_000));
    log.read(`${'a@'.repeat(100_000)}${'http://'.repeat(50_000)}`);
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('writes one line for a channel', () => {
    expect(
      unseenText([
        { kind: 'email', text: 'a@b.co', closest: 'a@b.com' },
        { kind: 'link', text: 'x.com/y' },
      ]),
    ).toBe('a@b.co (closest match: a@b.com), x.com/y');
  });
});

describe('the approval', () => {
  function rig(facts?: GateDeps['facts']) {
    const store = new ApprovalStore(new DatabaseSync(':memory:'));
    const approvals = new ApprovalService({
      approvals: store,
      resumes: { enqueue: vi.fn() },
      audit: { record: vi.fn() },
      notify: vi.fn(),
      ttlMs: 60_000,
    });
    const { middleware } = approvalGate({
      dotId: 'd',
      dotName: 'Scout',
      threadId: 't',
      source: 'chat',
      mode: 'sensitive',
      budget: {},
      approvals,
      handoffs: { start: vi.fn() } as never,
      mcpInfo: () => ({ readOnly: false, destructive: true, name: 'send' }),
      parse: (_name, args) => args as Record<string, unknown>,
      ...(facts ? { facts } : {}),
    });
    const ask = async (args: unknown) => {
      await middleware.onBeforeToolCall!(
        {} as never,
        { toolName: mail, toolCallId: 'c1', args } as never,
      );
      return store.list()[0]!;
    };
    const ran = (toolName: string, args: unknown, result: unknown) =>
      middleware.onAfterToolCall!(
        {} as never,
        {
          toolName,
          toolCall: { function: { arguments: JSON.stringify(args) } },
          ok: true,
          duration: 1,
          result,
        } as never,
      );
    return { store, ask, ran };
  }

  it('keeps the mark with the request, also for what was read in the same turn', async () => {
    const r = rig(() => factsOf([owner('Send Acme the invoice.')]));
    await r.ran('mcp__crm__find', {}, { mail: 'billing@acme.com' });
    const approval = await r.ask({
      to: 'billing@acme.co',
      cc: 'billing@acme.com',
    });
    expect(approval.unseen).toEqual([
      { kind: 'email', text: 'billing@acme.co', closest: 'billing@acme.com' },
    ]);
    expect(r.store.get(approval.id)!.unseen).toEqual(approval.unseen);
  });

  it('adds nothing when everything was read', async () => {
    const r = rig(() => factsOf([owner('Write to a@b.com')]));
    expect(await r.ask({ to: 'a@b.com' })).not.toHaveProperty('unseen');
  });

  it('still asks when the check breaks', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const r = rig(() => {
      throw new Error('broken');
    });
    expect(await r.ask({ to: 'a@b.com' })).toMatchObject({ status: 'pending' });
    vi.restoreAllMocks();
  });

  it('shows the mark on the card', () => {
    const html = renderToStaticMarkup(
      <UnseenFacts
        facts={[{ kind: 'email', text: 'a@b.co', closest: 'a@b.com' }]}
      />,
    );
    expect(html).toContain('Not in anything your Dot read');
    expect(html).toContain('a@b.co');
    expect(html).toContain('Closest match');
    expect(renderToStaticMarkup(<UnseenFacts facts={[]} />)).toBe('');
  });
});
