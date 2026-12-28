// A database of the version before gets the columns for what Dots change, and keeps what is in it.
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';

const folder = mkdtempSync(path.join(tmpdir(), 'fulldots-upgrade-'));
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
    manages: [],
    createdBy: null,
    wroteAfter: null,
  });
  expect(workspace.deletedDots()).toEqual([]);
  expect(workspace.approvals.list()).toEqual([]);
  expect(workspace.managedChanges.list()).toEqual([]);
  store.close();
  workspace.close();
});
