import { createHash, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import {
  pageReviewSchema,
  type PageReviewDraft,
} from '../shared/page-review.js';
import {
  OWNER_AUTHOR,
  PAGE_VERSIONS_MAX,
  type PageAuthor,
  type PageVersion,
  type PageVersionText,
} from '../shared/page-versions.js';
import type { Shelf, Snapshot } from './take-back/shelf.js';
export const pageInput = z
  .object({
    title: z.string().trim().min(1).max(160),
    content: z.string().max(100000).default(''),
    parentId: z.string().min(1).nullable().default(null),
  })
  .strict();
export const pagePatch = z
  .object({
    title: z.string().trim().min(1).max(160).optional(),
    content: z.string().max(100000).optional(),
    parentId: z.string().min(1).nullable().optional(),
    expectedRevision: z.number().int().positive(),
  })
  .strict();
export interface Page {
  id: string;
  spaceId: string;
  parentId: string | null;
  title: string;
  content: string;
  revision: number;
  createdAt: number;
  updatedAt: number;
  sourceThreadId: string | null;
  /** Who wrote the text the page has now. */
  author: PageAuthor;
  /** When `author` started the run of edits that led to it. */
  editingSince: number;
}
/**
 * The editor saves while the owner types. Saves within this time belong to one version, so the
 * history holds steps worth going back to instead of single words.
 */
export const EDIT_RUN_MS = 10 * 60_000;
export type ReviewedPage = Page & {
  reviewDraft: PageReviewDraft | null;
};
export class PageError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 400,
  ) {
    super(message);
  }
}
export class Pages implements Shelf {
  constructor(
    private db: DatabaseSync,
    private spaceExists: (id: string) => boolean,
    private now: () => number = Date.now,
  ) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS page_reviews(threadId TEXT NOT NULL, toolCallId TEXT NOT NULL, pageId TEXT NOT NULL, spaceId TEXT NOT NULL, draft TEXT, PRIMARY KEY(threadId,toolCallId))',
    );
    if (
      !db
        .prepare('PRAGMA table_info(page_reviews)')
        .all()
        .some((row) => row.name === 'draft')
    )
      db.exec('ALTER TABLE page_reviews ADD COLUMN draft TEXT');
    db.exec(`CREATE TABLE IF NOT EXISTS pages(id TEXT PRIMARY KEY, spaceId TEXT NOT NULL, parentId TEXT, title TEXT NOT NULL, content TEXT NOT NULL, revision INTEGER NOT NULL, createdAt INTEGER NOT NULL, updatedAt INTEGER NOT NULL, sourceThreadId TEXT);
 CREATE TABLE IF NOT EXISTS page_threads(pageId TEXT NOT NULL,dotId TEXT NOT NULL,threadId TEXT NOT NULL UNIQUE,ready INTEGER NOT NULL DEFAULT 0, leaseUntil INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(pageId,dotId));`);
    if (
      !db
        .prepare('PRAGMA table_info(page_threads)')
        .all()
        .some((row) => row.name === 'leaseUntil')
    )
      db.exec(
        'ALTER TABLE page_threads ADD COLUMN leaseUntil INTEGER NOT NULL DEFAULT 0',
      );
    const columns = db
      .prepare('PRAGMA table_info(pages)')
      .all()
      .map((row) => row.name);
    if (!columns.includes('author'))
      db.exec('ALTER TABLE pages ADD COLUMN author TEXT');
    if (!columns.includes('editingSince'))
      db.exec(
        'ALTER TABLE pages ADD COLUMN editingSince INTEGER NOT NULL DEFAULT 0',
      );
    db.exec(`CREATE TABLE IF NOT EXISTS page_versions(id TEXT PRIMARY KEY, pageId TEXT NOT NULL, revision INTEGER NOT NULL, title TEXT NOT NULL, content TEXT NOT NULL, author TEXT, savedAt INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS page_versions_page ON page_versions(pageId, revision);`);
  }
  requireSpace(spaceId: string) {
    if (!this.spaceExists(spaceId))
      throw new PageError('Space not found.', 404);
  }
  exists(spaceId: string, id: string): boolean {
    this.requireSpace(spaceId);
    return !!this.db
      .prepare('SELECT 1 FROM pages WHERE id=? AND spaceId=?')
      .get(id, spaceId);
  }
  list(spaceId: string): Page[] {
    this.requireSpace(spaceId);
    return this.db
      .prepare('SELECT * FROM pages WHERE spaceId=? ORDER BY createdAt,id')
      .all(spaceId) as unknown as Page[];
  }
  get(spaceId: string, id: string): Page {
    this.requireSpace(spaceId);
    const row = this.db
      .prepare('SELECT * FROM pages WHERE id=? AND spaceId=?')
      .get(id, spaceId);
    if (!row) throw new PageError('Page not found in this Space.', 404);
    return row as unknown as Page;
  }
  private parent(spaceId: string, parentId: string | null, id?: string) {
    const seen = new Set([id]);
    let cursor = parentId;
    while (cursor) {
      if (seen.has(cursor))
        throw new PageError(
          'A page cannot be moved into itself or a descendant.',
        );
      seen.add(cursor);
      cursor = this.get(spaceId, cursor).parentId;
    }
  }
  create(
    spaceId: string,
    input: z.input<typeof pageInput>,
    sourceThreadId: string | null = null,
    author: PageAuthor = OWNER_AUTHOR,
  ): Page {
    this.requireSpace(spaceId);
    const parsed = pageInput.safeParse(input);
    if (!parsed.success)
      throw new PageError(
        'Pages require a title up to 160 characters and content up to 100,000 characters.',
      );
    const data = parsed.data;
    this.parent(spaceId, data.parentId);
    const id = randomUUID(),
      now = this.now();
    this.db
      .prepare(
        'INSERT INTO pages(id,spaceId,parentId,title,content,revision,createdAt,updatedAt,sourceThreadId,author,editingSince) VALUES (?,?,?,?,?,1,?,?,?,?,?)',
      )
      .run(
        id,
        spaceId,
        data.parentId,
        data.title,
        data.content,
        now,
        now,
        sourceThreadId,
        author,
        now,
      );
    return this.get(spaceId, id);
  }
  reviewReceipt(
    threadId: string,
    toolCallId: string,
  ): { pageId: string; spaceId: string; draft: PageReviewDraft | null } | null {
    const row = this.db
      .prepare(
        'SELECT pageId,spaceId,draft FROM page_reviews WHERE threadId=? AND toolCallId=?',
      )
      .get(threadId, toolCallId);
    return row
      ? {
          pageId: String(row.pageId),
          spaceId: String(row.spaceId),
          draft: row.draft
            ? pageReviewSchema.parse(JSON.parse(String(row.draft)))
            : null,
        }
      : null;
  }
  createReviewed(
    spaceId: string,
    input: Pick<PageReviewDraft, 'title' | 'content'>,
    threadId: string,
    toolCallId: string,
    /** The Dot whose draft the owner approved. */
    author: PageAuthor = OWNER_AUTHOR,
  ): ReviewedPage {
    const draft = pageReviewSchema.parse({ ...input, spaceId });
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.reviewReceipt(threadId, toolCallId);
      if (previous) {
        if (previous.spaceId !== spaceId)
          throw new PageError(
            'This review was already saved to another Space.',
            409,
          );
        if (
          previous.draft &&
          (previous.draft.title !== draft.title ||
            previous.draft.content !== draft.content)
        )
          throw new PageError(
            'This review was already saved with a different draft. Start a new review for the changed draft.',
            409,
          );
        const page = this.get(spaceId, previous.pageId);
        this.db.exec('COMMIT');
        return { ...page, reviewDraft: previous.draft };
      }
      const page = this.create(
        spaceId,
        { title: draft.title, content: draft.content },
        threadId,
        author,
      );
      this.db
        .prepare(
          'INSERT INTO page_reviews (threadId,toolCallId,pageId,spaceId,draft) VALUES (?,?,?,?,?)',
        )
        .run(threadId, toolCallId, page.id, spaceId, JSON.stringify(draft));
      this.db.exec('COMMIT');
      return { ...page, reviewDraft: draft };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  /**
   * Saves a change. The text it replaces is kept as a version, unless the owner is still in the
   * same run of edits (see EDIT_RUN_MS) and no large part of the text goes away.
   */
  update(
    spaceId: string,
    id: string,
    input: z.input<typeof pagePatch>,
    author: PageAuthor = OWNER_AUTHOR,
  ): Page {
    const parsed = pagePatch.safeParse(input);
    if (!parsed.success)
      throw new PageError(
        'A valid page patch and expectedRevision are required.',
      );
    const data = parsed.data;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const page = this.get(spaceId, id);
      if (page.revision !== data.expectedRevision)
        throw new PageError(
          'This page changed. Reload the latest revision before saving your draft.',
          409,
        );
      const parent =
        data.parentId === undefined ? page.parentId : data.parentId;
      this.parent(spaceId, parent, id);
      this.write(
        page,
        data.title ?? page.title,
        data.content ?? page.content,
        parent,
        author,
      );
      this.db.exec('COMMIT');
      return this.get(spaceId, id);
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  /** Writes a page inside the caller's transaction, keeping the text it replaces when needed. */
  private write(
    page: Page,
    title: string,
    content: string,
    parentId: string | null,
    author: PageAuthor,
    keep = false,
  ) {
    const now = this.now();
    const changed = title !== page.title || content !== page.content;
    const sameRun =
      author === OWNER_AUTHOR &&
      page.author === OWNER_AUTHOR &&
      now - page.editingSince < EDIT_RUN_MS;
    const removesMost =
      page.content.length > 200 && content.length * 2 < page.content.length;
    const newVersion = changed && (keep || !sameRun || removesMost);
    // An empty page has nothing to go back to.
    if (newVersion && page.content) {
      this.db
        .prepare(
          'INSERT INTO page_versions(id,pageId,revision,title,content,author,savedAt) VALUES (?,?,?,?,?,?,?)',
        )
        .run(
          randomUUID(),
          page.id,
          page.revision,
          page.title,
          page.content,
          page.author,
          page.updatedAt,
        );
      this.db
        .prepare(
          'DELETE FROM page_versions WHERE pageId=? AND id NOT IN (SELECT id FROM page_versions WHERE pageId=? ORDER BY revision DESC LIMIT ?)',
        )
        .run(page.id, page.id, PAGE_VERSIONS_MAX);
    }
    this.db
      .prepare(
        'UPDATE pages SET title=?,content=?,parentId=?,revision=revision+1,updatedAt=?,author=?,editingSince=? WHERE id=? AND revision=?',
      )
      .run(
        title,
        content,
        parentId,
        now,
        changed ? author : page.author,
        newVersion ? now : page.editingSince,
        page.id,
        page.revision,
      );
  }
  /** Earlier texts of a page, newest first. */
  versions(spaceId: string, id: string): PageVersion[] {
    this.get(spaceId, id);
    return this.db
      .prepare(
        'SELECT id,pageId,revision,title,substr(content,1,400) AS preview,author,savedAt FROM page_versions WHERE pageId=? ORDER BY revision DESC',
      )
      .all(id)
      .map((row) => ({
        ...(row as unknown as PageVersion),
        preview: String(row.preview).replace(/\s+/g, ' ').trim(),
      }));
  }
  version(spaceId: string, id: string, versionId: string): PageVersionText {
    this.get(spaceId, id);
    const row = this.db
      .prepare('SELECT * FROM page_versions WHERE id=? AND pageId=?')
      .get(versionId, id) as unknown as
      (Omit<PageVersionText, 'preview'> & { content: string }) | undefined;
    if (!row)
      throw new PageError('This version is no longer in the history.', 404);
    return {
      ...row,
      preview: row.content.slice(0, 400).replace(/\s+/g, ' ').trim(),
    };
  }
  /**
   * Makes an earlier text the page again. The text it replaces becomes a version too, so a restore
   * can be undone the same way. The page keeps its place in the tree.
   */
  restore(
    spaceId: string,
    id: string,
    versionId: string,
    expectedRevision: number,
  ): Page {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const page = this.get(spaceId, id);
      if (page.revision !== expectedRevision)
        throw new PageError(
          'This page changed. Reload the latest revision before restoring.',
          409,
        );
      const { title, content, author } = this.version(spaceId, id, versionId);
      this.write(page, title, content, page.parentId, author, true);
      this.db.exec('COMMIT');
      return this.get(spaceId, id);
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  thread(pageId: string, dotId: string) {
    const row = this.db
      .prepare(
        'SELECT threadId,ready FROM page_threads WHERE pageId=? AND dotId=?',
      )
      .get(pageId, dotId);
    return row
      ? { threadId: String(row.threadId), ready: !!row.ready }
      : undefined;
  }
  reserveThread(pageId: string, dotId: string, threadId: string) {
    this.db
      .prepare(
        'INSERT OR IGNORE INTO page_threads(pageId,dotId,threadId,ready,leaseUntil) VALUES(?,?,?,0,0)',
      )
      .run(pageId, dotId, threadId);
    return (
      this.db
        .prepare(
          'UPDATE page_threads SET leaseUntil=? WHERE pageId=? AND dotId=? AND ready=0 AND leaseUntil<=?',
        )
        .run(Date.now() + 60000, pageId, dotId, Date.now()).changes > 0
    );
  }
  finishThread(pageId: string, dotId: string) {
    this.db
      .prepare('UPDATE page_threads SET ready=1 WHERE pageId=? AND dotId=?')
      .run(pageId, dotId);
  }
  releaseThread(pageId: string, dotId: string) {
    this.db
      .prepare(
        'UPDATE page_threads SET leaseUntil=0 WHERE pageId=? AND dotId=? AND ready=0',
      )
      .run(pageId, dotId);
  }
  forThread(threadId: string, spaceId?: string): Page | undefined {
    const row = this.db
      .prepare(
        'SELECT pageId, pages.spaceId FROM page_threads JOIN pages ON pages.id=page_threads.pageId WHERE threadId=? AND ready=1',
      )
      .get(threadId);
    return row
      ? this.get(spaceId ?? String(row.spaceId), String(row.pageId))
      : undefined;
  }
  snapshot(spaceId: string, id: string): Snapshot | undefined {
    if (!this.exists(spaceId, id)) return undefined;
    const { title, content, parentId, ...page } = this.get(spaceId, id);
    return {
      name: title,
      parentId,
      rest: {
        author: page.author,
        revision: page.revision,
        createdAt: page.createdAt,
        sourceThreadId: page.sourceThreadId,
      },
      data: Buffer.from(content, 'utf8'),
    };
  }
  stamp(spaceId: string, id: string): string {
    if (!this.exists(spaceId, id)) return '';
    const { title, content, parentId } = this.get(spaceId, id);
    return createHash('sha256')
      .update(JSON.stringify([title, parentId, content]))
      .digest('hex');
  }
  putBack(spaceId: string, id: string, to: Snapshot | null) {
    if (!to) {
      this.remove(spaceId, id);
      return;
    }
    const page = this.exists(spaceId, id) ? this.get(spaceId, id) : undefined;
    const content = Buffer.from(to.data).toString('utf8');
    const author = to.rest.author as PageAuthor;
    let { parentId } = to;
    try {
      this.parent(spaceId, parentId, id);
    } catch {
      // Its old place is gone, or is now somewhere under this page.
      parentId = page?.parentId ?? null;
    }
    if (page) {
      this.write(page, to.name, content, parentId, author, true);
      return;
    }
    const now = this.now();
    this.db
      .prepare(
        'INSERT INTO pages(id,spaceId,parentId,title,content,revision,createdAt,updatedAt,sourceThreadId,author,editingSince) VALUES (?,?,?,?,?,?,?,?,?,?,?)',
      )
      .run(
        id,
        spaceId,
        parentId,
        to.name,
        content,
        // An editor that still shows the old page must not save over this one.
        Number(to.rest.revision) + 1,
        to.rest.createdAt,
        now,
        to.rest.sourceThreadId,
        author,
        now,
      );
  }
  delete(spaceId: string, id: string): boolean {
    this.requireSpace(spaceId);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const removed = this.remove(spaceId, id);
      this.db.exec('COMMIT');
      return removed;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  /** Deletes a page inside the caller's transaction. What was under it moves up. */
  private remove(spaceId: string, id: string): boolean {
    const page = this.db
      .prepare('SELECT parentId FROM pages WHERE id=? AND spaceId=?')
      .get(id, spaceId) as { parentId: string | null } | undefined;
    if (!page) return false;
    const now = Date.now();
    this.db
      .prepare(
        'UPDATE pages SET parentId=?, revision=revision+1, updatedAt=? WHERE spaceId=? AND parentId=?',
      )
      .run(page.parentId, now, spaceId, id);
    // Files under the page move up with its subpages (space_files is created by SpaceFiles).
    this.db
      .prepare(
        'UPDATE space_files SET parentId=?, updatedAt=? WHERE spaceId=? AND parentId=?',
      )
      .run(page.parentId, now, spaceId, id);
    // page_reviews rows stay: a retried approval must not recreate this page.
    this.db.prepare('DELETE FROM page_threads WHERE pageId=?').run(id);
    this.db.prepare('DELETE FROM page_versions WHERE pageId=?').run(id);
    this.db
      .prepare('DELETE FROM pages WHERE id=? AND spaceId=?')
      .run(id, spaceId);
    return true;
  }
}
