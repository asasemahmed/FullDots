// Several messages between two Dots share one chat. Everything that finds a hand-off by its chat has to find
// the one that runs now, not the first one that was ever there.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Platform } from '../src/server/platform.js';
import type { PlatformConfig } from '../src/server/platform-config.js';
import { Store } from '../src/server/store.js';
import { TeamStore } from '../src/server/team-store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { Delegation } from '../src/shared/types.js';

const config: PlatformConfig = {
  apiKey: 'fixture',
  model: 'custom-model',
  baseUrl: 'https://unused.invalid/v1',
  voiceName: 'marin',
};

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
});

const row = (over: Partial<Delegation> = {}) => ({
  parentThreadId: 'lead-thread',
  parentDotId: 'lead',
  childThreadId: 'child',
  childDotId: 'writer',
  taskId: 'task-1',
  depth: 1,
  brief: 'Hello.',
  deliverable: '',
  origin: 'message' as const,
  ...over,
});

describe('the rows of a chat between two Dots', () => {
  const open = () => {
    const db = new DatabaseSync(':memory:');
    cleanups.push(() => db.close());
    return { db, team: new TeamStore(db) };
  };

  it('keep what a message needs, and tell the running one from the older ones', () => {
    const { team } = open();
    const first = team.create(row({ work: 'owner:a:1', allowedAs: 'hash' }), 1);
    expect(first).toMatchObject({
      origin: 'message',
      deliverable: '',
      work: 'owner:a:1',
      allowedAs: 'hash',
    });
    expect(team.runningIn('child')?.id).toBe(first.id);
    team.finish(first.id, 'done', 'Hi.');
    expect(team.runningIn('child')).toBeUndefined();
    const second = team.create(row({ taskId: 'task-2' }), 1);
    expect(second).toMatchObject({ work: null, allowedAs: null });
    expect(team.runningIn('child')?.id).toBe(second.id);
    // Both were made in the same millisecond.
    expect(team.byChildThread('child')?.id).toBe(first.id);
    expect(team.newestIn('child')?.id).toBe(second.id);
  });

  it('have at most one that runs in each chat', () => {
    const { team } = open();
    team.create(row());
    expect(() => team.create(row({ taskId: 'task-2' }))).toThrow(/UNIQUE/);
    // Another chat is another matter.
    team.create(row({ taskId: 'task-3', childThreadId: 'other' }));
  });

  it('give the newest one between two Dots in a chat, or only the one of the same work', () => {
    const { team } = open();
    const between = (work?: string) =>
      team.lastBetween('lead-thread', 'lead', 'writer', work)?.id;
    expect(between()).toBeUndefined();
    const handed = team.create(
      row({ origin: 'dot', deliverable: 'A text.', work: 'auto:a:1' }),
      1,
    );
    team.finish(handed.id, 'done', 'Here.');
    const step = team.create(
      row({ origin: 'team', childThreadId: 'step', taskId: 'task-2' }),
      2,
    );
    expect(between()).toBe(handed.id);
    const message = team.create(
      row({ childThreadId: 'new', taskId: 'task-3', work: 'auto:a:2' }),
      3,
    );
    expect(between()).toBe(message.id);
    expect(between('auto:a:1')).toBe(handed.id);
    expect(between('auto:a:3')).toBeUndefined();
    expect(team.lastBetween('elsewhere', 'lead', 'writer')).toBeUndefined();
    expect(step.id).not.toBe(message.id);
  });

  it('are counted by the work they belong to', () => {
    const { team } = open();
    team.create(row({ work: 'owner:a:1', childThreadId: 'a' }));
    team.create(row({ work: 'owner:a:1', childThreadId: 'b', origin: 'dot' }));
    team.create(row({ work: 'owner:a:2', childThreadId: 'c' }));
    expect(team.countOf('owner:a:1')).toBe(2);
    expect(team.countOf('nothing')).toBe(0);
  });

  it('open a database from before, also one with two that run in the same chat', () => {
    const dir = mkdtempSync(join(tmpdir(), 'dots-writing-'));
    cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
    const path = join(dir, 'old.db');
    const old = new DatabaseSync(path);
    old.exec(`CREATE TABLE delegations(id TEXT PRIMARY KEY, parentThreadId TEXT NOT NULL,
      parentDotId TEXT NOT NULL, childThreadId TEXT NOT NULL, childDotId TEXT NOT NULL, taskId TEXT NOT NULL,
      depth INTEGER NOT NULL, status TEXT NOT NULL, brief TEXT NOT NULL, deliverable TEXT NOT NULL,
      result TEXT, createdAt INTEGER NOT NULL, finishedAt INTEGER);
      INSERT INTO delegations VALUES
        ('a','p','lead','child','writer','t1',1,'running','One','x',NULL,1,NULL),
        ('b','p','lead','child','writer','t2',1,'running','Two','x',NULL,2,NULL),
        ('c','p','lead','other','writer','t3',1,'running','Three','x',NULL,3,NULL);`);
    old.close();
    for (let time = 0; time < 2; time++) {
      const db = new DatabaseSync(path);
      const team = new TeamStore(db);
      expect(team.running().map(({ id }) => id)).toEqual(['b', 'c']);
      expect(team.get('a')).toMatchObject({
        status: 'failed',
        origin: 'dot',
        work: null,
        allowedAs: null,
      });
      db.close();
    }
  });
});

describe('a second message in the same chat', () => {
  /** Lead has written to Writer twice in one chat: the first is answered, the second runs. */
  function setup() {
    const store = new Store(':memory:');
    const workspace = new WorkspaceStore(':memory:', 'owner');
    const space = workspace.spaces()[0]!.id;
    const lead = workspace.dots()[0]!;
    const writer = workspace.createDot(space, 'Writer', 'Writes.', true, true);
    workspace.team.setDelegates(lead.id, [writer.id]);
    workspace.bindThread('lead-thread', lead.id, 'Launch');
    const platform = new Platform(store, workspace, config);
    const enqueued = vi
      .spyOn(platform.resumes, 'enqueue')
      .mockImplementation(((marker: unknown) => marker) as never);
    cleanups.push(async () => {
      await platform.stop();
      store.close();
      workspace.close();
    });
    const { team } = platform;
    const first = team.handOff({
      from: lead,
      target: writer,
      threadId: 'lead-thread',
      brief: 'What is your name?',
      deliverable: '',
      batchKey: null,
      origin: 'message',
      prompt: 'Lead writes to you.',
    });
    team.completed(first.taskId, 'Writer.');
    const second = team.handOff({
      from: lead,
      target: writer,
      threadId: 'lead-thread',
      brief: 'And your job?',
      deliverable: '',
      batchKey: null,
      origin: 'message',
      prompt: 'Lead writes to you.',
      childThreadId: first.childThreadId,
    });
    const status = (of: Delegation) => workspace.team.get(of.id)!;
    const told = () => enqueued.mock.calls.map(([marker]) => marker.refId);
    return { store, workspace, platform, team, first, second, status, told };
  }

  it('goes into that chat, with a task of its own', () => {
    const t = setup();
    expect(t.second.childThreadId).toBe(t.first.childThreadId);
    expect(t.second.taskId).not.toBe(t.first.taskId);
    expect(t.workspace.threadTasks(t.first.childThreadId)).toHaveLength(2);
    expect(t.told()).toEqual([t.first.id]);
  });

  it('is the one that started, and the first keeps its time', () => {
    const t = setup();
    t.team.started(t.second.childThreadId, 'delegation');
    expect(t.status(t.first).startedAt).toBeNull();
    expect(t.status(t.second).startedAt).toEqual(expect.any(Number));
  });

  it('gets the result of a turn that went on after the owner had answered', () => {
    const t = setup();
    const claim = t.store.claim(Date.now(), 60_000, [t.first.taskId])!;
    expect(claim.id).toBe(t.second.taskId);
    t.store.finish(claim, { text: 'Waiting.', sources: [], sample: false });
    t.team.resumed(t.second.childThreadId, 'I write.', false);
    expect(t.status(t.second)).toMatchObject({
      status: 'done',
      result: 'I write.',
    });
    expect(t.status(t.first).result).toBe('Writer.');
    expect(t.told()).toEqual([t.first.id, t.second.id]);
  });

  it('ends when the owner deletes the chat', () => {
    const t = setup();
    t.team.chatDeleted(t.second.childThreadId);
    expect(t.status(t.second)).toMatchObject({ status: 'failed' });
    expect(t.status(t.first)).toMatchObject({
      status: 'done',
      result: 'Writer.',
    });
    expect(t.store.task(t.second.taskId)!.status).toBe('cancelled');
  });

  it('ends after a restart when its chat was gone', () => {
    const t = setup();
    vi.spyOn(t.workspace, 'taskThread').mockReturnValue(undefined);
    t.team.recover();
    expect(t.status(t.second).status).toBe('failed');
    expect(t.status(t.first).status).toBe('done');
  });

  it('leaves no task behind when one runs in that chat already', () => {
    const t = setup();
    const tasks = t.store.tasks().length;
    expect(() =>
      t.team.handOff({
        from: t.workspace.dot(t.first.parentDotId)!,
        target: t.workspace.dot(t.first.childDotId)!,
        threadId: 'lead-thread',
        brief: 'Hello?',
        deliverable: '',
        batchKey: null,
        origin: 'message',
        prompt: 'Lead writes to you.',
        childThreadId: t.first.childThreadId,
      }),
    ).toThrow(/still works/);
    expect(t.store.tasks()).toHaveLength(tasks);
  });
});
