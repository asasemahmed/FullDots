// "Only if": an event that does not match a trigger's rules starts nothing.
import { randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
import { api } from '../src/client/api';
import { AutomationsPanel } from '../src/client/AutomationsPanel';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { TriggerService } from '../src/server/trigger-service.js';
import { TriggerStore } from '../src/server/trigger-store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  eventMatches,
  pick,
  ruleText,
  type RuleTest,
  type TriggerRule,
} from '../src/shared/trigger-rules.js';
import type { ConnectorToolInfo, Trigger } from '../src/shared/types.js';

const closers: { close(): void }[] = [];
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  closers.splice(0).forEach((closer) => closer.close());
});

const rule = (field: string, test: RuleTest, value: string): TriggerRule => ({
  field,
  test,
  value,
});
const payment = {
  type: 'invoice.payment_failed',
  data: { amount: 120, currency: 'EUR', paid: false, note: null },
  labels: [{ name: 'Urgent' }],
};

describe('matching', () => {
  it.each<[string, TriggerRule[], boolean]>([
    ['no rule', [], true],
    ['is', [rule('type', 'is', 'invoice.payment_failed')], true],
    ['is, with other capitals', [rule('data.currency', 'is', ' eur ')], true],
    ['is, another value', [rule('data.currency', 'is', 'USD')], false],
    ['is, for true and false', [rule('data.paid', 'is', 'false')], true],
    ['is not', [rule('data.currency', 'is_not', 'USD')], true],
    ['is not, the same value', [rule('data.currency', 'is_not', 'EUR')], false],
    ['is more than', [rule('data.amount', 'more_than', '100')], true],
    ['is more than, equal', [rule('data.amount', 'more_than', '120')], false],
    ['is more than, not a number', [rule('type', 'more_than', '1')], false],
    ['is more than, empty', [rule('data.note', 'more_than', '-1')], false],
    ['contains', [rule('type', 'contains', 'FAILED')], true],
    ['contains, inside a list', [rule('labels', 'contains', 'urgent')], true],
    ['a field of a list item', [rule('labels.0.name', 'is', 'urgent')], true],
    ['the whole event', [rule('', 'contains', 'payment_failed')], true],
    [
      'all of two rules',
      [rule('data.amount', 'more_than', '100'), rule('type', 'contains', 'x')],
      false,
    ],
  ])('%s', (_name, rules, expected) => {
    expect(eventMatches(rules, JSON.stringify(payment))).toBe(expected);
  });

  it('matches nothing on a field the event does not have', () => {
    for (const test of ['is', 'is_not', 'contains', 'more_than'] as const)
      expect(
        eventMatches([rule('data.gone', test, '1')], JSON.stringify(payment)),
      ).toBe(false);
    // Nor on what every JavaScript object has.
    expect(pick(payment, 'constructor.name')).toBeUndefined();
    expect(pick(payment, 'data.toString')).toBeUndefined();
  });

  it('reads plain text as a whole only', () => {
    const text = 'Backup FAILED on server 2';
    expect(eventMatches([rule('', 'contains', 'failed')], text)).toBe(true);
    expect(eventMatches([rule('status', 'is_not', 'ok')], text)).toBe(false);
  });

  it('reads as a sentence', () => {
    expect(ruleText(rule('data.amount', 'more_than', '100'))).toBe(
      'data.amount is more than 100',
    );
    expect(ruleText(rule('', 'contains', 'failed'))).toBe(
      'the event contains failed',
    );
  });
});

function service(answers: string[] = []) {
  const store = new TriggerStore(new DatabaseSync(':memory:'), randomBytes(32));
  const prompts: string[] = [];
  const triggers = new TriggerService({
    triggers: store,
    createEventTask: (_trigger, prompt) => `task-${prompts.push(prompt)}`,
    connectors: {
      call: async () =>
        ({ content: answers.shift() ?? '', isError: false }) as never,
      toolsCached: () => [
        { name: 'list', readOnly: true } as unknown as ConnectorToolInfo,
      ],
    },
  });
  return { store, triggers, prompts };
}
const base = {
  dotId: 'dot',
  threadId: 'thread',
  name: 'Payments',
  prompt: 'Look.',
};

describe('webhooks and polls', () => {
  it('starts nothing for a webhook that does not match, counts it, and lets it run later', () => {
    const { store, triggers, prompts } = service();
    const { trigger, secret } = triggers.create({
      ...base,
      kind: 'webhook',
      rules: [rule('data.amount', 'more_than', '100')],
    });
    const send = (amount: number, id: string) =>
      triggers.receive(
        trigger.id,
        {
          headers: new Headers({
            'content-type': 'application/json',
            authorization: `Bearer ${secret}`,
            'x-delivery-id': id,
          }),
          body: new TextEncoder().encode(JSON.stringify({ data: { amount } })),
          query: new URLSearchParams(),
        },
        1000,
      );
    expect(send(50, 'a')).toEqual({ status: 200, body: { skipped: true } });
    expect(prompts).toEqual([]);
    expect(store.get(trigger.id)).toMatchObject({
      skippedCount: 1,
      lastSkippedAt: 1000,
      eventCount: 0,
      lastFiredAt: null,
    });
    expect(send(150, 'b').status).toBe(202);
    expect(prompts).toHaveLength(1);
    // The owner loosens the rule and the sender delivers the first event again.
    triggers.update(trigger.id, { rules: [] });
    expect(send(50, 'a').status).toBe(202);
    expect(prompts).toHaveLength(2);
  });

  it('still refuses a wrong secret before it looks at the rules', () => {
    const { store, triggers } = service();
    const { trigger } = triggers.create({
      ...base,
      kind: 'webhook',
      rules: [rule('x', 'is', '1')],
    });
    expect(
      triggers.receive(trigger.id, {
        headers: new Headers({ authorization: 'Bearer wrong' }),
        body: new TextEncoder().encode('{}'),
        query: new URLSearchParams(),
      }).status,
    ).toBe(401);
    expect(store.get(trigger.id)!.skippedCount).toBe(0);
  });

  it('skips a changed poll answer that does not match, and fires on the next one that does', async () => {
    const { store, triggers, prompts } = service([
      '{"open":1}',
      '{"open":2}',
      '{"open":2}',
      '{"open":7}',
    ]);
    const { trigger } = triggers.create({
      ...base,
      kind: 'poll',
      connectorId: 'c',
      tool: 'list',
      intervalSeconds: 60,
      rules: [rule('open', 'more_than', '5')],
    });
    for (let n = 1; n <= 3; n++) await triggers.pollDue(n * 60_000);
    // The first answer is the baseline, the second is new but too small, the third is the same.
    expect(prompts).toEqual([]);
    expect(store.get(trigger.id)!.skippedCount).toBe(1);
    await triggers.pollDue(4 * 60_000);
    expect(prompts).toHaveLength(1);
  });

  it('adds the columns to a database from before', () => {
    const db = new DatabaseSync(':memory:');
    closers.push(db);
    db.exec(`CREATE TABLE triggers(id TEXT PRIMARY KEY, dotId TEXT NOT NULL, threadId TEXT NOT NULL,
      kind TEXT NOT NULL, name TEXT NOT NULL, prompt TEXT NOT NULL, auth TEXT, secretHash TEXT, secretSealed TEXT,
      hmacHeader TEXT, hmacPrefix TEXT, connectorId TEXT, tool TEXT, args TEXT, intervalSeconds INTEGER,
      dedupePath TEXT, lastKey TEXT, lastPolledAt INTEGER, lastFiredAt INTEGER, lastError TEXT,
      enabled INTEGER NOT NULL DEFAULT 1, createdAt INTEGER NOT NULL);
      INSERT INTO triggers(id, dotId, threadId, kind, name, prompt, createdAt)
      VALUES ('old', 'dot', 'thread', 'webhook', 'Old', 'Look.', 1);`);
    const store = new TriggerStore(db, randomBytes(32));
    expect(store.get('old')).toMatchObject({
      rules: [],
      skippedCount: 0,
      lastSkippedAt: null,
    });
    expect(new TriggerStore(db, randomBytes(32)).list()).toHaveLength(1);
  });
});

describe('the API', () => {
  it('saves and changes rules, and says what is wrong with one', async () => {
    const store = new Store(':memory:');
    const workspace = new WorkspaceStore(':memory:', 'owner');
    closers.push(store, workspace);
    const config = { mode: 'sample' as const, baseUrl: '' };
    const server = createApp({
      store,
      runner: new Runner(store, config),
      config,
      platform: new Platform(store, workspace, {
        apiKey: 'k',
        model: 'm',
        baseUrl: 'https://unused.invalid/v1',
        voiceName: 'marin',
      }),
    });
    workspace.bindThread('thread', workspace.dots()[0]!.id, 'Inbox');
    const send = async (method: string, path: string, data: unknown) => {
      const response = await server.request(`/api/triggers${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      });
      return { status: response.status, body: await response.json() };
    };
    const input = {
      kind: 'webhook',
      threadId: 'thread',
      name: 'Payments',
      prompt: 'Look at it.',
    };
    const rules = [rule('type', 'is', 'failed')];
    const made = (await send('POST', '', { ...input, rules })) as {
      status: number;
      body: { trigger: Trigger };
    };
    expect(made.status).toBe(201);
    expect(made.body.trigger.rules).toEqual(rules);
    const path = `/${made.body.trigger.id}`;
    // Another change leaves the rules alone; an empty list removes them.
    expect((await send('PATCH', path, { enabled: false })).body).toMatchObject({
      rules,
    });
    expect((await send('PATCH', path, { rules: [] })).body).toMatchObject({
      rules: [],
    });
    for (const bad of [
      [rule('amount', 'more_than', 'a lot')],
      [rule('type', 'is', ' ')],
      Array.from({ length: 6 }, () => rule('type', 'is', 'x')),
    ]) {
      const refused = await send('PATCH', path, { rules: bad });
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.body)).toContain('Only if');
    }
    // A problem elsewhere keeps its own message.
    expect(
      JSON.stringify((await send('POST', '', { ...input, name: '' })).body),
    ).toContain('Give the trigger a name');
  });
});

it('shows the rules in the activity view and edits them there', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const trigger = {
    id: 't1',
    dotId: 'd1',
    threadId: 'c1',
    kind: 'webhook',
    name: 'Payments',
    enabled: true,
    lastFiredAt: null,
    lastError: null,
    eventCount: 0,
    skippedCount: 4,
    rules: [rule('type', 'is', 'failed')],
  };
  vi.mocked(api).mockImplementation(async (path) =>
    path === '/triggers'
      ? { triggers: [trigger] }
      : { warnAt: 1000, dots: [], models: [] },
  );
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(
      <AutomationsPanel
        dots={[]}
        conversations={[]}
        version={0}
        onOpenThread={() => {}}
      />,
    );
  });
  expect(JSON.stringify(root.toJSON())).toContain('type is failed');
  expect(JSON.stringify(root.toJSON())).toContain('4 skipped');
  const click = (label: string) =>
    act(async () =>
      root.root.findByProps({ 'aria-label': label }).props.onClick(),
    );
  await click('Edit the rules of Payments');
  await act(async () =>
    root.root
      .findByProps({ 'aria-label': 'Rule 1: value' })
      .props.onChange({ target: { value: 'refunded' } }),
  );
  await act(async () =>
    root.root
      .findByProps({ 'aria-label': 'Rules of Payments' })
      .props.onSubmit({ preventDefault() {} }),
  );
  expect(api).toHaveBeenCalledWith('/triggers/t1', 'PATCH', {
    rules: [rule('type', 'is', 'refunded')],
  });
  expect(
    root.root.findAllByProps({ 'aria-label': 'Rules of Payments' }),
  ).toHaveLength(0);
  await act(async () => root.unmount());
});
