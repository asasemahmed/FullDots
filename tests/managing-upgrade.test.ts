// A database of the version before gets the columns for what Dots change, and keeps what is in it.
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { Dot } from '../src/shared/types.js';

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(path.join(tmpdir(), 'fulldots-upgrade-'));
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

it('opens a database from before', () => {
  const file = path.join(folder, 'db.sqlite');
  const open = () => ({
    store: new Store(file),
    workspace: new WorkspaceStore(file, 'owner'),
  });
  const first = open();
  const { id } = first.store.createTask('Read the news', 3600);
  const [dot] = first.workspace.dots();
  first.store.close();
  first.workspace.close();

  const old = new DatabaseSync(file);
  old.exec(`ALTER TABLE tasks DROP COLUMN createdBy;
    ALTER TABLE tasks DROP COLUMN wroteAfter;
    ALTER TABLE dots DROP COLUMN manages;
    ALTER TABLE dots DROP COLUMN fullAccess;
    ALTER TABLE dots DROP COLUMN createdBy;
    ALTER TABLE dots DROP COLUMN roleBy;
    ALTER TABLE dots DROP COLUMN wroteAfter;
    ALTER TABLE dots DROP COLUMN deletedAt;
    ALTER TABLE dots DROP COLUMN leftBehind;
    ALTER TABLE teams DROP COLUMN wroteAfter;
    ALTER TABLE approvals DROP COLUMN change;
    ALTER TABLE approvals DROP COLUMN args;
    DROP TABLE managed_changes;`);
  old.close();

  const { store, workspace } = open();
  expect(store.task(id)).toMatchObject({
    prompt: 'Read the news',
    createdBy: null,
    wroteAfter: null,
  });
  expect(workspace.dot(dot!.id)).toMatchObject({
    manages: ['routines', 'dots', 'connectors'],
    fullAccess: false,
    createdBy: null,
    wroteAfter: null,
  });
  expect(workspace.deletedDots()).toEqual([]);
  expect(workspace.approvals.list()).toEqual([]);
  expect(workspace.managedChanges.list()).toEqual([]);
  store.close();
  workspace.close();
});

it('knows which connectors a Dot came with while the version before was in use again', () => {
  const file = path.join(folder, 'back.sqlite');
  const first = new WorkspaceStore(file, 'owner');
  const [found, own] = ['found', 'own'].map((name) =>
    first.connectors.create({
      name,
      transport: 'http',
      url: `https://${name}.example/mcp`,
    }),
  );
  const change = {
    dotId: 'd',
    dotName: 'Dot',
    threadId: 't',
    turnId: 'u',
    area: 'connectors' as const,
    text: '',
    rows: [],
    stamp: '',
  };
  // That version notes the change, and does not know the list of what was found.
  first.managedChanges.add({ ...change, targetId: found!.id });
  first.managedChanges.add({ ...change, targetId: `use:d:${own!.id}` });
  first.close();
  const second = new WorkspaceStore(file, 'owner');
  expect(second.connectorAsks.wasFound(found!.id)).toBe(true);
  expect(second.connectorAsks.wasFound(own!.id)).toBe(false);
  second.close();
});

it('lets every Dot ask for changes of FullDots, once, and keeps what was chosen', () => {
  const file = path.join(folder, 'managing.sqlite');
  const first = new WorkspaceStore(file, 'owner');
  const { spaceId } = first.dots()[0]!;
  const make = (name: string, manages: Dot['manages']) =>
    first.createDot(
      spaceId,
      name,
      'Help.',
      true,
      true,
      [spaceId],
      null,
      'sensitive',
      null,
      {},
      manages,
    ).id;
  const none = make('None', []);
  const some = make('Some', ['routines']);
  first.close();
  const old = new DatabaseSync(file);
  old.exec('ALTER TABLE dots DROP COLUMN fullAccess');
  old.close();

  const second = new WorkspaceStore(file, 'owner');
  expect(second.dot(none)!.manages).toEqual(['routines', 'dots', 'connectors']);
  expect(second.dot(some)!.manages).toEqual(['routines']);
  second.setManages(none, []);
  second.close();

  const third = new WorkspaceStore(file, 'owner');
  expect(third.dot(none)!.manages).toEqual([]);
  third.close();
});
