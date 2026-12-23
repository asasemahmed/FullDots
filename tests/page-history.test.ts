import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { EDIT_RUN_MS, Pages } from '../src/server/pages.js';
import { pageAccess } from '../src/server/page-tools.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { PAGE_VERSIONS_MAX } from '../src/shared/page-versions.js';

describe('page versions', () => {
  let db: DatabaseSync;
  let clock: number;
  let pages: Pages;
  const later = (ms: number) => (clock += ms);
  const save = (id: string, content: string, author?: string) =>
    pages.update(
      's',
      id,
      { expectedRevision: pages.get('s', id).revision, content },
      author,
    );
  beforeEach(() => {
    db = new DatabaseSync(':memory:');
    clock = 1_000_000;
    pages = new Pages(
      db,
      () => true,
      () => clock,
    );
  });
  afterEach(() => db.close());

  it('keeps the owner text a Dot replaces, with who wrote each one', () => {
    const page = pages.create('s', { title: 'Update', content: 'Mine' });
    save(page.id, 'By the Dot', 'quill');
    save(page.id, 'By the Dot, again', 'quill');
    expect(pages.get('s', page.id).author).toBe('quill');
    expect(
      pages.versions('s', page.id).map((v) => [v.author, v.preview]),
    ).toEqual([
      ['quill', 'By the Dot'],
      ['owner', 'Mine'],
    ]);
  });

  it('counts the saves of one run of owner edits as one version', () => {
    const page = pages.create('s', { title: 'Update', content: 'Start' });
    for (const text of ['Start a', 'Start ab', 'Start abc']) {
      later(1000);
      save(page.id, text);
    }
    expect(pages.versions('s', page.id)).toEqual([]);
    later(EDIT_RUN_MS);
    save(page.id, 'Next run');
    later(1000);
    save(page.id, 'Next run, more');
    expect(pages.versions('s', page.id).map((v) => v.preview)).toEqual([
      'Start abc',
    ]);
  });

  it('keeps the text when most of it is removed inside a run', () => {
    const long = 'A sentence worth keeping. '.repeat(20);
    const page = pages.create('s', { title: 'Update', content: long });
    save(page.id, '');
    const [version] = pages.versions('s', page.id);
    expect(pages.version('s', page.id, version!.id).content).toBe(long);
  });

  it('does not add a version when only the place of the page changes', () => {
    const parent = pages.create('s', { title: 'Parent' });
    const page = pages.create('s', { title: 'Child', content: 'Text' });
    later(EDIT_RUN_MS * 2);
    pages.update(
      's',
      page.id,
      { expectedRevision: 1, parentId: parent.id },
      'quill',
    );
    expect(pages.versions('s', page.id)).toEqual([]);
    expect(pages.get('s', page.id).author).toBe('owner');
  });

  it('restores a version, keeps what it replaced and refuses a stale restore', () => {
    const page = pages.create('s', { title: 'First', content: 'One' });
    pages.update(
      's',
      page.id,
      { expectedRevision: 1, title: 'Second', content: 'Two' },
      'quill',
    );
    const [first] = pages.versions('s', page.id);
    expect(() => pages.restore('s', page.id, first!.id, 1)).toThrow(/changed/);
    const restored = pages.restore('s', page.id, first!.id, 2);
    expect(restored).toMatchObject({
      title: 'First',
      content: 'One',
      author: 'owner',
      revision: 3,
    });
    // The restore can be undone the same way.
    const undo = pages.versions('s', page.id)[0]!;
    expect(undo).toMatchObject({ title: 'Second', author: 'quill' });
    expect(pages.restore('s', page.id, undo.id, 3).content).toBe('Two');
  });

  it('keeps the newest versions up to the limit', () => {
    const page = pages.create('s', { title: 'Busy', content: 'v0' });
    for (let i = 1; i <= PAGE_VERSIONS_MAX + 5; i++)
      save(page.id, `v${i}`, 'quill');
    const kept = pages.versions('s', page.id);
    expect(kept).toHaveLength(PAGE_VERSIONS_MAX);
    expect(kept[0]!.preview).toBe(`v${PAGE_VERSIONS_MAX + 4}`);
    expect(kept.at(-1)!.preview).toBe('v5');
  });

  it('does not give a version through another page or Space', () => {
    const a = pages.create('s', { title: 'A', content: 'Secret' });
    const b = pages.create('s', { title: 'B', content: 'Other' });
    save(a.id, 'Changed', 'quill');
    const [version] = pages.versions('s', a.id);
    expect(() => pages.version('s', b.id, version!.id)).toThrow();
    expect(() => pages.versions('other', a.id)).toThrow();
    expect(() => pages.restore('s', b.id, version!.id, 1)).toThrow();
    expect(pages.get('s', b.id).content).toBe('Other');
  });

  it('adds history to a database made before it existed', () => {
    const old = new DatabaseSync(':memory:');
    old.exec(
      "CREATE TABLE pages(id TEXT PRIMARY KEY, spaceId TEXT NOT NULL, parentId TEXT, title TEXT NOT NULL, content TEXT NOT NULL, revision INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, sourceThreadId TEXT); INSERT INTO pages VALUES('p','s',NULL,'Old','Before',3,1,1,NULL)",
    );
    const upgraded = new Pages(old, () => true);
    expect(upgraded.get('s', 'p').author).toBeNull();
    upgraded.update('s', 'p', { expectedRevision: 3, content: 'After' });
    expect(upgraded.versions('s', 'p')).toMatchObject([
      { preview: 'Before', author: null, revision: 3 },
    ]);
    old.close();
  });
});

describe('page history over the API', () => {
  const store = new Store(':memory:');
  const ws = new WorkspaceStore(':memory:', 'owner');
  const config = { mode: 'live' as const, baseUrl: 'https://example.com' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform: new Platform(store, ws, {
      baseUrl: config.baseUrl,
      voiceName: 'marin',
    }),
  });
  it('records the Dot, lists, opens and restores, and forgets a deleted page', async () => {
    const dot = ws.dots()[0]!;
    ws.bindThread('chat', dot.id, 'Chat');
    const page = ws.pages.create(dot.spaceId, {
      title: 'Plan',
      content: 'Mine',
    });
    pageAccess(ws, dot.spaceId, 'chat', () => {}).edit(page.id, {
      expectedRevision: 1,
      content: 'Changed by the Dot',
    });
    const base = `/api/spaces/${dot.spaceId}/pages/${page.id}`;
    const list = (await (await app.request(`${base}/versions`)).json()) as {
      versions: { id: string }[];
    };
    expect(list.versions).toMatchObject([{ author: 'owner', preview: 'Mine' }]);
    expect(ws.pages.get(dot.spaceId, page.id).author).toBe(dot.id);
    const one = `${base}/versions/${list.versions[0]!.id}`;
    expect(await (await app.request(one)).json()).toMatchObject({
      content: 'Mine',
    });
    const restore = (body: unknown) =>
      app.request(`${one}/restore`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
    expect((await restore({})).status).toBe(400);
    expect((await restore({ expectedRevision: 1 })).status).toBe(409);
    const restored = await restore({ expectedRevision: 2 });
    expect(restored.status).toBe(200);
    expect(await restored.json()).toMatchObject({ content: 'Mine' });

    ws.pages.delete(dot.spaceId, page.id);
    expect((await app.request(`${base}/versions`)).status).toBe(404);
    expect((await app.request(one)).status).toBe(404);
    ws.close();
    store.close();
  });
});
