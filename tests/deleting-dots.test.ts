// Deleting a Dot: it is out of sight and does nothing, it can come back as it was, and after 30 days nothing
// of it is left.
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { DOT_COLUMNS, eraseDotRows } from '../src/server/dots/data.js';
import { createBackgroundRunner } from '../src/server/task-executor.js';
import { DELETED_KEPT_DAYS } from '../src/shared/deleted-dots.js';
import { cleanups, managedDot } from './fixtures/managed-dot.js';

const DAY = 86_400_000;

function install(options: { file?: string } = {}) {
  const t = managedDot({ areas: [], ...options });
  const scout = t.workspace.createDot(
    t.dot.spaceId,
    'Scout',
    'Finds things.',
    true,
    true,
  );
  t.workspace.bindThread('theirs', scout.id, 'Theirs');
  const inChat = (threadId: string, input = {}) => {
    const task = t.store.createTask('Look at their page.', {
      intervalSeconds: 3600,
      ...input,
    });
    t.workspace.bindTask(task.id, threadId);
    return task;
  };
  const ids = async (path: string, key: string) =>
    (
      (await t.request(path)).body as unknown as Record<
        string,
        { id: string }[]
      >
    )[key]!.map(({ id }) => id);
  const remove = () => t.request(`/dots/${scout.id}`, 'DELETE');
  const restore = () =>
    t.request(`/deleted-dots/${scout.id}/restore`, 'POST', {});
  return { ...t, scout, inChat, ids, remove, restore };
}
function folder() {
  const made = mkdtempSync(path.join(tmpdir(), 'fulldots-deleting-'));
  cleanups.unshift(() => rmSync(made, { recursive: true, force: true }));
  return path.join(made, 'db.sqlite');
}
const team = (
  t: ReturnType<typeof install>,
  name: string,
  lead: string,
  member?: string,
) =>
  t.workspace.teams.create({
    name,
    description: '',
    emoji: '🚀',
    color: 'sky',
    leadDotId: lead,
    reviewerDotId: null,
    members: member ? [{ dotId: member, role: 'Reads' }] : [],
  });

describe('a deleted Dot', () => {
  it('is in no list, and its chats cannot be opened', async () => {
    const t = install();
    const task = t.inChat('theirs');
    expect((await t.request(`/dots/${t.scout.id}/belongings`)).body).toEqual({
      chats: 1,
      routines: 1,
      triggers: 0,
      leads: [],
      channels: [],
      working: false,
      computer: false,
    });
    expect((await t.remove()).status).toBe(200);
    expect(await t.ids('/workspace', 'dots')).not.toContain(t.scout.id);
    expect(await t.ids('/workspace', 'conversations')).toEqual(['chat']);
    expect(await t.ids('/state', 'tasks')).not.toContain(task.id);
    expect(t.workspace.dot(t.scout.id)).toBeUndefined();
    expect(() => t.workspace.requireThread('theirs')).toThrow();
    expect(await t.ids('/deleted-dots', 'dots')).toEqual([t.scout.id]);
    // It is gone for whoever tries again.
    expect((await t.remove()).status).toBe(404);
  });

  it('does nothing, and what came due runs once it is back', async () => {
    const t = install();
    const task = t.inChat('theirs');
    t.store.action(task.id, 'run');
    await t.remove();
    const runner = createBackgroundRunner(t.platform, {
      mode: 'live',
      baseUrl: 'https://unused.invalid',
    });
    await runner.tick();
    expect(t.requests).toEqual([]);
    await t.restore();
    await runner.tick();
    await vi.waitFor(() => expect(t.requests).toHaveLength(1));
    await vi.waitFor(() =>
      expect(t.store.task(task.id)!.status).toBe('completed'),
    );
  });

  it('stops what it is doing', async () => {
    const t = install();
    const task = t.inChat('theirs');
    t.store.action(task.id, 'run');
    expect(t.store.claim()).toMatchObject({ id: task.id });
    await t.remove();
    expect(t.store.task(task.id)).toMatchObject({
      status: 'interrupted',
      error: expect.stringContaining('the Dot was deleted'),
      failures: 0,
    });
    // Its schedule goes on once it is back. The owner did this, so there is nothing to tell them.
    await t.restore();
    expect(t.store.task(task.id)!.nextRunAt).toBeGreaterThan(Date.now());
    expect(t.workspace.inbox.list('result')).toEqual([]);
  });

  it('is not reached by its webhook', async () => {
    const t = install();
    const made = await t.request('/triggers', 'POST', {
      name: 'Mail',
      kind: 'webhook',
      threadId: 'theirs',
      prompt: 'Read the mail that came in.',
    });
    expect(made.status, JSON.stringify(made.body)).toBeLessThan(300);
    expect(await t.ids('/triggers', 'triggers')).toHaveLength(1);
    await t.remove();
    expect(await t.ids('/triggers', 'triggers')).toEqual([]);
    const [trigger] = t.workspace.triggers.list();
    const send = () =>
      t.platform.triggers.receive(trigger!.id, {
        headers: new Headers(),
        body: new Uint8Array(),
        query: new URLSearchParams(),
      }).status;
    expect(send()).toBe(404);
    await t.restore();
    // It has a secret, and this request does not.
    expect(send()).toBe(401);
  });

  it('leaves the teammates of others, and is one again', async () => {
    const t = install();
    const path = `/dots/${t.dot.id}/team`;
    const mates = async () =>
      ((await t.request(path)).body as { delegateIds: string[] }).delegateIds;
    t.workspace.team.setDelegates(t.dot.id, [t.scout.id]);
    await t.remove();
    expect(await mates()).toEqual([]);
    // The owner saves the form meanwhile.
    expect((await t.request(path, 'PUT', { delegateIds: [] })).status).toBe(
      200,
    );
    await t.restore();
    expect(await mates()).toEqual([t.scout.id]);
  });

  it('holds back what others had to do in its chats', async () => {
    const t = install();
    t.workspace.participants.add('theirs', t.dot.id);
    await t.remove();
    const done = t.platform.resumes.enqueue({
      threadId: 'theirs',
      dotId: t.dot.id,
      kind: 'handoff',
      refId: 'x',
      prompt: 'Go on.',
      source: 'handoff',
    });
    expect(done.dotId).toBe(t.dot.id);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(t.requests).toEqual([]);
    expect(t.workspace.resumes.all()).toHaveLength(1);
  });

  it('leaves the planned work of a chat it was a guest in alone', async () => {
    const t = install();
    t.workspace.participants.add('chat', t.scout.id);
    const task = t.inChat('chat');
    const card = t.workspace.approvals.create({
      threadId: 'chat',
      dotId: t.scout.id,
      toolCallId: 'call',
      tool: 'request_approval',
      argsHash: null,
      summary: 'May I go on?',
      argsRedacted: '',
      ttlMs: DAY,
    });
    const question = t.workspace.inbox.create({
      kind: 'question',
      dotId: t.scout.id,
      threadId: 'chat',
      title: 'Scout has a question',
      text: 'Which one?',
    });
    t.workspace.handoffs.create({
      threadId: 'chat',
      dotId: t.scout.id,
      kind: 'other',
      reason: 'Sign in, please.',
    });
    t.workspace.resumes.add({
      threadId: 'chat',
      dotId: t.scout.id,
      kind: 'handoff',
      refId: 'x',
      prompt: 'Go on.',
      source: 'handoff',
    });
    const waits = () => [
      t.platform.waitsForOwner('chat'),
      t.platform.turns.exclusions().threadIds.includes('chat'),
    ];
    expect(waits()).toEqual([true, true]);
    await t.remove();
    expect(waits()).toEqual([false, false]);

    const runner = createBackgroundRunner(t.platform, {
      mode: 'live',
      baseUrl: 'https://unused.invalid',
    });
    await runner.tick();
    await vi.waitFor(() =>
      expect(t.store.task(task.id)!.status).toBe('completed'),
    );
    // What the others go on with gets through as well.
    const seen = t.requests.length;
    t.platform.resumes.enqueue({
      threadId: 'chat',
      dotId: t.dot.id,
      kind: 'handoff',
      refId: 'y',
      prompt: 'Go on, host.',
      source: 'handoff',
    });
    await vi.waitFor(() => expect(t.requests).toHaveLength(seen + 1));

    // Nothing of it is lost: it waits for the owner again once the Dot is back.
    expect(t.workspace.approvals.get(card.id)!.status).toBe('pending');
    expect(t.workspace.inbox.get(question.id)!.answeredAt).toBeNull();
    expect(t.workspace.resumes.all().map(({ refId }) => refId)).toEqual(['x']);
    await t.restore();
    expect(waits()).toEqual([true, true]);
  });

  it('leaves its teams and takes its place again', async () => {
    const t = install();
    const led = team(t, 'Launch', t.scout.id, t.dot.id);
    const other = team(t, 'Press', t.dot.id, t.scout.id);
    await t.remove();
    expect(t.workspace.teams.get(led.id)!.archivedAt).toBeTruthy();
    expect(t.workspace.teams.get(other.id)!.members).toEqual([]);
    // Somebody else has the name by now.
    team(t, 'Launch', t.dot.id);
    await t.restore();
    expect(t.workspace.teams.get(led.id)).toMatchObject({
      archivedAt: null,
      name: expect.not.stringMatching(/^Launch$/),
      leadDotId: t.scout.id,
    });
    expect(t.workspace.teams.get(other.id)!.members).toEqual([
      { dotId: t.scout.id, role: 'Reads', position: 0 },
    ]);
  });

  it('comes back with everything it had', async () => {
    const t = install();
    t.inChat('theirs');
    t.workspace.setManages(t.scout.id, ['routines']);
    const lists = async () => ({
      workspace: (await t.request('/workspace')).body,
      state: (await t.request('/state')).body,
    });
    const before = await lists();
    await t.remove();
    expect((await t.restore()).status).toBe(200);
    expect(await lists()).toEqual(before);
    expect(await t.ids('/deleted-dots', 'dots')).toEqual([]);
    expect((await t.restore()).status).toBe(404);
  });

  it('keeps a skill that its owner edits meanwhile', async () => {
    const t = install();
    const skill = {
      name: 'Tone',
      description: 'When you write',
      text: 'Be brief.',
      fromOthers: false,
    };
    const { id } = t.workspace.skills.save({
      ...skill,
      dotIds: [t.dot.id, t.scout.id],
    });
    await t.remove();
    t.workspace.skills.save({ ...skill, dotIds: [t.dot.id] }, id);
    await t.restore();
    expect(t.workspace.skills.forDot(t.scout.id)).toHaveLength(1);
  });

  const inTelegram = (t: ReturnType<typeof install>) => {
    const answers = (dotId: string, patch = {}) =>
      t.platform.channels.configure('telegram', {
        dotId,
        enabled: true,
        ownerUserIds: ['7'],
        botToken: '1:abc',
        ...patch,
      } as never);
    void answers(t.scout.id);
    const telegram = () =>
      t.platform.channels
        .settings()
        .find(({ provider }) => provider === 'telegram')!;
    return { answers, telegram };
  };

  it('no longer answers in Slack or Telegram, whose tokens stay', async () => {
    const t = install();
    const { telegram } = inTelegram(t);
    expect(telegram()).toMatchObject({ enabled: true, dotId: t.scout.id });
    expect(
      (await t.request(`/dots/${t.scout.id}/belongings`)).body,
    ).toMatchObject({ channels: ['Telegram'] });
    await t.remove();
    const { hadToken, ...after } = {
      hadToken: JSON.stringify(telegram()).includes('true'),
      ...telegram(),
    };
    expect(after).toMatchObject({ enabled: false, dotId: '' });
    expect(hadToken).toBe(true);
  });

  it('answers in Slack or Telegram again once it is back', async () => {
    const t = install();
    const { telegram } = inTelegram(t);
    await t.remove();
    expect((await t.restore()).body).toEqual({ stillOff: [] });
    expect(telegram()).toMatchObject({
      enabled: true,
      dotId: t.scout.id,
      ownerUserIds: ['7'],
    });
  });

  it('is back without Telegram when another Dot answers there, or the token is gone', async () => {
    const t = install();
    const { answers, telegram } = inTelegram(t);
    await t.remove();
    await answers(t.dot.id);
    const taken = await t.restore();
    expect(taken).toMatchObject({
      status: 200,
      body: { stillOff: ['Telegram'] },
    });
    expect(telegram().dotId).toBe(t.dot.id);
    await answers(t.scout.id);
    await t.remove();
    await answers('', { enabled: false, botToken: null });
    expect((await t.restore()).body).toEqual({ stillOff: ['Telegram'] });
    expect(telegram().enabled).toBe(false);
    expect(t.workspace.dot(t.scout.id)).toBeDefined();
  });

  it('does not turn on a channel that was off', async () => {
    const t = install();
    const { answers, telegram } = inTelegram(t);
    await answers(t.scout.id, { enabled: false });
    await t.remove();
    expect((await t.restore()).body).toEqual({ stillOff: [] });
    expect(telegram().enabled).toBe(false);
  });

  it('comes back also when an earlier version deleted it', async () => {
    const t = install();
    inTelegram(t);
    await t.remove();
    // That one noted only the teams.
    t.workspace.hideDot(t.scout.id, { places: [] }, Date.now());
    expect((await t.restore()).body).toEqual({ stillOff: [] });
  });

  it('has its computer stopped, and only a real problem is logged', async () => {
    const t = install();
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    t.workspace.computers.patch(t.scout.id, { enabled: true });
    const called: string[] = [];
    Object.assign(t.platform.computers, {
      transport: async (url: string) => {
        called.push(url);
        if (called.length > 1) throw new Error('no answer');
        return Response.json({});
      },
    });
    // Without a computer service there is nothing to stop.
    await t.remove();
    expect(
      (await t.request('/deleted-dots')).body as { dots: unknown[] },
    ).toMatchObject({ dots: [{ computer: true }] });
    await t.restore();
    Object.assign(t.platform.config, {
      computerSupervisorUrl: 'http://127.0.0.1:4312',
      computerSupervisorToken: 'supervisor-secret',
      computerToken: 'master-secret',
    });
    const stops = () =>
      t.workspace.computers.audit(t.scout.id).map(({ outcome }) => outcome);
    await t.remove();
    await vi.waitFor(() => expect(stops()).toEqual(['succeeded']));
    expect(called).toEqual([
      `http://127.0.0.1:4312/computers/${t.scout.id}/stop`,
    ]);
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(logged).not.toHaveBeenCalled();
    await t.restore();
    await t.remove();
    await vi.waitFor(() => expect(logged).toHaveBeenCalledOnce());
    expect(logged.mock.calls[0]![0]).toContain('still running');
  });

  it('still needs its model provider', async () => {
    const t = install();
    const add = (name: string) =>
      t.workspace.modelProviders.create({
        presetId: 'ollama',
        name,
        baseUrl: 'http://127.0.0.1:11434/v1',
        key: { kind: 'none' },
      }).id;
    const [own, second] = [add('At home'), add('Upstairs')] as const;
    t.workspace.updateDot(t.scout.id, { ...t.scout, modelProviderId: own });
    t.workspace.setFallbackModel(t.scout.id, {
      providerId: second,
      model: 'small',
    });
    await t.remove();
    const drop = (id: string) =>
      t.app.request(`/api/model-providers/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
    for (const id of [own, second]) {
      const refused = await drop(id);
      expect(refused.status).toBe(409);
      expect(await refused.json()).toMatchObject({
        error: expect.stringContaining('needed by Scout in Settings under'),
        dots: [],
      });
    }
    await t.request(`/deleted-dots/${t.scout.id}`, 'DELETE');
    expect((await drop(own)).status).toBe(204);
  });
});

describe('what cannot be deleted', () => {
  it('is a Dot in a call', async () => {
    const t = install();
    t.workspace.createCall('theirs');
    expect(await t.remove()).toMatchObject({
      status: 409,
      body: { error: expect.stringContaining('End the call') },
    });
  });

  it('is the last Dot', async () => {
    const t = install();
    const [last, ...others] = t.workspace.dots();
    for (const { id } of others)
      expect((await t.request(`/dots/${id}`, 'DELETE')).status).toBe(200);
    expect(await t.request(`/dots/${last!.id}`, 'DELETE')).toMatchObject({
      status: 409,
      body: { error: expect.stringContaining('only Dot') },
    });
  });
});

describe('after 30 days', () => {
  it('goes for good, and not a day earlier', async () => {
    const t = install();
    const task = t.inChat('theirs');
    await t.remove();
    const { deletedAt } = t.workspace.deletedDots()[0]!;
    const clock = vi.spyOn(Date, 'now');
    clock.mockReturnValue(deletedAt + DELETED_KEPT_DAYS * DAY - 1);
    t.platform.deleting.eraseOld();
    expect(t.workspace.deletedDots()).toHaveLength(1);
    clock.mockReturnValue(deletedAt + DELETED_KEPT_DAYS * DAY);
    t.platform.deleting.eraseOld();
    clock.mockRestore();
    expect(t.workspace.deletedDots()).toEqual([]);
    expect(t.workspace.threadsOf(t.scout.id)).toEqual([]);
    expect(t.store.task(task.id)).toBeUndefined();
    expect((await t.restore()).status).toBe(404);
  });

  it('is finished later when a chat is still being written', async () => {
    const t = install();
    t.inChat('theirs');
    await t.remove();
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    const busy = vi
      .spyOn(t.platform.runner, 'deleteThread')
      .mockImplementationOnce(() => {
        throw new Error('A reply is still coming in.');
      });
    const gone = await t.request(`/deleted-dots/${t.scout.id}`, 'DELETE');
    expect(gone.status).toBe(200);
    expect(quiet).toHaveBeenCalled();
    // Half of it may be gone, so it does not come back.
    expect(await t.ids('/deleted-dots', 'dots')).toEqual([]);
    expect(await t.ids('/state', 'tasks')).toEqual([]);
    expect((await t.restore()).status).toBe(404);
    expect(t.workspace.isDeleted(t.scout.id)).toBe(true);
    busy.mockRestore();
    t.platform.deleting.eraseOld();
    expect(t.workspace.isDeleted(t.scout.id)).toBe(false);
    expect(t.workspace.threadsOf(t.scout.id)).toEqual([]);
  });

  it('can be sooner, when the owner says so, and only for a deleted Dot', async () => {
    const t = install();
    const now = () => t.request(`/deleted-dots/${t.scout.id}`, 'DELETE');
    expect((await now()).status).toBe(404);
    expect(t.workspace.dot(t.scout.id)).toBeDefined();
    await t.remove();
    expect((await now()).status).toBe(200);
    expect(t.workspace.deletedDots()).toEqual([]);
  });
});

describe('every table', () => {
  // Names that a column with the id of a Dot can have.
  const NAMES_A_DOT = /dot|agentid|author$|delegate|createdby|roleby/i;
  const columns = (db: DatabaseSync) =>
    db
      .prepare(
        `SELECT m.name AS "table", c.name AS "column" FROM sqlite_master m, pragma_table_info(m.name) c
         WHERE m.type='table' AND m.name NOT GLOB 'sqlite_*' AND m.name NOT GLOB '*_fts*'`,
      )
      .all()
      .map(({ table, column }) => `${String(table)}.${String(column)}`);

  it('with a Dot in it says what becomes of it', () => {
    const file = folder();
    install({ file });
    const db = new DatabaseSync(file);
    const all = columns(db);
    db.close();
    expect(
      all.filter((name) => NAMES_A_DOT.test(name.split('.')[1]!)).sort(),
    ).toEqual(Object.keys(DOT_COLUMNS).sort());
  });

  it('is rid of it afterwards', () => {
    const file = folder();
    const t = install({ file });
    const db = new DatabaseSync(file);
    cleanups.push(() => db.close());
    db.exec('PRAGMA foreign_keys=OFF');
    const all = columns(db);
    // One row for each column that names a Dot, with that column set to this one.
    let next = 0;
    for (const name of Object.keys(DOT_COLUMNS)) {
      const [table, column] = name.split('.') as [string, string];
      if (table === 'dots') continue;
      const fields = db
        .prepare('SELECT name, type FROM pragma_table_info(?)')
        .all(table)
        .map((field) => ({
          name: String(field.name),
          type: String(field.type),
        }));
      db.prepare(
        `INSERT INTO ${table}(${fields.map((field) => `"${field.name}"`).join()}) VALUES (${fields.map(() => '?').join()})`,
      ).run(
        ...fields.map((field) =>
          field.name === column
            ? t.scout.id
            : /INT|REAL/.test(field.type)
              ? ++next
              : `x${++next}`,
        ),
      );
    }
    eraseDotRows(db, t.scout.id);
    const left = all.filter((name) => {
      const [table, column] = name.split('.') as [string, string];
      return db
        .prepare(`SELECT 1 FROM ${table} WHERE "${column}"=?`)
        .get(t.scout.id);
    });
    expect(left.sort()).toEqual(
      Object.keys(DOT_COLUMNS)
        .filter((name) => typeof DOT_COLUMNS[name] === 'object')
        // A name, not an id.
        .sort(),
    );
  });
});
