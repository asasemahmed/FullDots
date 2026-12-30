// Full access as a switch: the API, what stays saved behind it, and what is left when it is off again.
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { effectiveDelegates, teamPrompt } from '../src/server/team-service.js';
import {
  CHANGE_DOT,
  CHANGE_ROUTINE,
  LIST_DOTS,
  MANAGE_AREAS,
  SET_UP,
  type ManageArea,
} from '../src/shared/managing.js';
import type { Dot } from '../src/shared/types.js';
import { FakeComputer } from './fixtures/fake-computer.js';
import { fullDot, READ_MAIL, SEND_MAIL } from './fixtures/full-access.js';
import { changeRow, cleanups } from './fixtures/managed-dot.js';

type Install = Awaited<ReturnType<typeof fullDot>>;
const scoutOf = (t: Install, name = 'Scout') =>
  t.workspace.createDot(t.dot.spaceId, name, 'Finds things.', true, true);
function folder() {
  const made = mkdtempSync(path.join(tmpdir(), 'fulldots-full-access-'));
  cleanups.unshift(() => rmSync(made, { recursive: true, force: true }));
  return path.join(made, 'db.sqlite');
}
/** Every table of a database, with its rows as text. */
function tablesOf(file: string) {
  const db = new DatabaseSync(file, { readOnly: true });
  const names = db
    .prepare("SELECT name FROM sqlite_master WHERE type='table'")
    .all()
    .map((row) => String(row.name));
  const all = Object.fromEntries(
    names.map((name) => [
      name,
      db
        .prepare(`SELECT * FROM "${name}"`)
        .all()
        .map((row) => JSON.stringify(row))
        .sort(),
    ]),
  );
  db.close();
  return all;
}

describe('the API', () => {
  it('switches it on and off, and leaves the settings of the Dot as they are', async () => {
    const t = await fullDot({ full: false, areas: ['routines'] });
    const saved = t.workspace.dot(t.dot.id)!;
    expect(saved.fullAccess).toBe(false);
    const put = (body: object) =>
      t.request(`/dots/${t.dot.id}`, 'PUT', body) as Promise<{
        status: number;
        body: Dot;
      }>;
    const on = await put({ fullAccess: true });
    expect(on.status).toBe(200);
    expect(on.body).toMatchObject({
      fullAccess: true,
      approvalMode: 'writes',
      manages: ['routines'],
      memoryAllowed: false,
      researchAllowed: false,
      spaceIds: saved.spaceIds,
    });
    // What the form saves besides stays its own, and the switch stays on.
    const other = await put({ approvalMode: 'sensitive' });
    expect(other.body).toMatchObject({
      fullAccess: true,
      approvalMode: 'sensitive',
    });
    const { dots } = (await t.request('/workspace')).body as { dots: Dot[] };
    expect(dots.find(({ id }) => id === t.dot.id)).toMatchObject({
      fullAccess: true,
      memoryAllowed: false,
      manages: ['routines'],
    });
    expect((await put({ fullAccess: 'yes' })).status).toBe(400);
    const off = await put({ fullAccess: false, approvalMode: 'writes' });
    expect(off.body).toEqual(saved);
  });

  it('makes a Dot with it, and without it when nothing is said', async () => {
    const t = await fullDot({ full: false });
    const make = async (more: object) =>
      (
        await t.request('/dots', 'POST', {
          spaceId: t.dot.spaceId,
          name: 'Mia',
          instructions: 'Help.',
          researchAllowed: false,
          memoryAllowed: false,
          ...more,
        })
      ).body as Dot;
    expect((await make({})).fullAccess).toBe(false);
    expect(await make({ fullAccess: true })).toMatchObject({
      fullAccess: true,
      memoryAllowed: false,
      approvalMode: 'sensitive',
    });
  });

  it('says what counts now and what is saved', async () => {
    const t = await fullDot({ computer: new FakeComputer() });
    const at = (rest: string) => t.request(`/dots/${t.dot.id}${rest}`);
    expect((await at('/connectors')).body).toEqual({ grants: [], full: true });
    const permissions = { enabled: true, browser: true, files: true };
    const none = { enabled: false, browser: false, files: false, shell: false };
    expect((await at('/computer')).body).toMatchObject({
      permissions: { ...permissions, shell: true, desktop: false },
      saved: none,
    });
    // The owner changes what is saved, and nothing of the rest is written down.
    await t.request(`/dots/${t.dot.id}/computer/permissions`, 'PATCH', {
      enabled: true,
    });
    t.workspace.setFullAccess(t.dot.id, false);
    expect(t.workspace.computers.permissions(t.dot.id)).toMatchObject({
      ...none,
      enabled: true,
    });
    expect((await at('/connectors')).body).toEqual({ grants: [] });
  });
});

describe('switched off again', () => {
  it('leaves every setting as it was, whatever the Dot did meanwhile', async () => {
    const file = folder();
    const t = await fullDot({
      full: false,
      file,
      computer: new FakeComputer(),
    });
    scoutOf(t);
    t.workspace.rules.set(t.dot.id, { publish: 'ask' });
    const before = tablesOf(file);
    const dot = t.workspace.dot(t.dot.id)!;
    await t.request(`/dots/${t.dot.id}`, 'PUT', { fullAccess: true });
    await t.run(['computer_exec', { command: 'npm test' }]);
    await t.run(SEND_MAIL);
    await t.run(READ_MAIL);
    expect(t.mails).toHaveLength(1);
    await t.request(`/dots/${t.dot.id}`, 'PUT', { fullAccess: false });
    expect(t.workspace.dot(t.dot.id)).toEqual(dot);
    const after = tablesOf(file);
    const changed = Object.keys(after).filter(
      (name) => JSON.stringify(after[name]) !== JSON.stringify(before[name]),
    );
    // These tell what happened. None of them says what a Dot may do.
    expect(changed.sort()).toEqual(CHANGED_BY_USE);
  });

  it('withdraws what waits in a part it may not change any more, and only that', async () => {
    const t = await fullDot({ areas: ['routines'] });
    const { id } = scoutOf(t);
    const task = t.routine();
    const put = (fullAccess: boolean) =>
      t.request(`/dots/${t.dot.id}`, 'PUT', { fullAccess });
    await t.run([CHANGE_DOT, { action: 'delete', id }]);
    expect(t.waiting()).toHaveLength(1);
    await put(false);
    expect(t.waiting()).toEqual([]);
    await put(true);
    await t.run([CHANGE_ROUTINE, { action: 'delete', id: task.id }]);
    await put(false);
    expect(t.waiting()).toMatchObject([{ tool: CHANGE_ROUTINE }]);
  });

  it('ends its work with the Dots it can no longer hand work to', async () => {
    const t = await fullDot();
    const [ticked, other] = [scoutOf(t), scoutOf(t, 'Mia')];
    t.workspace.team.setDelegates(t.dot.id, [ticked.id]);
    expect(effectiveDelegates(t.workspace, t.dot.id).sort()).toEqual(
      [ticked.id, other.id].sort(),
    );
    const hand = (target: Dot) =>
      t.platform.team.handOff({
        from: t.workspace.dot(t.dot.id)!,
        target,
        threadId: 'chat',
        brief: 'Look',
        deliverable: 'A list',
        batchKey: null,
        origin: 'dot',
      });
    const [kept, ended] = [hand(ticked), hand(other)];
    await t.request(`/dots/${t.dot.id}`, 'PUT', { fullAccess: false });
    expect(effectiveDelegates(t.workspace, t.dot.id)).toEqual([ticked.id]);
    expect(t.workspace.team.get(kept.id)!.status).toBe('running');
    expect(t.workspace.team.get(ended.id)).toMatchObject({
      status: 'stopped',
      result: 'Cancelled: Full access was switched off.',
    });
    // Nothing more happens here once the test is over.
    t.platform.team.cancelFrom('chat');
  });

  it('is what the version before sees: it reads only the columns it knows', async () => {
    const file = folder();
    const t = await fullDot({ file, areas: ['routines'] });
    await t.run(SEND_MAIL);
    const db = new DatabaseSync(file, { readOnly: true });
    const row = db
      .prepare(
        'SELECT approvalMode, manages, researchAllowed, memoryAllowed, historySearch, fullAccess FROM dots WHERE id=?',
      )
      .get(t.dot.id);
    const count = (sql: string) =>
      (db.prepare(sql).get(t.dot.id) as { n: number }).n;
    expect(row).toEqual({
      approvalMode: 'writes',
      manages: '["routines"]',
      researchAllowed: 0,
      memoryAllowed: 0,
      historySearch: 0,
      fullAccess: 1,
    });
    expect(
      count('SELECT count(*) AS n FROM dot_connectors WHERE dotId=?'),
    ).toBe(0);
    expect(count('SELECT count(*) AS n FROM dot_spaces WHERE dotId=?')).toBe(1);
    db.close();
  });
});

describe('no way around the switch', () => {
  it('no tool of a Dot sets it, and a Dot it makes does not get it', async () => {
    const t = await fullDot({ areas: ['routines'], mode: 'sensitive' });
    const { id } = scoutOf(t);
    await t.run([CHANGE_DOT, { action: 'change', id, fullAccess: true }]);
    await t.run([
      CHANGE_DOT,
      { action: 'create', name: 'Reader', role: 'You read.', fullAccess: true },
    ]);
    expect(t.workspace.dots().filter((dot) => dot.fullAccess)).toHaveLength(1);
    await t.run([
      SET_UP,
      { dots: [{ name: 'Helper', role: 'You help.', does: 'helps' }] },
    ]);
    // It gets what the owner set for its maker, and nothing of what Full access adds.
    expect(t.named('Helper')).toMatchObject({
      fullAccess: false,
      approvalMode: 'sensitive',
      manages: ['routines'],
      memoryAllowed: false,
      researchAllowed: false,
      spaceIds: [t.dot.spaceId],
    });
  });

  it('a pack does not carry it', async () => {
    const t = await fullDot();
    const { body } = await t.request(`/dots/${t.dot.id}/pack`);
    expect(JSON.stringify(body)).not.toMatch(/fullAccess|manages/);
    const made = await t.request('/dots/import-pack', 'POST', body);
    expect(made.status).toBe(201);
    const copy = t.workspace
      .dots()
      .filter(({ id }) => id !== t.dot.id)
      .at(-1)!;
    expect(copy).toMatchObject({ fullAccess: false, manages: [] });
    const forged = await t.request('/dots/import-pack', 'POST', {
      ...(body as object),
      fullAccess: true,
    });
    expect(forged.status).toBe(400);
  });

  it('a Dot of the owner’s own agent does not get anything from it', async () => {
    const t = await fullDot();
    t.workspace.setAgentEndpoint(t.dot.id, 'https://agent.example/run', null);
    expect(t.workspace.connectors.usable(t.dot.id)).toEqual([]);
    expect(effectiveDelegates(t.workspace, t.dot.id)).toEqual([]);
  });
});

describe('what every Dot pays for managing', () => {
  it('stays small, because it is in front of the model in every turn', async () => {
    const size = async (areas: ManageArea[]) => {
      const t = await fullDot({ full: false, areas });
      await t.run('Hello.');
      const { sizes, system } = t.requests[0]!;
      return Object.values(sizes).reduce((a, b) => a + b, system.length);
    };
    const more = (await size([...MANAGE_AREAS])) - (await size([]));
    // About 2,400 tokens with message_dot, and two thirds of it are the names and limits of the fields.
    expect(more).toBeLessThan(9700);
  });
});

describe('around it', () => {
  it('a deleted Dot leaves no computer running that it used only through Full access', async () => {
    const computer = new FakeComputer();
    const t = await fullDot({ computer });
    scoutOf(t);
    expect(t.workspace.computers.has(t.dot.id)).toBe(false);
    const halt = vi
      .spyOn(t.platform.computers, 'halt')
      .mockResolvedValue(undefined as never);
    await t.platform.computers.start(t.dot.id).catch(() => undefined);
    expect(t.workspace.computers.has(t.dot.id)).toBe(true);
    expect(t.workspace.computers.saved(t.dot.id).enabled).toBe(false);
    expect((await t.request(`/dots/${t.dot.id}`, 'DELETE')).status).toBe(200);
    expect(halt).toHaveBeenCalledWith(t.dot.id);
    expect(t.workspace.hasFullAccess(t.dot.id)).toBe(false);
  });

  it('a new Dot works on the model of its maker, and the card says which', async () => {
    const t = await fullDot({ full: false, areas: ['dots'] });
    const { id } = t.workspace.modelProviders.create({
      presetId: 'custom',
      name: 'My machine',
      baseUrl: 'https://unused.invalid/v1',
      key: { kind: 'none' },
      extra: {},
    });
    t.workspace.updateDot(t.dot.id, {
      ...t.workspace.dot(t.dot.id)!,
      model: 'small-local',
      modelProviderId: id,
    });
    await t.run(
      [CHANGE_DOT, { action: 'create', name: 'Reader', role: 'You read.' }],
      'Shall I?',
    );
    expect(changeRow(t.waiting()[0]!, 'Model')!.after).toBe(
      'small-local from My machine',
    );
    await t.answer();
    expect(t.named('Reader')).toMatchObject({
      model: 'small-local',
      modelProviderId: id,
    });
  });

  it('says in one phrase what such a Dot may do', async () => {
    const t = await fullDot();
    await t.run([LIST_DOTS, {}]);
    const { last } = t.requests.at(-1)!;
    expect(last).toContain('do everything (Full access)');
    expect(last).not.toContain('search the web');
  });

  it('names a dozen teammates in the prompt, and counts the rest', () => {
    const mates = Array.from({ length: 15 }, (_, n) => ({
      name: `Dot ${n + 1}`,
      instructions: n ? 'Reads the press.\nMore.' : '',
    })) as Dot[];
    const text = teamPrompt(mates);
    expect(text).toContain('Dot 1; Dot 2 (Reads the press.)');
    expect(text).toContain('Dot 12 (Reads the press.); and 3 more.');
    expect(text).not.toContain('Dot 13');
  });

  it('search_past_chats brings the marks of the chats it quotes', async () => {
    const t = await fullDot();
    const { id } = t.workspace.bindThread('old', t.dot.id, 'Invoices');
    const site = { kind: 'website' as const, name: 'a.example' };
    t.workspace.outsideText.wasRead(id, [site]);
    t.replies.push('The invoice numbers are in the spreadsheet.');
    await t.platform.turn('old', 'Where?', new AbortController().signal);
    await t.run(['search_past_chats', { query: 'zebra' }]);
    expect(t.workspace.outsideText.all('chat')).toEqual([]);
    await t.run(['search_past_chats', { query: 'invoice numbers' }]);
    expect(t.workspace.outsideText.all('chat')).toEqual([site]);
  });
});

/** What the turns of the test above write down. */
const CHANGED_BY_USE = [
  'action_audit',
  'chat_runs',
  'chat_threads',
  'dot_usage',
  'outside_text',
  'receipts',
  'sqlite_sequence',
  'thread_authors',
];
