// Take it back: what a turn changed in a Space goes back as it was, and can come back again.
import { DatabaseSync } from 'node:sqlite';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { inboxSnapshot } from '../src/server/inbox-routes.js';
import { Platform } from '../src/server/platform.js';
import { ReceiptStore } from '../src/server/receipt/store.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { KEEP_DAYS, SpaceChanges } from '../src/server/take-back/changes.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { Receipt } from '../src/shared/receipt.js';
import type { SpaceChange, TurnChanges } from '../src/shared/take-back.js';
import { ApprovalParts } from '../src/client/ApprovalCard';
import { ReceiptList } from '../src/client/receipt/ReceiptList';
import { TakeBack } from '../src/client/take-back/TakeBack';
import { completion } from './fixtures/model-stream.js';

// The test renderer has no page to draw the panel on.
vi.mock('react-dom', () => ({ createPortal: (children: unknown) => children }));

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const BYTES = { maxBytes: 100_000 };

/** A workspace, and a turn that writes the way the tools of a Dot do. */
function rig() {
  const workspace = new WorkspaceStore(':memory:', 'owner');
  cleanups.push(() => workspace.close());
  const { pages, spaceFiles: files, changes } = workspace;
  const space = workspace.spaces()[0]!.id;
  const dot = workspace.dots()[0]!.id;
  workspace.bindThread('chat', dot, 'Chat');
  const turn = (turnId: string) => {
    const record = changes.forTurn({ turnId, threadId: 'chat' });
    return {
      page: (title: string, content = '', parentId: string | null = null) =>
        record('page', space, null, () =>
          pages.create(space, { title, content, parentId }, null, dot),
        ).id,
      edit: (
        id: string,
        patch: { title?: string; content?: string; parentId?: string | null },
      ) =>
        record('page', space, id, () =>
          pages.update(
            space,
            id,
            { ...patch, expectedRevision: pages.get(space, id).revision },
            dot,
          ),
        ),
      file: (name: string, text: string) =>
        record('file', space, null, () =>
          files.create(space, { name, data: Buffer.from(text) }, BYTES),
        ).id,
      write: (id: string, text: string) =>
        record('file', space, id, () =>
          files.replaceContent(space, id, Buffer.from(text), BYTES.maxBytes),
        ),
    };
  };
  const text = (id: string) => files.content(space, id).data.toString();
  const byOwner = (id: string, content: string) =>
    pages.update(space, id, {
      content,
      expectedRevision: pages.get(space, id).revision,
    });
  const flags = (turnId: string) =>
    changes
      .list(turnId)
      .map(({ name, takenBack, changedSince }) => [
        name,
        takenBack,
        changedSince,
      ]);
  return {
    workspace,
    pages,
    files,
    changes,
    space,
    dot,
    turn,
    text,
    byOwner,
    flags,
  };
}

describe('taking a turn back', () => {
  it('puts pages and files as they were, and brings them back', () => {
    const r = rig();
    const old = r.pages.create(r.space, { title: 'Prices', content: 'Ten' }).id;
    const csv = r.files.create(
      r.space,
      { name: 'a.csv', data: Buffer.from('one') },
      BYTES,
    ).id;
    const t = r.turn('t1');
    t.edit(old, { title: 'New prices', content: 'Twelve' });
    t.write(csv, 'one\ntwo');
    t.write(csv, 'one\ntwo\nthree');
    const page = t.page('Report', 'Long');
    const file = t.file('report.md', '# Long');
    expect(r.changes.count('t1')).toEqual({ total: 4, takenBack: 0 });

    r.changes.move('t1', { back: true });
    expect(r.pages.get(r.space, old)).toMatchObject({
      title: 'Prices',
      content: 'Ten',
      author: 'owner',
    });
    expect(r.text(csv)).toBe('one');
    expect(r.pages.exists(r.space, page)).toBe(false);
    expect(r.files.list(r.space).map(({ id }) => id)).toEqual([csv]);
    expect(r.changes.count('t1')).toEqual({ total: 4, takenBack: 4 });
    // The text of the Dot is still in the history of the page.
    expect(r.pages.versions(r.space, old)[0]).toMatchObject({
      title: 'New prices',
      author: r.dot,
    });

    r.changes.move('t1', { back: false });
    expect(r.pages.get(r.space, old).content).toBe('Twelve');
    expect(r.text(csv)).toBe('one\ntwo\nthree');
    expect(r.pages.get(r.space, page)).toMatchObject({
      title: 'Report',
      content: 'Long',
      author: r.dot,
    });
    expect(r.text(file)).toBe('# Long');
    expect(r.changes.count('t1')).toEqual({ total: 4, takenBack: 0 });
    // And once more, from the start.
    r.changes.move('t1', { back: true });
    expect(r.text(csv)).toBe('one');
  });

  it('takes back one of them', () => {
    const r = rig();
    const t = r.turn('t1');
    const a = t.page('A');
    const b = t.page('B');
    r.changes.move('t1', { back: true, ids: [a] });
    expect(r.pages.list(r.space).map(({ id }) => id)).toEqual([b]);
    expect(r.flags('t1')).toEqual([
      ['A', true, false],
      ['B', false, false],
    ]);
  });

  it('leaves what somebody changed since, until it is named', () => {
    const r = rig();
    const page = r.pages.create(r.space, { title: 'Plan', content: 'v1' }).id;
    const t = r.turn('t1');
    t.edit(page, { content: 'v2' });
    const other = t.page('Other');
    r.byOwner(page, 'v3 by the owner');
    r.changes.move('t1', { back: true });
    expect(r.pages.get(r.space, page).content).toBe('v3 by the owner');
    expect(r.pages.exists(r.space, other)).toBe(false);
    expect(r.flags('t1')).toEqual([
      ['Plan', false, true],
      ['Other', true, false],
    ]);
    r.changes.move('t1', { back: true, ids: [page] });
    r.changes.move('t1', { back: true, anyway: true });
    expect(r.pages.get(r.space, page).content).toBe('v3 by the owner');
    r.changes.move('t1', { back: true, ids: [page], anyway: true });
    expect(r.pages.get(r.space, page).content).toBe('v1');
    // What the owner wrote is what comes back.
    r.changes.move('t1', { back: false, ids: [page] });
    expect(r.pages.get(r.space, page).content).toBe('v3 by the owner');
  });

  it('asks also when the owner wrote between two changes of the same turn', () => {
    const r = rig();
    const page = r.pages.create(r.space, { title: 'Plan', content: 'v1' }).id;
    const t = r.turn('t1');
    t.edit(page, { content: 'v2' });
    r.byOwner(page, 'v2 and a note');
    t.edit(page, { content: 'v3' });
    expect(r.flags('t1')).toEqual([['Plan', false, true]]);
  });

  it('is not confused by an owner who undid their own change', () => {
    const r = rig();
    const t = r.turn('t1');
    const page = t.page('Plan', 'v1');
    r.byOwner(page, 'v2');
    r.byOwner(page, 'v1');
    expect(r.flags('t1')).toEqual([['Plan', false, false]]);
  });

  it('goes back turn by turn', () => {
    const r = rig();
    const page = r.pages.create(r.space, { title: 'Log', content: '0' }).id;
    r.turn('t1').edit(page, { content: '1' });
    r.turn('t2').edit(page, { content: '2' });
    expect(r.flags('t1')).toEqual([['Log', false, true]]);
    r.changes.move('t2', { back: true });
    expect(r.flags('t1')).toEqual([['Log', false, false]]);
    r.changes.move('t1', { back: true });
    expect(r.pages.get(r.space, page).content).toBe('0');
  });

  it('keeps the tree together in both directions', () => {
    const r = rig();
    const old = r.pages.create(r.space, { title: 'Old', content: 'x' }).id;
    const t = r.turn('t1');
    t.edit(old, { content: 'y' });
    const first = t.page('First');
    const folder = t.page('Folder');
    t.edit(first, { parentId: folder });
    t.edit(old, { parentId: folder });
    t.edit(folder, { content: 'Index' });
    const places = () =>
      Object.fromEntries(
        r.pages.list(r.space).map(({ title, parentId }) => [title, parentId]),
      );
    const after = places();
    r.changes.move('t1', { back: true });
    expect(places()).toEqual({ Old: null });
    expect(r.flags('t1').every(([, , changed]) => !changed)).toBe(true);
    r.changes.move('t1', { back: false });
    expect(places()).toEqual(after);
    // Only the folder: what was under it moves up, and nobody else changed that.
    r.changes.move('t1', { back: true, ids: [folder] });
    expect(places()).toEqual({ Old: null, First: null });
    expect(r.flags('t1').map(([, , changed]) => changed)).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('keeps the name that the owner gave to a file, and finds a free one', () => {
    const r = rig();
    const csv = r.files.create(
      r.space,
      { name: 'a.csv', data: Buffer.from('1') },
      BYTES,
    ).id;
    const t = r.turn('t1');
    t.write(csv, '2');
    const made = t.file('b.csv', 'b');
    r.files.update(r.space, csv, { name: 'mine.csv' });
    r.changes.move('t1', { back: true, ids: [csv], anyway: true });
    expect(r.files.get(r.space, csv).name).toBe('mine.csv');
    expect(r.text(csv)).toBe('1');
    r.changes.move('t1', { back: true, ids: [made] });
    r.files.create(r.space, { name: 'b.csv', data: Buffer.from('') }, BYTES);
    r.changes.move('t1', { back: false, ids: [made] });
    expect(r.files.get(r.space, made).name).toBe('b (2).csv');
  });

  it('does not list a change that changed nothing', () => {
    const r = rig();
    const page = r.pages.create(r.space, { title: 'Same', content: 'x' }).id;
    r.turn('t1').edit(page, { content: 'x' });
    expect(r.changes.count('t1').total).toBe(0);
  });
});

describe('how long it is kept', () => {
  it('goes with the chat, and with what the owner deletes', () => {
    const r = rig();
    const t = r.turn('t1');
    t.page('A');
    const b = t.page('B');
    r.changes.forget('page', b);
    expect(r.changes.list('t1').map(({ name }) => name)).toEqual(['A']);
    r.workspace.deleteThread('chat');
    expect(r.changes.count('t1').total).toBe(0);
  });

  it('has a limit in days and in bytes, and never cuts a turn in half', () => {
    const db = new DatabaseSync(':memory:');
    cleanups.push(() => db.close());
    const texts = new Map<string, string>();
    const shelf = {
      snapshot: (_space: string, id: string) =>
        texts.has(id)
          ? {
              name: id,
              parentId: null,
              rest: {},
              data: Buffer.from(texts.get(id)!),
            }
          : undefined,
      stamp: (_space: string, id: string) => texts.get(id) ?? '',
      putBack() {},
    };
    let now = 0;
    const changes = new SpaceChanges(
      db,
      { page: shelf, file: shelf },
      () => 'Home',
      () => now,
      25,
    );
    const overwrite = (turnId: string, id: string) => {
      texts.set(id, 'x'.repeat(10));
      changes.forTurn({ turnId, threadId: 'c' })('file', 's', id, () => {
        texts.set(id, `new in ${turnId}`);
        return { id, spaceId: 's' };
      });
    };
    const totals = () =>
      ['t1', 't2', 't3'].map((turn) => changes.count(turn).total);
    overwrite('t1', 'a');
    overwrite('t1', 'b');
    expect(totals()).toEqual([2, 0, 0]);
    overwrite('t2', 'c');
    expect(totals()).toEqual([0, 1, 0]);
    now = KEEP_DAYS * 86_400_000 + 1;
    overwrite('t3', 'd');
    expect(totals()).toEqual([0, 0, 1]);
  });

  it('works with receipts from before', () => {
    const db = new DatabaseSync(':memory:');
    cleanups.push(() => db.close());
    db.exec(
      `CREATE TABLE receipts(messageId TEXT PRIMARY KEY, threadId TEXT NOT NULL,
        open INTEGER NOT NULL, inboxItemId TEXT, lines TEXT NOT NULL, createdAt INTEGER NOT NULL);
       INSERT INTO receipts VALUES ('m', 'c', 0, NULL, '[]', 1);`,
    );
    const receipts = new ReceiptStore(db);
    expect(receipts.list('c')).toEqual([{ messageId: 'm', lines: [] }]);
    receipts.finish({
      messageId: 'n',
      turnId: 't',
      threadId: 'c',
      forInbox: false,
      lines: [{ state: 'done', text: 'x' }],
    });
    expect(receipts.ofTurn('t')?.messageId).toBe('n');
  });
});

type Reply = string | [tool: string, args: Record<string, unknown>];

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
  const bodies: string[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    bodies.push(String(init?.body));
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
            id: `call_${bodies.length}`,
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
  workspace.bindThread('chat', workspace.dots()[0]!.id, 'Work');
  const say = (text: string, source?: 'task') =>
    platform.turn(
      'chat',
      text,
      new AbortController().signal,
      source ? { source, ref: 'none' } : undefined,
    );
  return { platform, workspace, bodies, request, say };
}

describe('from the receipt', () => {
  it('takes back the work of a turn, and tells the Dot', async () => {
    const t = install(
      ['create_space_page', { title: 'Prices', content: 'Ten' }],
      ['save_space_file', { name: 'prices.csv', content: 'a,1' }],
      ['set_reminder', { text: 'Call Mia', inMinutes: 60 }],
      'All done.',
      'Understood.',
    );
    const changed = vi.fn();
    vi.spyOn(t.platform.events, 'emit').mockImplementation(changed);
    await t.say('Save the prices.');
    const read = async () => {
      const response = await t.request('/conversations/chat/receipts');
      return ((await response.json()) as { receipts: Receipt[] }).receipts;
    };
    const [receipt] = await read();
    expect(receipt!.changes).toEqual({ total: 2, takenBack: 0 });
    const path = `/turns/${receipt!.turnId}/changes`;
    const before = (await (await t.request(path)).json()) as TurnChanges;
    expect(before.changes).toMatchObject([
      { kind: 'page', name: 'Prices', space: 'Everyday', created: true },
      { kind: 'file', name: 'prices.csv', takenBack: false },
    ]);
    // The rest of the receipt, which stays.
    expect(before.stays).toEqual(
      receipt!.lines
        .filter(({ state, inSpace }) => state === 'done' && !inSpace)
        .map(({ text }) => text),
    );

    changed.mockClear();
    const response = await t.request(path, 'POST', { back: true });
    const after = (await response.json()) as TurnChanges;
    expect(after.changes.every(({ takenBack }) => takenBack)).toBe(true);
    expect(changed).toHaveBeenCalledWith('workspace.changed', {});
    expect((await read())[0]!.changes).toEqual({ total: 2, takenBack: 2 });
    expect(t.workspace.pages.list(before.changes[0]!.spaceId)).toEqual([]);

    const told = /takenBack\\":\[/;
    expect(t.bodies.join()).not.toMatch(told);
    await t.say('And now?');
    expect(t.bodies.at(-1)).toMatch(told);
    expect(t.bodies.at(-1)).toContain('new page');
  });

  it('refuses a request that says nothing, and has nothing for an unknown turn', async () => {
    const t = install();
    for (const body of [{}, { back: 'yes' }, { back: true, ids: [] }])
      expect(
        (await t.request('/turns/none/changes', 'POST', body)).status,
      ).toBe(400);
    expect(await (await t.request('/turns/none/changes')).json()).toEqual({
      changes: [],
      stays: [],
    });
  });

  it('is offered on finished work in the inbox', async () => {
    const t = install(
      ['create_space_page', { title: 'Monday', content: 'x' }],
      'Done.',
    );
    await t.say('Report.', 'task');
    t.platform.finishedWork('chat', 'task', 'Done.');
    expect(inboxSnapshot(t.workspace).results[0]!.receipt).toMatchObject({
      turnId: expect.any(String),
      changes: { total: 1, takenBack: 0 },
    });
  });

  it('forgets a page that the owner deletes', async () => {
    const t = install(
      ['create_space_page', { title: 'Diary', content: 'x' }],
      'Done.',
    );
    await t.say('Save it.');
    const { turnId } = t.workspace.receipts.list('chat')[0]!;
    const [page] = t.workspace.changes.list(turnId!);
    await t.request(`/spaces/${page!.spaceId}/pages/${page!.id}`, 'DELETE');
    expect(t.workspace.changes.list(turnId!)).toEqual([]);
  });
});

describe('the panel', () => {
  const change = (
    name: string,
    more: Partial<SpaceChange> = {},
  ): SpaceChange => ({
    kind: 'page',
    id: name,
    spaceId: 's',
    space: 'Home',
    name,
    created: false,
    takenBack: false,
    changedSince: false,
    ...more,
  });
  const show = async (element: React.ReactElement, first: TurnChanges) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('document', {
      activeElement: null,
      body: { style: {} },
      addEventListener() {},
      removeEventListener() {},
    });
    const sent: unknown[] = [];
    vi.stubGlobal('fetch', async (_url: string, init?: RequestInit) => {
      if (init?.method !== 'POST') return Response.json(first);
      const body = JSON.parse(String(init.body)) as { back: boolean };
      sent.push(body);
      return Response.json({
        ...first,
        changes: first.changes.map((item) => ({
          ...item,
          takenBack: body.back,
        })),
      });
    });
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(element, {
        createNodeMock: () => ({
          focus() {},
          contains: () => false,
          querySelectorAll: () => [],
          querySelector: () => null,
        }),
      });
    });
    cleanups.push(() => act(async () => view.unmount()));
    const text = () => JSON.stringify(view.toJSON());
    const press = (label: string) =>
      act(async () =>
        view.root
          .find(
            (node) =>
              node.type === 'button' &&
              (node.props['aria-label'] === label ||
                node.children.filter((c) => typeof c === 'string').join('') ===
                  label),
          )
          .props.onClick(),
      );
    return { sent, text, press };
  };

  it('takes everything back, and lists what stays', async () => {
    const onMoved = vi.fn();
    const page = await show(
      <TakeBack turnId="t" onMoved={onMoved} onClose={() => {}} />,
      {
        changes: [change('A'), change('B', { created: true })],
        stays: ['Called “send_email” in crm'],
      },
    );
    expect(page.text()).toContain('cannot be taken back here');
    expect(page.text()).toContain('send_email');
    await page.press('Take all 2 back');
    expect(page.sent).toEqual([{ back: true }]);
    expect(onMoved).toHaveBeenCalledOnce();
    await page.press('Bring all 2 back');
    expect(page.sent[1]).toEqual({ back: false });
  });

  it('asks before it touches what was changed since', async () => {
    const page = await show(
      <TakeBack turnId="t" onMoved={() => {}} onClose={() => {}} />,
      { changes: [change('A', { changedSince: true })], stays: [] },
    );
    expect(page.text()).not.toContain('Take all');
    await page.press('Take back: A');
    expect(page.sent).toEqual([]);
    expect(page.text()).toContain('in place of those changes');
    await page.press('Leave it');
    await page.press('Take back: A');
    await page.press('Take back anyway: A');
    expect(page.sent).toEqual([{ back: true, ids: ['A'], anyway: true }]);
  });

  it.each([
    [0, 'Take it back'],
    [1, '1 of 2 taken back'],
    [2, 'Taken back'],
  ])('opens from the receipt (%i taken back)', async (takenBack, label) => {
    const page = await show(
      <ReceiptList
        receipt={{
          messageId: 'm',
          turnId: 't',
          lines: [{ state: 'done', text: 'Created the page “A”' }],
          changes: { total: 2, takenBack },
        }}
      />,
      { changes: [], stays: [] },
    );
    expect(page.text()).toContain(label);
  });

  it('says on an approval what cannot be taken back', async () => {
    const card = async (tool: string) =>
      (
        await show(<ApprovalParts summary="s" exact="x" tool={tool} />, {
          changes: [],
          stays: [],
        })
      ).text();
    expect(await card('mcp__crm__send_email')).toContain('cannot take it back');
    expect(await card('computer_exec')).toContain('cannot take it back');
    expect(await card('update_space_file')).not.toContain('take it back');
    expect(await card('request_approval')).not.toContain('take it back');
  });
});
