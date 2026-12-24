// Looks through the owner's chats for requests that come back, when the owner asks for it. It compares words on
// this computer: no model is called and nothing is sent anywhere.
import type { DatabaseSync } from 'node:sqlite';
import type { HandoverReport, RepeatedRequest } from '../../shared/handover.js';
import { makeSnippet, visibleMessageText } from '../search.js';
import { findGroups, type Asked, type Group } from './groups.js';
import { isAbout, requestIn } from './words.js';

const CHATS_MAX = 2000;
const GROUPS_MAX = 5;
const MESSAGES_SHOWN = 20;
const MESSAGE_WIDTH = 240;
/** The app stays usable while thousands of imported chats are read. */
const CHATS_AT_ONCE = 50;

/** Groups the owner does not want to see again, by their words. */
export class DismissedStore {
  constructor(private db: DatabaseSync) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS dismissed_requests(words TEXT PRIMARY KEY, dismissedAt INTEGER NOT NULL)',
    );
  }

  add(words: ReadonlySet<string>) {
    this.db
      .prepare('INSERT OR REPLACE INTO dismissed_requests VALUES (?, ?)')
      .run(JSON.stringify([...words].sort()), Date.now());
  }

  all(): Set<string>[] {
    return this.db
      .prepare('SELECT words FROM dismissed_requests')
      .all()
      .map((row) => new Set(JSON.parse(String(row.words)) as string[]));
  }
}

export interface HandoverDeps {
  dismissed: DismissedStore;
  /** The owner's chats, without copies of another one. */
  conversations: () => { id: string; title: string }[];
  /** Chats that have messages, the newest first. */
  threads: () => { id: string; createdAt: number }[];
  messages: (threadId: string) => unknown[];
  /** What is a saved prompt or a repeating task already. */
  known: () => string[];
}

interface AskedInChat extends Asked {
  threadId: string;
  title: string;
  message: string;
}

const toRequest = ({ plainest, all }: Group<AskedInChat>): RepeatedRequest => ({
  text: plainest.text,
  count: all.length,
  messages: all
    .toSorted((a, b) => b.at - a.at)
    .slice(0, MESSAGES_SHOWN)
    .map(({ threadId, title, message, at }) => ({
      threadId,
      title,
      text: makeSnippet(message, '', MESSAGE_WIDTH),
      at,
    })),
});

export class Handover {
  constructor(private deps: HandoverDeps) {}

  async find(): Promise<HandoverReport> {
    const titles = new Map(
      this.deps.conversations().map(({ id, title }) => [id, title]),
    );
    const threads = this.deps
      .threads()
      .filter(({ id }) => titles.has(id))
      .slice(0, CHATS_MAX);
    // A saved prompt and a request the owner left out need no offer.
    const settled = [
      ...this.deps.dismissed.all(),
      ...this.deps.known().flatMap((text) => requestIn(text)?.words ?? []),
    ];
    const asked: AskedInChat[] = [];
    for (const [index, { id, createdAt }] of threads.entries()) {
      if (index && index % CHATS_AT_ONCE === 0)
        await new Promise((resolve) => setImmediate(resolve));
      const message = this.firstMessage(id);
      const request = message && requestIn(message);
      if (
        request &&
        !settled.some((subject) => isAbout(request.words, subject))
      )
        asked.push({
          ...request,
          message,
          threadId: id,
          title: titles.get(id)!,
          at: createdAt,
        });
    }
    return {
      chats: threads.length,
      requests: findGroups(asked, GROUPS_MAX).map(toRequest),
    };
  }

  /** Takes the text of a group. False when there is nothing to compare in it. */
  dismiss(text: string): boolean {
    const request = requestIn(text);
    if (request) this.deps.dismissed.add(request.words);
    return !!request;
  }

  /** What the owner wrote first; undefined for a chat that a task or a trigger began. */
  private firstMessage(threadId: string): string | undefined {
    const first = this.deps
      .messages(threadId)
      .find((message) => (message as { role?: unknown }).role === 'user');
    return visibleMessageText(first);
  }
}
