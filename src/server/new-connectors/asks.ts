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
  /** The approval that the connector was added with. */
  approvalId: string;
}

export class ConnectorAskStore {
  constructor(
    private db: DatabaseSync,
    private now: () => number = Date.now,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS connector_asks(connectorId TEXT PRIMARY KEY, dotId TEXT NOT NULL,
      threadId TEXT NOT NULL, approvalId TEXT NOT NULL, createdAt INTEGER NOT NULL, waiting INTEGER NOT NULL) WITHOUT ROWID;
      DELETE FROM connector_asks WHERE connectorId NOT IN (SELECT id FROM connectors);`);
  }

  add({ connectorId, dotId, threadId, approvalId }: ConnectorAsk) {
    this.db
      .prepare('INSERT OR REPLACE INTO connector_asks VALUES (?,?,?,?,?,1)')
      .run(connectorId, dotId, threadId, approvalId, this.now());
  }

  get(connectorId: string): ConnectorAsk | undefined {
    return this.db
      .prepare('SELECT * FROM connector_asks WHERE connectorId=?')
      .get(connectorId) as unknown as ConnectorAsk | undefined;
  }

  /** The chats that wait, oldest first. */
  waiting(): ConnectorAsk[] {
    return this.db
      .prepare(
        'SELECT * FROM connector_asks WHERE waiting=1 AND createdAt>? ORDER BY createdAt',
      )
      .all(this.now() - WAIT_DAYS * 86_400_000) as unknown as ConnectorAsk[];
  }

  isWaiting(connectorId: string): boolean {
    return this.waiting().some((ask) => ask.connectorId === connectorId);
  }

  waitNoMore(connectorId: string) {
    this.db
      .prepare('UPDATE connector_asks SET waiting=0 WHERE connectorId=?')
      .run(connectorId);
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
  return connectors.grants(dotId).flatMap(({ connectorId }) => {
    const [tool] = toolsOf(connectorId);
    return tool &&
      !connectors.get(connectorId)?.presetId &&
      asks.get(connectorId)
      ? [{ kind: 'connector', name: mcpToolName(tool.toolName)!.connector }]
      : [];
  });
}
