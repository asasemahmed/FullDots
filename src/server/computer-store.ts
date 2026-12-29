import type { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import type {
  ComputerAudit,
  ComputerPermissions,
} from '../shared/computer-types.js';
import type { ActionAuditEntry } from '../shared/types.js';
export class ComputerStore {
  constructor(
    private db: DatabaseSync,
    /** Whether the Dot has Full access. */
    private full: (dotId: string) => boolean = () => false,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS computer_permissions(dotId TEXT PRIMARY KEY,value TEXT NOT NULL,kind TEXT NOT NULL DEFAULT 'browser');
      CREATE TABLE IF NOT EXISTS computer_audit(id TEXT PRIMARY KEY,dotId TEXT NOT NULL,action TEXT NOT NULL,actor TEXT NOT NULL,outcome TEXT NOT NULL,createdAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS action_audit(id TEXT PRIMARY KEY,dotId TEXT NOT NULL,threadId TEXT,tool TEXT NOT NULL,actor TEXT NOT NULL,outcome TEXT NOT NULL,createdAt INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS action_audit_dot ON action_audit(dotId,createdAt);`);
    const columns = db
      .prepare('PRAGMA table_info(computer_permissions)')
      .all()
      .map((col) =>
        typeof col === 'object' && col !== null
          ? (col as { name?: unknown }).name
          : undefined,
      );
    if (!columns.includes('kind')) {
      db.exec(
        `ALTER TABLE computer_permissions ADD COLUMN kind TEXT NOT NULL DEFAULT 'browser'`,
      );
    }
    // The ssh alias of the Dot's own server. NULL means the default for every Dot.
    if (!columns.includes('server'))
      db.exec('ALTER TABLE computer_permissions ADD COLUMN server TEXT');
    const row = db.prepare('SELECT COUNT(*) AS n FROM action_audit').get();
    if (Number(row?.n) === 0)
      db.exec(
        `INSERT INTO action_audit(id,dotId,threadId,tool,actor,outcome,createdAt) SELECT id,dotId,NULL,action,actor,outcome,createdAt FROM computer_audit`,
      );
  }
  /** True once the owner has set up a computer for this Dot, also when it is off now. */
  has(id: string): boolean {
    return !!this.db
      .prepare('SELECT 1 FROM computer_permissions WHERE dotId=?')
      .get(id);
  }
  /** What the Dot may do on its computer now. Never save this: the owner's own choice is in `saved`. */
  permissions(id: string): ComputerPermissions {
    const saved = this.saved(id);
    return this.full(id)
      ? {
          ...saved,
          enabled: true,
          browser: true,
          files: true,
          shell: true,
          desktop: saved.kind === 'desktop',
        }
      : saved;
  }
  /** What the owner chose for this Dot. */
  saved(id: string): ComputerPermissions {
    const row = this.db
      .prepare('SELECT value, kind FROM computer_permissions WHERE dotId=?')
      .get(id) as { value: string; kind?: string } | undefined;
    if (!row) {
      return {
        enabled: false,
        browser: false,
        files: false,
        shell: false,
        desktop: false,
        kind: 'browser',
      };
    }
    const parsed = JSON.parse(String(row.value));
    const kind =
      (row.kind ?? parsed.kind ?? 'browser') === 'desktop'
        ? 'desktop'
        : 'browser';
    return {
      enabled: parsed.enabled === true,
      browser: parsed.browser === true,
      files: parsed.files === true,
      shell: parsed.shell === true,
      desktop: parsed.desktop === true,
      kind,
      ...(parsed.replay !== undefined ? { replay: parsed.replay } : {}),
    };
  }
  /** With Full access a Dot can start a computer that nobody set up for it. From then on it has one. */
  started(id: string) {
    if (!this.has(id)) this.patch(id, {});
  }
  patch(id: string, patch: Partial<ComputerPermissions>) {
    const current = this.saved(id);
    const value: ComputerPermissions = {
      ...current,
      ...patch,
      desktop: patch.desktop !== undefined ? patch.desktop : current.desktop,
      kind: patch.kind !== undefined ? patch.kind : current.kind,
    };
    const kind = value.kind ?? 'browser';
    this.db
      .prepare(
        `INSERT INTO computer_permissions(dotId, value, kind) VALUES (?,?,?)
         ON CONFLICT(dotId) DO UPDATE SET value=excluded.value, kind=excluded.kind`,
      )
      .run(id, JSON.stringify(value), kind);
    return value;
  }
  /** The Dot's own server alias, or undefined when it uses the default. */
  server(id: string): string | undefined {
    const row = this.db
      .prepare('SELECT server FROM computer_permissions WHERE dotId=?')
      .get(id) as { server?: unknown } | undefined;
    return typeof row?.server === 'string' && row.server
      ? row.server
      : undefined;
  }
  setServer(id: string, alias: string | undefined) {
    const value = this.saved(id);
    this.db
      .prepare(
        `INSERT INTO computer_permissions(dotId, value, kind, server) VALUES (?,?,?,?)
         ON CONFLICT(dotId) DO UPDATE SET server=excluded.server`,
      )
      .run(id, JSON.stringify(value), value.kind ?? 'browser', alias ?? null);
  }
  begin(
    dotId: string,
    action: string,
    actor: 'owner' | 'agent',
    threadId: string | null = null,
  ) {
    const id = randomUUID();
    this.db
      .prepare(
        'INSERT INTO action_audit(id,dotId,threadId,tool,actor,outcome,createdAt) VALUES (?,?,?,?,?,?,?)',
      )
      .run(id, dotId, threadId, action, actor, 'pending', Date.now());
    return id;
  }
  finish(id: string, outcome: 'succeeded' | 'failed') {
    this.db
      .prepare('UPDATE action_audit SET outcome=? WHERE id=?')
      .run(outcome, id);
    this.cap(id);
  }
  record(entry: Omit<ActionAuditEntry, 'id' | 'createdAt'>) {
    const id = randomUUID();
    this.db
      .prepare(
        'INSERT INTO action_audit(id,dotId,threadId,tool,actor,outcome,createdAt) VALUES (?,?,?,?,?,?,?)',
      )
      .run(
        id,
        entry.dotId,
        entry.threadId,
        entry.tool,
        entry.actor,
        entry.outcome,
        Date.now(),
      );
    this.cap(id);
    return id;
  }
  audit(dotId: string): ComputerAudit[] {
    return this.db
      .prepare(
        'SELECT id,tool AS action,actor,outcome,createdAt FROM action_audit WHERE dotId=? ORDER BY createdAt DESC,rowid DESC LIMIT 50',
      )
      .all(dotId) as unknown as ComputerAudit[];
  }
  auditEntries(dotId: string, limit = 100): ActionAuditEntry[] {
    return this.db
      .prepare(
        'SELECT id,dotId,threadId,tool,actor,outcome,createdAt FROM action_audit WHERE dotId=? ORDER BY createdAt DESC,rowid DESC LIMIT ?',
      )
      .all(dotId, limit) as unknown as ActionAuditEntry[];
  }
  private cap(id: string) {
    this.db
      .prepare(
        `DELETE FROM action_audit WHERE dotId=(SELECT dotId FROM action_audit WHERE id=?) AND outcome!='pending' AND id NOT IN (SELECT id FROM action_audit WHERE dotId=(SELECT dotId FROM action_audit WHERE id=?) AND outcome!='pending' ORDER BY createdAt DESC,rowid DESC LIMIT 1000)`,
      )
      .run(id, id);
  }
}
