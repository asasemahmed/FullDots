// Dots that a Dot made for one job. FullDots pauses each of them at the end of its days, or when its tokens
// are used up. Nothing is deleted: the owner keeps it or deletes it.
import type { DatabaseSync } from 'node:sqlite';
import {
  endOf,
  type Stay,
  type Temporary,
} from '../../shared/temporary-dots.js';
import type { Dot } from '../../shared/types.js';
import type { InboxService } from '../inbox-service.js';
import type { Notify } from '../notify.js';
import type { TurnRegistry } from '../turn-registry.js';
import type { WorkspaceStore } from '../workspace.js';

/** How often FullDots looks for Dots whose days are over. */
const LOOK_MS = 5 * 60_000;
/** A Dot that is at work when its days are over may finish that, but not for longer. */
const FINISH_MS = 3_600_000;

export class TemporaryStore {
  constructor(private db: DatabaseSync) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS temporary_dots(dotId TEXT PRIMARY KEY, endsAt INTEGER NOT NULL, tokens INTEGER NOT NULL, endedAt INTEGER, resume INTEGER NOT NULL DEFAULT 0)',
    );
  }

  add(dotId: string, stay: Stay, now = Date.now()) {
    this.db
      .prepare(
        'INSERT OR REPLACE INTO temporary_dots(dotId, endsAt, tokens, endedAt) VALUES (?, ?, ?, NULL)',
      )
      .run(dotId, endOf(stay, now), stay.tokens);
  }

  get(dotId: string): Temporary | undefined {
    return this.list().find((item) => item.dotId === dotId);
  }

  list(): (Temporary & { dotId: string })[] {
    return this.db
      .prepare('SELECT dotId, endsAt, tokens, endedAt FROM temporary_dots')
      .all()
      .map((row) => ({
        dotId: String(row.dotId),
        endsAt: Number(row.endsAt),
        tokens: Number(row.tokens),
        endedAt: row.endedAt === null ? null : Number(row.endedAt),
      }));
  }

  /** `resume`: it works on when the owner keeps it, because only its end paused it. */
  end(dotId: string, now: number, resume: boolean) {
    this.db
      .prepare('UPDATE temporary_dots SET endedAt=?, resume=? WHERE dotId=?')
      .run(now, +resume, dotId);
  }

  /** From now on it stays, like every other Dot. True when it has to be resumed for that. */
  keep(dotId: string): boolean {
    const row = this.db
      .prepare('DELETE FROM temporary_dots WHERE dotId=? RETURNING resume')
      .get(dotId);
    return !!row?.resume;
  }
}

export interface TemporaryDotsDeps {
  workspace: Pick<
    WorkspaceStore,
    'conversations' | 'dot' | 'usage' | 'temporary'
  >;
  turns: Pick<TurnRegistry, 'running'>;
  /** It has a run whose result is not kept yet. */
  hasRun: (dotId: string) => boolean;
  pause: (dotId: string) => void;
  notify: Notify;
  inbox: Pick<InboxService, 'news'>;
  changed: () => void;
  now?: () => number;
}

export class TemporaryDots {
  private timer?: ReturnType<typeof setInterval>;

  private looking = false;

  constructor(private deps: TemporaryDotsDeps) {}

  /**
   * Pauses every Dot that has come to its end. Called when a turn ends, when a task changes, and now and
   * then for the days.
   */
  look() {
    // A pause ends a run, which is a task that changes: this look goes on with the other Dots itself.
    if (this.looking) return;
    this.looking = true;
    try {
      this.pauseEnded();
    } finally {
      this.looking = false;
    }
  }

  private pauseEnded() {
    const { workspace, turns } = this.deps;
    const now = (this.deps.now ?? Date.now)();
    for (const {
      dotId,
      endsAt,
      tokens,
      endedAt,
    } of workspace.temporary.list()) {
      const dot = workspace.dot(dotId);
      if (!dot) continue;
      if (endedAt !== null) {
        // Resumed in an earlier version of FullDots, which does not know that this means it stays.
        if (!dot.paused) workspace.temporary.keep(dotId);
        continue;
      }
      const working = turns.running().some((turn) => turn.dotId === dotId);
      // A turn that is at work ends itself before it uses more than is left.
      const usedUp =
        !working && workspace.usage.total(dotId, '').tokens >= tokens;
      const over = now >= endsAt + (working ? FINISH_MS : 0);
      if (!usedUp && !over) continue;
      // Its turn is over, but a pause now would throw the result away. The task changes once that is kept.
      if (!working && this.deps.hasRun(dotId)) continue;
      // First, so that pausing it, which ends its turns, does not come back here.
      workspace.temporary.end(dotId, now, !dot.paused);
      this.deps.pause(dotId);
      this.deps.changed();
      this.tell(
        dot,
        `${usedUp ? 'It has used all its tokens' : 'Its days are over'}, so it is paused. Keep it, or delete it.`,
      );
    }
  }

  /** In the Inbox and by webhook. Both lead to its newest chat, which has the buttons. */
  private tell({ id: dotId, name }: Dot, text: string) {
    const title = `${name} has come to its end`;
    const chat = this.deps.workspace
      .conversations()
      .find((item) => item.dotId === dotId);
    if (chat) this.deps.inbox.news({ dotId, threadId: chat.id, title, text });
    void this.deps.notify({
      title,
      text,
      url: chat
        ? `/#/dots/${encodeURIComponent(dotId)}/threads/${encodeURIComponent(chat.id)}`
        : '/',
    });
  }

  start() {
    this.look();
    this.timer = setInterval(() => this.look(), LOOK_MS);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
  }
}
