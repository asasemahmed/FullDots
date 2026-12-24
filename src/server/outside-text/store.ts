// Remembers for every chat which text from outside it has read, and for every Dot which sources its owner
// trusts. FullDots writes this down itself. A Dot has no tool for it, so it cannot clear it.
import type { DatabaseSync } from 'node:sqlite';
import type {
  OutsideSource,
  OutsideTextSettings,
} from '../../shared/outside-text.js';

/** Stands for every source, also those to come: the alarm of this Dot is off. */
const ANY = 'any';

export class OutsideTextStore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS outside_text(threadId TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
      readAt INTEGER NOT NULL, PRIMARY KEY(threadId, kind, name)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS trusted_sources(dotId TEXT NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
      PRIMARY KEY(dotId, kind, name)) WITHOUT ROWID;`);
  }

  wasRead(threadId: string, sources: readonly OutsideSource[]) {
    const insert = this.db.prepare(
      'INSERT INTO outside_text VALUES (?, ?, ?, ?) ON CONFLICT DO UPDATE SET readAt=excluded.readAt',
    );
    for (const { kind, name } of sources)
      insert.run(threadId, kind, name, Date.now());
  }

  /** What one chat has read is now in another: work was handed over, came back, or a chat was branched. */
  carry(from: string, to: string) {
    this.db
      .prepare(
        `INSERT INTO outside_text SELECT ?, kind, name, readAt FROM outside_text WHERE threadId=?
         ON CONFLICT DO UPDATE SET readAt=MAX(readAt, excluded.readAt)`,
      )
      .run(to, from);
  }

  /** What makes this Dot ask first in this chat: the outside text it does not trust, newest first. */
  doubtful(threadId: string, dotId: string): OutsideSource[] {
    if (!this.settings(dotId).alarm) return [];
    return this.db
      .prepare(
        `SELECT kind, name FROM outside_text AS source WHERE threadId=? AND NOT EXISTS (SELECT 1 FROM trusted_sources
         WHERE dotId=? AND kind=source.kind AND name=source.name) ORDER BY readAt DESC, kind, name`,
      )
      .all(threadId, dotId) as unknown as OutsideSource[];
  }

  settings(dotId: string): OutsideTextSettings {
    const rows = this.db
      .prepare(
        'SELECT kind, name FROM trusted_sources WHERE dotId=? ORDER BY kind, name',
      )
      .all(dotId) as unknown as { kind: string; name: string }[];
    return {
      alarm: !rows.some(({ kind }) => kind === ANY),
      trusted: rows.filter(({ kind }) => kind !== ANY) as OutsideSource[],
    };
  }

  setAlarm(dotId: string, on: boolean) {
    if (on) this.distrust(dotId, [{ kind: ANY, name: '' }]);
    else this.trust(dotId, [{ kind: ANY, name: '' }]);
  }

  trust(dotId: string, sources: readonly { kind: string; name: string }[]) {
    const insert = this.db.prepare(
      'INSERT OR IGNORE INTO trusted_sources VALUES (?, ?, ?)',
    );
    for (const { kind, name } of sources) insert.run(dotId, kind, name);
  }

  /** Nobody trusts this source any more: what it says has changed, or it is gone. */
  forget({ kind, name }: OutsideSource) {
    this.db
      .prepare('DELETE FROM trusted_sources WHERE kind=? AND name=?')
      .run(kind, name);
  }

  distrust(dotId: string, sources: readonly { kind: string; name: string }[]) {
    const remove = this.db.prepare(
      'DELETE FROM trusted_sources WHERE dotId=? AND kind=? AND name=?',
    );
    for (const { kind, name } of sources) remove.run(dotId, kind, name);
  }
}
