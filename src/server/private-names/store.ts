// The names and numbers of the owner that no hosted model may see. They are encrypted like the other secrets.
import { randomInt, randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import {
  CODE_DIGITS,
  CODE_LETTERS,
  StandIns,
  standInFor,
  type NameKind,
  type PrivateName,
  type PrivateNameList,
} from '../../shared/private-names.js';
import { open, seal } from '../connector-crypto.js';

const aad = (id: string) => `private-name:${id}`;
const oneOf = (signs: string) => signs[randomInt(signs.length)];

export interface HiddenNames extends PrivateNameList {
  standIns: StandIns;
}

export class PrivateNameStore {
  /** Every request to a model asks for the list. */
  private known?: HiddenNames;

  constructor(
    private db: DatabaseSync,
    private key: Buffer,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS private_names(id TEXT PRIMARY KEY, kind TEXT NOT NULL, code TEXT NOT NULL UNIQUE,
      sealed TEXT NOT NULL, createdAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS private_name_settings(id INTEGER PRIMARY KEY CHECK(id=1), sendMedia INTEGER NOT NULL);`);
  }

  list(): HiddenNames {
    return (this.known ??= this.read());
  }

  add(kind: NameKind, text: string): PrivateName {
    const id = randomUUID();
    const code = this.newCode();
    this.db
      .prepare('INSERT INTO private_names VALUES (?, ?, ?, ?, ?)')
      .run(id, kind, code, seal(this.key, text, aad(id)), Date.now());
    this.known = undefined;
    return { id, kind, text, standIn: standInFor(kind, code) };
  }

  delete(id: string): boolean {
    const { changes } = this.db
      .prepare('DELETE FROM private_names WHERE id=?')
      .run(id);
    this.known = undefined;
    return changes > 0;
  }

  setSendMedia(send: boolean) {
    this.db
      .prepare(
        'INSERT INTO private_name_settings VALUES (1, ?) ON CONFLICT DO UPDATE SET sendMedia=excluded.sendMedia',
      )
      .run(+send);
    this.known = undefined;
  }

  private read(): HiddenNames {
    const names: PrivateName[] = [];
    const unreadable: string[] = [];
    for (const row of this.db
      .prepare('SELECT * FROM private_names ORDER BY createdAt, rowid')
      .all()) {
      const id = String(row.id);
      const kind = row.kind as NameKind;
      const text = open(this.key, String(row.sealed), aad(id));
      if (text === undefined) unreadable.push(id);
      else
        names.push({
          id,
          kind,
          text,
          standIn: standInFor(kind, String(row.code)),
        });
    }
    const settings = this.db
      .prepare('SELECT sendMedia FROM private_name_settings')
      .get();
    return {
      names,
      unreadable,
      sendMedia: !!settings?.sendMedia,
      standIns: new StandIns(names),
    };
  }

  /** Random, so that it says nothing about the name or the order of the list. */
  private newCode(): string {
    const taken = this.db.prepare('SELECT 1 FROM private_names WHERE code=?');
    let code: string;
    do code = oneOf(CODE_LETTERS) + oneOf(CODE_DIGITS) + oneOf(CODE_LETTERS);
    while (taken.get(code));
    return code;
  }
}
