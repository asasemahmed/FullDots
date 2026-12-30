// The signing folder: a run keeps what would go out, and only the owner's signature sends it, once and
// word for word.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { AnyTextAdapter } from '@tanstack/ai';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createApp } from '../src/server/app.js';
import type { ClassifyInput } from '../src/server/approvals.js';
import { ConnectorRegistry } from '../src/server/connectors.js';
import { inboxSnapshot } from '../src/server/inbox-routes.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import {
  fieldsOf,
  isHardToUndo,
  isHeld,
  summaryOf,
  withChanges,
} from '../src/server/signing/held-call.js';
import { SigningService } from '../src/server/signing/service.js';
import { hashOf, SignedTurn } from '../src/server/signing/turn.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { HeldAction, SigningFolder } from '../src/shared/signing.js';
import type { TurnSource } from '../src/shared/types.js';
import {
  aboutText,
  SigningFolderCard,
} from '../src/client/signing/SigningFolderCard';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const SEND = 'mcp__mail__send_email';
const write = { readOnly: false, destructive: false };
const input = (
  tool: string,
  args: Record<string, unknown> = {},
  mcp?: ClassifyInput['mcp'],
): ClassifyInput => ({ tool, args, ...(mcp ? { mcp } : {}) });

describe('what is held', () => {
  it('is every change outside FullDots, unless the owner let that very tool run', () => {
    expect(isHeld(input(SEND, {}, write), false)).toBe(true);
    expect(isHeld(input(SEND), false)).toBe(true);
    expect(isHeld(input('composio__GMAIL_SEND_EMAIL'), true)).toBe(true);
    expect(
      isHeld(input(SEND, {}, { ...write, override: 'allow' }), false),
    ).toBe(false);
    for (const read of [
      input('composio__GMAIL_FETCH_EMAILS'),
      input('mcp__mail__list', {}, { readOnly: true, destructive: false }),
      input('search_web'),
    ])
      expect(isHeld(read, true), read.tool).toBe(false);
  });

  it('includes pages and files only where they would have waited, and nothing that needs the moment', () => {
    expect(isHeld(input('create_space_page'), false)).toBe(false);
    expect(isHeld(input('create_space_page'), true)).toBe(true);
    for (const tool of [
      'computer_click',
      'computer_exec',
      'desktop_type',
      'docker_setup',
      'delegate_to_dot',
      'message_dot',
    ])
      expect(isHeld(input(tool), true), tool).toBe(false);
  });

  it('is named, and marked when it is hard to undo', () => {
    const cases = [
      input(SEND, {}, { ...write, name: 'send_email' }),
      input('composio__GMAIL_CREATE_EMAIL_DRAFT'),
      input('mcp__crm__archive', {}, { ...write, destructive: true }),
      input('edit_space_page', { title: 'Prices' }),
      input('save_space_file', { name: 'a.csv' }),
    ];
    expect(cases.map((one) => [summaryOf(one), isHardToUndo(one)])).toEqual([
      ['Send email in mail', true],
      ['Create email draft in Gmail', false],
      ['Archive in crm', true],
      ['Edit the page “Prices”', false],
      ['Save “a.csv”', false],
    ]);
  });
});

describe('the values of a held call', () => {
  const args = {
    to: ['anna@acme.com', 'bo@acme.com'],
    messageBody: { text: 'Hello\nAnna', html: false },
    amount: 1200,
    apiKey: 'abc',
    login: { token: { value: 'x' } },
    tags: [],
    note: null,
  };

  it('are all shown, with secrets hidden but not left out', () => {
    expect(fieldsOf(SEND, args)).toEqual([
      { path: '/to/0', label: 'To 1', value: 'anna@acme.com', editable: true },
      { path: '/to/1', label: 'To 2', value: 'bo@acme.com', editable: true },
      {
        path: '/messageBody/text',
        label: 'Message body text',
        value: 'Hello\nAnna',
        editable: true,
      },
      {
        path: '/messageBody/html',
        label: 'Message body html',
        value: 'false',
        editable: false,
      },
      { path: '/amount', label: 'Amount', value: '1200', editable: true },
      {
        path: '/apiKey',
        label: 'Api key',
        value: '',
        editable: false,
        hidden: true,
      },
      {
        path: '/login/token',
        label: 'Login token',
        value: '',
        editable: false,
        hidden: true,
      },
      { path: '/tags', label: 'Tags', value: 'empty', editable: false },
      { path: '/note', label: 'Note', value: 'null', editable: false },
    ]);
  });

  it('stay complete for a very large call', () => {
    const rows = Array.from({ length: 300 }, (_, index) => `row ${index}`);
    const [field, ...others] = fieldsOf(SEND, { rows, password: 'hunter2' });
    expect(others).toEqual([]);
    expect(field!.value).toContain('row 299');
    expect(field!.value).not.toContain('hunter2');
  });

  it('can be changed one by one, and keep their kind', () => {
    const changed = withChanges(SEND, args, [
      { path: '/messageBody/text', value: 'Hi' },
      { path: '/amount', value: '900.5' },
    ]);
    expect(changed).toEqual({
      ...args,
      messageBody: { text: 'Hi', html: false },
      amount: 900.5,
    });
    expect(args.amount).toBe(1200);
    for (const [path, value] of [
      ['/amount', 'a lot'],
      ['/amount', ' '],
      ['/apiKey', 'new'],
      ['/messageBody', 'Hi'],
      ['/messageBody/html', 'true'],
      ['/cc', 'eve@example.com'],
      ['/__proto__/polluted', 'yes'],
    ])
      expect(
        () => withChanges(SEND, args, [{ path: path!, value: value! }]),
        path,
      ).toThrow();
  });
});

type Reply = string | [tool: string, args: Record<string, unknown>];
const mail = (to: string, body = 'Hello') => [SEND, { to, body }] as Reply;

/** An install with a mail connector, whose model gives the listed answers one after the other. */
async function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'fixture',
    model: 'custom-model',
    baseUrl: 'https://unused.invalid/v1',
    voiceName: 'marin',
  });
  const sent: { to: string; body: string }[] = [];
  const servers: McpServer[] = [];
  const registry = new ConnectorRegistry(workspace.connectors, {
    allowStdio: false,
    resultMaxChars: 20_000,
    transport: () => {
      const server = new McpServer({ name: 'mail', version: '1.0.0' });
      server.registerTool(
        'send_email',
        {
          description: 'Sends an email.',
          inputSchema: { to: z.string(), body: z.string() },
          annotations: { destructiveHint: true },
        },
        async (message) => {
          sent.push(message);
          return message.to === 'bounce'
            ? {
                isError: true,
                content: [{ type: 'text' as const, text: 'No such address' }],
              }
            : { content: [{ type: 'text' as const, text: 'sent' }] };
        },
      );
      const [client, other] = InMemoryTransport.createLinkedPair();
      servers.push(server);
      void server.connect(other);
      return client;
    },
  });
  Object.assign(platform, { connectors: registry });
  const config = { mode: 'live' as const, baseUrl: 'https://unused.invalid' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  cleanups.push(async () => {
    await platform.stop();
    await registry.stop();
    await Promise.all(servers.map((server) => server.close()));
    store.close();
    workspace.close();
  });
  const dot = workspace.dots()[0]!;
  const connector = workspace.connectors.create({
    name: 'mail',
    transport: 'http',
    url: 'https://mail.example.test/mcp',
  });
  workspace.connectors.setGrant(dot.id, connector.id, ['send_email']);
  expect(await registry.status(connector.id)).toMatchObject({
    state: 'connected',
  });
  workspace.bindThread('chat', dot.id, 'Clients');
  const task = store.createTask('Answer the clients.', {
    intervalSeconds: 3600,
    holdOutgoing: true,
  });
  workspace.bindTask(task.id, 'chat');

  const answers: Reply[] = [];
  const asked: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    asked.push(String(init?.body));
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
            id: 'call_0',
            type: 'function',
            function: { name, arguments: JSON.stringify(args) },
          },
        ],
      },
      'tool_calls',
    );
  });
  const run = (replies: Reply[], source: TurnSource | 'chat' = 'task') => {
    answers.push(...replies);
    return platform.turn(
      'chat',
      'Answer the clients.',
      new AbortController().signal,
      source === 'chat' ? undefined : { source, ref: task.id },
    );
  };
  const folders = () => inboxSnapshot(workspace).folders;
  const held = () => folders().flatMap((folder) => folder.actions);
  const request = (path: string, body: unknown, method = 'POST') =>
    app.request(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  /** Signs and waits for the turn that does it. */
  const sign = async (ids: string[]) => {
    const before = inboxSnapshot(workspace).results.length;
    const answer = await request('/signing/sign', { ids });
    expect(answer.status).toBe(200);
    await vi.waitFor(() =>
      expect(inboxSnapshot(workspace).results.length).toBe(before + 1),
    );
    await vi.waitFor(() => expect(workspace.resumes.all()).toEqual([]));
  };
  return {
    store,
    workspace,
    platform,
    dot,
    connector,
    task,
    sent,
    asked,
    answers,
    run,
    folders,
    held,
    request,
    sign,
  };
}

describe('a run that holds what goes out', () => {
  it('works to the end and sends nothing', async () => {
    const t = await install();
    await t.run([
      mail('anna@acme.com'),
      ['create_space_page', { title: 'Answers', content: 'All of them' }],
      mail('bo@acme.com'),
      'Two answers wait for you.',
    ]);
    expect(t.sent).toEqual([]);
    expect(t.asked).toHaveLength(4);
    expect(t.asked[1]).toContain('It has NOT been done');
    expect(
      t.workspace.pages.list(t.dot.spaceId).map((page) => page.title),
    ).toContain('Answers');
    const inbox = inboxSnapshot(t.workspace);
    expect(inbox.approvals).toEqual([]);
    expect(inbox.counts).toMatchObject({ toSign: 2, needsYou: 2 });
    expect(inbox.folders).toMatchObject([
      {
        threadId: 'chat',
        dotId: t.dot.id,
        actions: [
          { summary: 'Send email in mail', hardToUndo: true, expired: false },
          { summary: 'Send email in mail' },
        ],
      },
    ]);
    expect(t.workspace.receipts.list('chat')[0]!.lines).toEqual([
      { state: 'done', text: 'Created the page “Answers”', inSpace: true },
      {
        state: 'waiting',
        text: 'Waits for your signature: Send email in mail (2 times)',
      },
    ]);
  });

  it('holds also when the Dot may act without asking, but not a tool set to run', async () => {
    const t = await install();
    t.workspace.updateDot(t.dot.id, { ...t.dot, approvalMode: 'off' });
    await t.run([mail('anna@acme.com'), 'It waits.']);
    expect(t.sent).toEqual([]);
    expect(t.held()).toHaveLength(1);
    t.workspace.connectors.setGrant(t.dot.id, t.connector.id, ['send_email'], {
      send_email: 'allow',
    });
    await t.run([mail('bo@acme.com'), 'Sent.']);
    expect(t.sent).toEqual([{ to: 'bo@acme.com', body: 'Hello' }]);
  });

  it('keeps the same action once, and is told what already waits', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), 'It waits.']);
    await t.run([mail('anna@acme.com'), 'It still waits.']);
    expect(t.held()).toHaveLength(1);
    expect(t.asked[2]).toContain('Already waiting for a signature');
  });

  it('asks in the chat as always, and in a run without the switch', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), 'I need your approval.'], 'chat');
    expect(t.held()).toEqual([]);
    expect(t.workspace.approvals.list({ status: 'pending' })).toHaveLength(1);
    t.store.setHoldOutgoing(t.task.id, false);
    await t.run([mail('bo@acme.com'), 'I need your approval.']);
    expect(t.held()).toEqual([]);
    expect(t.workspace.approvals.list({ status: 'pending' })).toHaveLength(2);
  });

  it('never holds what a rule forbids', async () => {
    const t = await install();
    t.workspace.rules.set(t.dot.id, { delete_things: 'never' });
    await t.run([mail('anna@acme.com'), 'I may not do that.']);
    expect(t.held()).toEqual([]);
    expect(t.asked[1]).toContain('does not allow');
  });
});

describe('signing', () => {
  it('sends exactly that, once, and asks the model only for the closing words', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), mail('bo@acme.com'), 'They wait.']);
    const [anna, bo] = t.held();
    t.asked.length = 0;
    t.answers.push('Anna has her answer.');
    await t.sign([anna!.id]);
    expect(t.sent).toEqual([{ to: 'anna@acme.com', body: 'Hello' }]);
    expect(t.asked).toHaveLength(1);
    expect(t.held().map((action) => action.id)).toEqual([bo!.id]);
    expect(inboxSnapshot(t.workspace).results[0]).toMatchObject({
      title: `${t.dot.name} did what you signed`,
      text: 'Anna has her answer.',
      receipt: {
        lines: [{ state: 'called', text: 'Called “send_email” in mail' }],
      },
    });
    expect((await t.request('/signing/sign', { ids: [anna!.id] })).status).toBe(
      409,
    );
    expect(t.sent).toHaveLength(1);
  });

  it('sends what the owner made of it', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), 'It waits.']);
    const [action] = t.held();
    const changed = await t.request(
      `/signing/${action!.id}`,
      { changes: [{ path: '/body', value: 'Dear Anna' }] },
      'PATCH',
    );
    expect(await changed.json()).toMatchObject({ changed: true });
    await t.sign([action!.id]);
    expect(t.sent).toEqual([{ to: 'anna@acme.com', body: 'Dear Anna' }]);
  });

  it('does several in one turn, and says which one failed', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), mail('bounce'), 'They wait.']);
    t.asked.length = 0;
    await t.sign(t.held().map((action) => action.id));
    expect(t.sent.map(({ to }) => to).sort()).toEqual([
      'anna@acme.com',
      'bounce',
    ]);
    expect(t.asked).toHaveLength(1);
    expect(t.held()).toEqual([]);
    expect(
      inboxSnapshot(t.workspace).results[0]!.receipt!.lines,
    ).toContainEqual({
      state: 'failed',
      text: 'Called “send_email” in mail, which failed',
    });
  });

  it('does not let the model send anything on the back of a signature', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), 'It waits.']);
    t.answers.push(mail('eve@example.com'), 'One more waits.');
    await t.sign([t.held()[0]!.id]);
    expect(t.sent.map(({ to }) => to)).toEqual(['anna@acme.com']);
    expect(t.held()).toHaveLength(1);
  });

  it('does not get past a rule set to Never since then', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), 'It waits.']);
    t.workspace.rules.set(t.dot.id, { delete_things: 'never' });
    await t.sign([t.held()[0]!.id]);
    expect(t.sent).toEqual([]);
    expect(t.held()).toEqual([]);
  });

  it('puts an action back when its tool is not there', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), 'It waits.']);
    const [action] = t.held();
    t.workspace.connectors.revoke(t.dot.id, t.connector.id);
    t.answers.push('That did not work.');
    await t.sign([action!.id]);
    expect(t.sent).toEqual([]);
    expect(t.held()).toMatchObject([{ id: action!.id }]);
    t.workspace.connectors.setGrant(t.dot.id, t.connector.id, ['send_email']);
    await t.sign([action!.id]);
    expect(t.sent).toHaveLength(1);
    expect(t.held()).toEqual([]);
  });

  it('throws away without a turn, and the next run hears of it', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), 'It waits.']);
    const [action] = t.held();
    expect(
      (await t.request('/signing/discard', { ids: [action!.id] })).status,
    ).toBe(200);
    expect(t.asked).toHaveLength(2);
    expect(t.held()).toEqual([]);
    await t.run(['Nothing to do.']);
    expect(t.asked[2]).toContain('Thrown away by the owner earlier');
    expect(t.sent).toEqual([]);
  });

  it('refuses requests that make no sense', async () => {
    const t = await install();
    for (const [path, body, status] of [
      ['/signing/sign', { ids: [] }, 400],
      ['/signing/sign', { ids: ['missing'] }, 404],
      ['/signing/discard', null, 400],
    ] as const)
      expect((await t.request(path, body)).status, path).toBe(status);
  });

  it('goes with its chat', async () => {
    const t = await install();
    await t.run([mail('anna@acme.com'), 'It waits.']);
    t.workspace.deleteThread('chat');
    expect(t.held()).toEqual([]);
  });
});

describe('the folder over time', () => {
  function service() {
    const workspace = new WorkspaceStore(':memory:', 'owner');
    cleanups.push(() => workspace.close());
    const enqueue = vi.fn();
    const notify = vi.fn(async () => {});
    const signing = new SigningService({
      store: workspace.signing,
      holds: () => true,
      resumes: { enqueue },
      audit: workspace.computers,
      notify,
      dotName: () => 'Nova',
      ttlMs: 1000,
      changed: () => {},
    });
    const about = { runId: 'run', threadId: 'chat', dotId: 'nova' };
    const turn = (source: TurnSource, ref?: string) =>
      signing.forTurn({ ...about, source, ...(ref ? { ref } : {}) })!;
    const hold = (to: string) => {
      turn('task').hold!.hold(input(SEND, { to }));
      return workspace.signing.held().at(-1)!.id;
    };
    return { store: workspace.signing, signing, enqueue, notify, turn, hold };
  }

  it('tells the owner once per run', () => {
    const t = service();
    const turn = t.turn('task');
    turn.hold!.hold(input(SEND, { to: 'anna' }));
    turn.hold!.hold(input(SEND, { to: 'bo' }));
    turn.end();
    turn.end();
    expect(t.notify).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ title: 'Nova has 2 actions for you to sign' }),
    );
  });

  it('has the Dot look again at what became too old', () => {
    vi.useFakeTimers();
    cleanups.push(() => void vi.useRealTimers());
    const t = service();
    const id = t.hold('anna');
    vi.advanceTimersByTime(1001);
    expect(() => t.signing.sign([id])).toThrow('too old');
    expect(() => t.signing.change(id, [{ path: '/to', value: 'bo' }])).toThrow(
      'too old',
    );
    t.signing.renew([id]);
    expect(t.store.held()).toEqual([]);
    expect(t.enqueue).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        kind: 'signing',
        prompt: expect.stringContaining('waited too long'),
      }),
    );
    // It is prepared again, so it is not called "thrown away".
    expect(t.turn('task').prompt).not.toContain('Thrown away');
  });

  it('starts nothing twice after a restart in the middle of it', () => {
    const t = service();
    const ids = [t.hold('anna'), t.hold('bo')];
    t.signing.sign(ids);
    const { refId } = t.enqueue.mock.calls[0]![0] as { refId: string };
    // The first turn got as far as starting one of the two.
    expect(t.store.start(ids[0]!)).toBe(true);
    const again = t.turn('signing', refId);
    expect(again.prompt).toContain('it is not known whether they were done');
    expect(t.store.start(ids[0]!)).toBe(false);
    t.signing.settle(refId);
    expect(t.store.held().map((row) => row.id)).toEqual([ids[1]]);
    expect(t.store.get(ids[0]!)!.status).toBe('failed');
  });

  it('accepts only the signed call itself, once', async () => {
    const t = service();
    const id = t.hold('anna');
    t.signing.sign([id]);
    const row = t.store.get(id)!;
    const turn = new SignedTurn(t.store, [row]);
    const model = { chatStream: vi.fn() };
    const chunks: { type: string; toolCallId?: string }[] = [];
    for await (const chunk of turn
      .adapter(model as unknown as AnyTextAdapter)
      .chatStream({ model: 'm' } as never))
      chunks.push(chunk as never);
    const callId = chunks.find((chunk) => chunk.toolCallId)!.toolCallId!;
    expect(model.chatStream).not.toHaveBeenCalled();
    expect(turn.take('call_0', SEND, { to: 'anna' })).toBe(false);
    expect(turn.take(callId, SEND, { to: 'eve' })).toBe(false);
    expect(turn.take(callId, 'mcp__mail__other', { to: 'anna' })).toBe(false);
    expect(turn.take(callId, SEND, { to: 'anna' })).toBe(true);
    expect(turn.take(callId, SEND, { to: 'anna' })).toBe(false);
    expect(row.hash).toBe(hashOf(SEND, { to: 'anna' }));
  });
});

describe('the switch of a task', () => {
  it('is off, and can be set with the task or later', async () => {
    const t = await install();
    const made = async (more: object) =>
      (await (
        await t.request('/tasks', {
          prompt: 'Write to the clients.',
          threadId: 'chat',
          intervalSeconds: 3600,
          ...more,
        })
      ).json()) as { id: string; holdOutgoing: boolean };
    expect((await made({})).holdOutgoing).toBe(false);
    const { id, holdOutgoing } = await made({ holdOutgoing: true });
    expect(holdOutgoing).toBe(true);
    const path = `/tasks/${id}/hold-outgoing`;
    const off = await t.request(path, { hold: false }, 'PUT');
    expect(await off.json()).toMatchObject({ id, holdOutgoing: false });
    expect((await t.request(path, {}, 'PUT')).status).toBe(400);
    expect(
      (await t.request('/tasks/none/hold-outgoing', { hold: true }, 'PUT'))
        .status,
    ).toBe(404);
  });
});

describe('the folder on screen', () => {
  const action = (id: string, more: Partial<HeldAction> = {}): HeldAction => ({
    id,
    summary: 'Send email in Gmail',
    fields: [
      { path: '/to', label: 'To', value: `${id}@acme.com`, editable: true },
      { path: '/body', label: 'Body', value: 'Hello', editable: true },
      {
        path: '/key',
        label: 'Key',
        value: '',
        editable: false,
        hidden: true,
      },
    ],
    hardToUndo: true,
    changed: false,
    createdAt: 1,
    expired: false,
    ...more,
  });
  const requests: { path: string; method?: string; body: unknown }[] = [];

  function show(...actions: HeldAction[]) {
    requests.length = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string, init?: RequestInit) => {
        requests.push({
          path,
          method: init?.method,
          body: JSON.parse(String(init?.body)),
        });
        return new Response('{}', {
          headers: { 'Content-Type': 'application/json' },
        });
      }),
    );
    const folder: SigningFolder = {
      runId: 'run',
      dotId: 'nova',
      threadId: 'chat',
      createdAt: 1,
      actions,
    };
    const changed = vi.fn();
    let view!: ReactTestRenderer;
    act(() => {
      view = create(
        <SigningFolderCard
          folder={folder}
          dotName="Nova"
          who={null}
          onChanged={changed}
        />,
      );
    });
    const text = () => JSON.stringify(view.toJSON());
    const button = (name: string) =>
      view.root.findAll(
        (node) =>
          node.type === 'button' &&
          node.children.filter((c) => typeof c === 'string').join('') === name,
      )[0]!;
    const open = (index: number) =>
      act(() =>
        view.root
          .findAll((node) => node.props.className === 'signing-line')
          .at(index)!
          .props.onClick(),
      );
    const press = (name: string) =>
      act(async () => button(name).props.onClick());
    return { view, changed, text, button, open, press };
  }

  it('says what each action is about, and signs all only after all were opened', async () => {
    const t = show(action('anna'), action('bo'));
    expect(t.text()).toContain('anna@acme.com');
    expect(t.text()).not.toContain('Hello');
    expect(t.button('Sign all 2').props.disabled).toBe(true);
    t.open(0);
    expect(t.text()).toContain('Hello');
    expect(t.text()).toContain('A secret, not shown here');
    expect(t.button('Sign all 2').props.disabled).toBe(true);
    t.open(1);
    expect(t.button('Sign all 2').props.disabled).toBe(false);
    await t.press('Sign all 2');
    expect(requests).toEqual([
      {
        path: '/api/signing/sign',
        method: 'POST',
        body: { ids: ['anna', 'bo'] },
      },
    ]);
    expect(t.changed).toHaveBeenCalledOnce();
  });

  it('sends only what the owner changed', async () => {
    const t = show(action('anna'));
    t.open(0);
    await t.press('Change');
    const [, body] = t.view.root.findAllByType('input');
    act(() => body!.props.onChange({ target: { value: 'Dear Anna' } }));
    await act(async () =>
      t.view.root
        .findByType('form')
        .props.onSubmit({ preventDefault: () => {} }),
    );
    expect(requests).toEqual([
      {
        path: '/api/signing/anna',
        method: 'PATCH',
        body: { changes: [{ path: '/body', value: 'Dear Anna' }] },
      },
    ]);
  });

  it('offers another look instead of a signature for what is too old', async () => {
    const t = show(action('anna', { expired: true }), action('bo'));
    t.open(0);
    expect(t.button('Sign')).toBeUndefined();
    await t.press('Let Nova check it again');
    expect(requests[0]!.path).toBe('/api/signing/renew');
  });

  it('picks the lines that tell actions apart', () => {
    const field = (label: string, value: string) => ({
      path: label,
      label,
      value,
      editable: true,
    });
    expect(
      aboutText([
        field('Body', 'Hello'),
        field('Recipient email', 'anna@acme.com'),
        field('Subject', 'Your\noffer'),
        field('Tone', 'warm'),
      ]),
    ).toBe('anna@acme.com · Your offer');
  });
});
