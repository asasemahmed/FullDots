// A connector that a Dot asked for, as the cards in the chat show it.
import { connectorTitle } from '../../shared/connector-presets.js';
import type { AskedConnector } from '../../shared/types.js';
import type { ConnectorRegistry } from '../connectors.js';
import type { WorkspaceStore } from '../workspace.js';
import type { ConnectorAsk } from './asks.js';
import { SIGN_IN, connectKey, hostOf } from './config.js';

export interface AskedDeps {
  workspace: Pick<WorkspaceStore, 'connectors' | 'connectorAsks' | 'actingDot'>;
  registry: Pick<ConnectorRegistry, 'view'>;
}

/** Null once the connector is gone. */
export function askedConnector(
  { workspace, registry }: AskedDeps,
  {
    connectorId,
    dotId,
    threadId,
  }: Pick<ConnectorAsk, 'connectorId' | 'dotId' | 'threadId'>,
): AskedConnector | null {
  const view = registry.view(connectorId);
  if (!view) return null;
  const { connectors, connectorAsks } = workspace;
  const { state, error, refused, missing, tools } = view.status;
  const key = connectKey(connectors.get(connectorId)!, missing);
  // An old one can be set to a key and have no header for it.
  const hasHeader = Object.values(view.headers).some((value) => 'env' in value);
  return {
    id: connectorId,
    name: connectorTitle(view),
    presetId: view.presetId,
    host: hostOf(view.url),
    state,
    ...(error ? { error } : {}),
    ...(refused ? { refused } : {}),
    signIn: view.auth === 'token' && !hasHeader ? 'none' : SIGN_IN[view.auth],
    ...(key ? { key } : {}),
    // The Dot only goes on while the owner lets it add connectors.
    waiting:
      !!workspace.actingDot(dotId)?.manages?.includes('connectors') &&
      connectorAsks
        .waiting(connectorId)
        .some((ask) => ask.dotId === dotId && ask.threadId === threadId),
    noneRead:
      tools.length > 0 &&
      connectors.usableGrant(dotId, connectorId)?.tools === '*' &&
      !tools.some((tool) => tool.readOnly),
  };
}
