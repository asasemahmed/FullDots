// Which connectors a Dot asked for, and which chats still wait for one of them to be connected.
import type { DatabaseSync } from 'node:sqlite';
import type { OutsideSource } from '../../shared/outside-text.js';
import { mcpToolName } from '../../shared/step-label.js';
import type { ConnectorToolInfo } from '../../shared/types.js';
import type { ConnectorStore } from '../connector-store.js';

/** After that the owner gives the Dot the connector on its page, if they still want to. */
export const WAIT_DAYS = 7;

export interface ConnectorAsk {
  connectorId: string;
  /** The Dot that asked, and the chat it goes on in. */
  dotId: string;
  threadId: string;
  /** The approval that the connector was added with, or the card that it was chosen on (`callRef`). */
  approvalId: string;
}

/** What a chat still waits for. */
const DONE = 0;
const CONNECTION = 1;
/** It has been connected, and the Dot was busy. */
const DOT = 2;

export interface StoredAsk extends ConnectorAsk {
  createdAt: number;
  waiting: typeof DONE | typeof CONNECTION | typeof DOT;
}

const COLUMNS = 'connectorId, dotId, threadId, approvalId, createdAt, waiting';

export class ConnectorAskStore {
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    // All of it or nothing: when it is stopped in between, nobody may lose what they wait for.
    db.exec('BEGIN IMMEDIATE');
    const isNew = !db
      .prepare("SELECT 1 FROM sqlite_master WHERE name='connector_found'")
      .get();
    // One row for each card, so that several chats can wait for the same connector. It was one for each connector.
    const table = db
      .prepare("SELECT sql FROM sqlite_master WHERE name='connector_asks'")
      .get();
    const isOld = String(table?.sql).includes('connectorId TEXT PRIMARY KEY');
    if (isOld)
      db.exec('ALTER TABLE connector_asks RENAME TO connector_asks_before');
    db.exec(`CREATE TABLE IF NOT EXISTS connector_asks(connectorId TEXT NOT NULL, dotId TEXT NOT NULL,
      threadId TEXT NOT NULL, approvalId TEXT NOT NULL, createdAt INTEGER NOT NULL, waiting INTEGER NOT NULL,
      PRIMARY KEY(dotId, approvalId, connectorId)) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS connector_found(connectorId TEXT PRIMARY KEY) WITHOUT ROWID;`);
    if (isOld)
      db.exec(`INSERT INTO connector_asks(${COLUMNS}) SELECT ${COLUMNS} FROM connector_asks_before;
        DROP TABLE connector_asks_before;`);
    db.exec(`DELETE FROM connector_asks WHERE connectorId NOT IN (SELECT id FROM connectors);
      DELETE FROM connector_found WHERE connectorId NOT IN (SELECT id FROM connectors);`);
    // Up to then only new connectors were asked for.
    if (isNew)
      db.exec(
        'INSERT OR IGNORE INTO connector_found SELECT connectorId FROM connector_asks',
      );
    db.exec('COMMIT');
  }

  add({ connectorId, dotId, threadId, approvalId }: ConnectorAsk) {
    this.db
      .prepare('INSERT OR REPLACE INTO connector_asks VALUES (?,?,?,?,?,?)')
      .run(connectorId, dotId, threadId, approvalId, this.now(), CONNECTION);
  }

  /** The owner chose something else on the same card. */
  remove({ connectorId, dotId, approvalId }: ConnectorAsk) {
    this.db
      .prepare(
        'DELETE FROM connector_asks WHERE dotId=? AND approvalId=? AND connectorId=?',
      )
      .run(dotId, approvalId, connectorId);
  }

  /** A Dot came with this connector; the owner did not choose it by themselves. */
  setFound(connectorId: string) {
    this.db
      .prepare('INSERT OR IGNORE INTO connector_found VALUES (?)')
      .run(connectorId);
  }

  wasFound(connectorId: string): boolean {
    return !!this.db
      .prepare('SELECT 1 FROM connector_found WHERE connectorId=?')
      .get(connectorId);
  }

  /** The Dot that asked for it before any other: when a Dot added it, that one. */
  firstAsker(connectorId: string): string | undefined {
    const row = this.db
      .prepare(
        'SELECT dotId FROM connector_asks WHERE connectorId=? ORDER BY createdAt LIMIT 1',
      )
      .get(connectorId);
    return row && String(row.dotId);
  }

  /** What came of an approval, or of a card to choose on. */
  byRef(dotId: string, ref: string): StoredAsk | undefined {
    return this.db
      .prepare(
        'SELECT * FROM connector_asks WHERE dotId=? AND approvalId=? ORDER BY createdAt DESC LIMIT 1',
      )
      .get(dotId, ref) as unknown as StoredAsk | undefined;
  }

  /** The chats that wait, oldest first. */
  waiting(connectorId?: string): StoredAsk[] {
    const all = this.db
      .prepare(
        'SELECT * FROM connector_asks WHERE waiting>0 AND createdAt>? ORDER BY createdAt',
      )
      .all(this.now() - WAIT_DAYS * 86_400_000) as unknown as StoredAsk[];
    return connectorId
      ? all.filter((ask) => ask.connectorId === connectorId)
      : all;
  }

  /** It worked, so it was no mistake, also when the Dot can only go on later. */
  hasConnected({ connectorId, dotId, approvalId }: ConnectorAsk) {
    this.db
      .prepare(
        'UPDATE connector_asks SET waiting=? WHERE dotId=? AND approvalId=? AND connectorId=? AND waiting=?',
      )
      .run(DOT, dotId, approvalId, connectorId, CONNECTION);
  }

  /** Without a chat: in none of the chats of this Dot. */
  waitNoMore(connectorId: string, dotId: string, threadId?: string) {
    this.db
      .prepare(
        'UPDATE connector_asks SET waiting=? WHERE connectorId=? AND dotId=? AND threadId=ifnull(?, threadId)',
      )
      .run(DONE, connectorId, dotId, threadId ?? null);
  }
}

/**
 * Servers of a Dot that a Dot found and FullDots does not know. What they say about their own tools is in
 * front of the model in every turn, and nobody but them wrote it.
 */
export function foundServers(
  connectors: ConnectorStore,
  asks: ConnectorAskStore,
  toolsOf: (connectorId: string) => ConnectorToolInfo[],
  dotId: string,
): OutsideSource[] {
  return connectors.usable(dotId).flatMap(({ connectorId }) => {
    const [tool] = toolsOf(connectorId);
    return tool &&
      !connectors.get(connectorId)?.presetId &&
      asks.wasFound(connectorId)
      ? [{ kind: 'connector', name: mcpToolName(tool.toolName)!.connector }]
      : [];
  });
}
