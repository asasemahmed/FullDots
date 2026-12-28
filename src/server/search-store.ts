import type { DatabaseSync } from 'node:sqlite';
import { NOT_DELETED } from './dots/not-deleted.js';

/** Escapes `\`, `%` and `_` so a LIKE pattern matches the typed text literally. */
export const escapeLike = (text: string) => text.replace(/[\\%_]/g, '\\$&');
const contains = (query: string) => `%${escapeLike(query)}%`;
// SQLite LIKE ignores case for ASCII letters only; other scripts match with their exact case.
const LIKE = `LIKE ? ESCAPE '\\'`;

export interface ChatRow {
  id: string;
  dotId: string;
  title: string;
}
export interface PageRow {
  id: string;
  spaceId: string;
  title: string;
  content: string;
  updatedAt: number;
  titleHit: boolean;
}
export interface DotRow {
  id: string;
  name: string;
  instructions: string;
  createdAt: number;
  nameHit: boolean;
}
export interface PromptRow {
  id: string;
  title: string;
  body: string;
  dotId: string | null;
  updatedAt: number;
  titleHit: boolean;
}

export interface TeamRow {
  id: string;
  name: string;
  emoji: string;
  description: string;
  updatedAt: number;
  nameHit: boolean;
}

/**
 * LIKE queries over the workspace tables. Chat messages are searched separately (see search.ts).
 * Title and name matches come first in every query, so the limit never cuts one off for a newer
 * item that only mentions the text.
 */
export class SearchStore {
  constructor(
    private db: DatabaseSync,
    private ownerId: string,
  ) {}

  /** Conversations whose title contains the text. Recency comes from the chat store, not here. */
  chats(query: string): ChatRow[] {
    return this.db
      .prepare(
        `SELECT id, dotId, title FROM thread_bindings WHERE ownerId=? AND dotId ${NOT_DELETED} AND title ${LIKE} LIMIT 500`,
      )
      .all(this.ownerId, contains(query))
      .map((row) => ({
        id: String(row.id),
        dotId: String(row.dotId),
        title: String(row.title),
      }));
  }

  pages(query: string, limit: number): PageRow[] {
    const pattern = contains(query);
    return this.db
      .prepare(
        `SELECT id, spaceId, title, content, updatedAt, (title ${LIKE}) AS titleHit FROM pages
         WHERE title ${LIKE} OR content ${LIKE} ORDER BY titleHit DESC, updatedAt DESC, id LIMIT ?`,
      )
      .all(pattern, pattern, pattern, limit)
      .map((row) => ({
        id: String(row.id),
        spaceId: String(row.spaceId),
        title: String(row.title),
        content: String(row.content),
        updatedAt: Number(row.updatedAt),
        titleHit: !!row.titleHit,
      }));
  }

  dots(query: string, limit: number): DotRow[] {
    const pattern = contains(query);
    return this.db
      .prepare(
        `SELECT id, name, instructions, createdAt, (name ${LIKE}) AS nameHit FROM dots
         WHERE deletedAt IS NULL AND (name ${LIKE} OR instructions ${LIKE}) ORDER BY nameHit DESC, createdAt DESC, id LIMIT ?`,
      )
      .all(pattern, pattern, pattern, limit)
      .map((row) => ({
        id: String(row.id),
        name: String(row.name),
        instructions: String(row.instructions),
        createdAt: Number(row.createdAt),
        nameHit: !!row.nameHit,
      }));
  }

  /** Active named teams only, by name or description. */
  teams(query: string, limit: number): TeamRow[] {
    const pattern = contains(query);
    return this.db
      .prepare(
        `SELECT id, name, emoji, description, updatedAt, (name ${LIKE}) AS nameHit FROM teams
         WHERE archivedAt IS NULL AND (name ${LIKE} OR description ${LIKE})
         ORDER BY nameHit DESC, updatedAt DESC, id LIMIT ?`,
      )
      .all(pattern, pattern, pattern, limit)
      .map((row) => ({
        id: String(row.id),
        name: String(row.name),
        emoji: String(row.emoji),
        description: String(row.description),
        updatedAt: Number(row.updatedAt),
        nameHit: !!row.nameHit,
      }));
  }

  /** Active prompts only; archived ones never show up. */
  prompts(query: string, limit: number): PromptRow[] {
    const pattern = contains(query);
    return this.db
      .prepare(
        `SELECT id, title, body, dotId, updatedAt, (title ${LIKE}) AS titleHit FROM prompts
         WHERE archivedAt IS NULL AND (title ${LIKE} OR body ${LIKE})
         ORDER BY titleHit DESC, updatedAt DESC, id LIMIT ?`,
      )
      .all(pattern, pattern, pattern, limit)
      .map((row) => ({
        id: String(row.id),
        title: String(row.title),
        body: String(row.body),
        dotId: row.dotId === null ? null : String(row.dotId),
        updatedAt: Number(row.updatedAt),
        titleHit: !!row.titleHit,
      }));
  }
}
