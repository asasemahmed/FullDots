import type { DatabaseSync } from 'node:sqlite';
import { open, seal } from './connector-crypto.js';

export const CONNECTOR_KEYS_SCHEMA = `CREATE TABLE IF NOT EXISTS connector_keys(
  connectorId TEXT NOT NULL, name TEXT NOT NULL, sealed TEXT NOT NULL, last4 TEXT,
  updatedAt INTEGER NOT NULL, PRIMARY KEY(connectorId, name));`;

/** What the owner may see of a pasted key. */
export interface ConnectorKeyInfo {
  /** Only of a key that is long enough to stay a secret. */
  last4?: string;
  /** It was pasted for another address or program, or the encryption key changed: it has to be pasted again. */
  lost?: true;
}

/** Shorter ones are not removed from results (MIN_SECRET_LENGTH in connectors.ts), so they are refused. */
export const MIN_KEY_LENGTH = 8;
const LAST4_FROM = 16;

const aad = (connectorId: string, name: string, target: string) =>
  `${connectorId}:key:${name}:${target}`;

/**
 * Keys the owner pasted for a connector. `name` is the variable the connector refers to
 * (`{ env: name }`): a pasted key stands in for that variable, for this connector only. `target` is
 * what `keyTarget` gives for the connector; a key that was stored for another one cannot be opened.
 */
export class ConnectorKeyStore {
  constructor(
    private db: DatabaseSync,
    private key: Buffer,
  ) {
    db.exec(CONNECTOR_KEYS_SCHEMA);
  }

  set(connectorId: string, name: string, value: string, target: string): void {
    this.db
      .prepare(
        `INSERT INTO connector_keys(connectorId,name,sealed,last4,updatedAt) VALUES (?,?,?,?,?)
         ON CONFLICT(connectorId,name) DO UPDATE SET sealed=excluded.sealed,last4=excluded.last4,updatedAt=excluded.updatedAt`,
      )
      .run(
        connectorId,
        name,
        seal(this.key, value, aad(connectorId, name, target)),
        value.length >= LAST4_FROM ? value.slice(-4) : null,
        Date.now(),
      );
  }

  /** Undefined when none was pasted; without `value` when it cannot be read any more. */
  get(
    connectorId: string,
    name: string,
    target: string,
  ): (ConnectorKeyInfo & { value?: string }) | undefined {
    const row = this.db
      .prepare(
        'SELECT sealed, last4 FROM connector_keys WHERE connectorId=? AND name=?',
      )
      .get(connectorId, name);
    if (!row) return undefined;
    const value = open(
      this.key,
      String(row.sealed),
      aad(connectorId, name, target),
    );
    if (value === undefined) return { lost: true };
    return {
      value,
      ...(typeof row.last4 === 'string' ? { last4: row.last4 } : {}),
    };
  }

  /** Whether any was pasted for this connector. */
  has(connectorId: string): boolean {
    return !!this.db
      .prepare('SELECT 1 FROM connector_keys WHERE connectorId=? LIMIT 1')
      .get(connectorId);
  }

  remove(connectorId: string, name: string): void {
    this.db
      .prepare('DELETE FROM connector_keys WHERE connectorId=? AND name=?')
      .run(connectorId, name);
  }

  /** Drops the keys the connector does not refer to any more. */
  keepOnly(connectorId: string, names: readonly string[]): void {
    this.db
      .prepare(
        'DELETE FROM connector_keys WHERE connectorId=? AND name NOT IN (SELECT value FROM json_each(?))',
      )
      .run(connectorId, JSON.stringify(names));
  }
}
