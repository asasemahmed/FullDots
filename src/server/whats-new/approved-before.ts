// Remembers what the owner approved, for each Dot and tool, so that the next request can say what is new
// in it. An address, a website or a folder is kept as a fingerprint only: it can be compared, but not
// read, also after its chat is deleted.
import { createHash } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { NewFact } from '../../shared/whats-new.js';
import type { ActionFact } from './action-facts.js';

const fingerprint = (text: string) =>
  createHash('sha256').update(text).digest('hex');

export class ApprovedBefore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS approved_facts(dotId TEXT NOT NULL, tool TEXT NOT NULL, kind TEXT NOT NULL,
      mark TEXT NOT NULL, amount REAL, PRIMARY KEY(dotId, tool, kind, mark)) WITHOUT ROWID;`);
  }

  isEmpty(): boolean {
    return !this.db.prepare('SELECT 1 FROM approved_facts LIMIT 1').get();
  }

  add(dotId: string, tool: string, facts: readonly ActionFact[]) {
    const insert = this.db.prepare(
      `INSERT INTO approved_facts VALUES (?, ?, ?, ?, ?)
       ON CONFLICT DO UPDATE SET amount=MAX(amount, excluded.amount)`,
    );
    insert.run(dotId, tool, 'action', '', null);
    for (const { kind, text, amount } of facts)
      insert.run(dotId, tool, kind, fingerprint(text), amount ?? null);
  }

  /** The facts that no earlier approval had. With no approval of this tool at all, only that. */
  whatsNew(
    dotId: string,
    tool: string,
    facts: readonly ActionFact[],
  ): NewFact[] {
    const find = this.db.prepare(
      'SELECT amount FROM approved_facts WHERE dotId=? AND tool=? AND kind=? AND mark=?',
    );
    if (!find.get(dotId, tool, 'action', ''))
      return [{ kind: 'action', text: tool }];
    return facts.flatMap((fact): NewFact[] => {
      const known = find.get(dotId, tool, fact.kind, fingerprint(fact.text));
      if (!known) return [fact];
      const most = known.amount === null ? undefined : Number(known.amount);
      return fact.amount !== undefined &&
        most !== undefined &&
        fact.amount > most
        ? [{ ...fact, most }]
        : [];
    });
  }
}
