// Chats that wait for a connector their Dot asked for. Once it is connected the Dot may read with it, and goes
// on in a new turn: a change of what a Dot may use ends the turn it is in.
import { connectorTitle } from '../../shared/connector-presets.js';
import type { ConnectorStatus } from '../../shared/types.js';
import { included } from '../mcp-tools.js';
import type { NewResumeMarker } from '../resume-store.js';
import type { WorkspaceStore } from '../workspace.js';
import type { ConnectorAsk } from './asks.js';

export interface ConnectorWaitingDeps {
  workspace: Pick<
    WorkspaceStore,
    'connectorAsks' | 'connectors' | 'actingDot' | 'isDeleted'
  >;
  statusOf: (connectorId: string) => ConnectorStatus | undefined;
  /** In another turn, or paused. */
  isBusy: (dotId: string) => boolean;
  resume: (marker: NewResumeMarker) => void;
  changed: () => void;
}

export class ConnectorWaiting {
  constructor(private deps: ConnectorWaitingDeps) {}

  /** Looks what can go on: after a connector has connected, and after every turn. */
  settle() {
    const { connectorAsks } = this.deps.workspace;
    const wentOn = new Set<string>();
    for (const ask of connectorAsks.waiting()) {
      const chat = `${ask.connectorId} ${ask.dotId} ${ask.threadId}`;
      if (!wentOn.has(chat)) this.settleOne(ask);
      wentOn.add(chat);
    }
  }

  /** The owner stops this chat: the Dot has what has connected in the meantime, and does not go on by itself. */
  stopped(threadId: string) {
    for (const ask of this.deps.workspace.connectorAsks.waiting())
      if (ask.threadId === threadId) this.settleOne(ask, false);
  }

  private settleOne(ask: ConnectorAsk, goesOn = true) {
    const { connectorId, dotId, threadId, approvalId } = ask;
    const { workspace, statusOf, isBusy, resume, changed } = this.deps;
    const { connectors, connectorAsks } = workspace;
    const connector = connectors.get(connectorId);
    // It can come back within 30 days.
    if (workspace.isDeleted(dotId)) return;
    // The owner can have deleted the connector, or taken the permission back.
    if (
      !connector ||
      !workspace.actingDot(dotId)?.manages?.includes('connectors')
    )
      return connectorAsks.waitNoMore(connectorId, dotId);
    const status = statusOf(connectorId);
    if (status?.state !== 'connected') return;
    if (goesOn && isBusy(dotId)) return connectorAsks.hasConnected(ask);
    // Two cards in one chat are one reason to go on.
    connectorAsks.waitNoMore(connectorId, dotId, threadId);
    // Its own grant counts again once Full access is off.
    const own =
      connectors.grant(dotId, connectorId) ??
      connectors.setGrant(dotId, connectorId, '*');
    if (!goesOn) return changed();
    const grant = connectors.usableGrant(dotId, connectorId) ?? own;
    const title = `“${connectorTitle(connector)}”`;
    const left = status.tools.some((tool) => included(grant, tool))
      ? `and you can ${grant.tools === 'all' ? 'use' : 'read with'} it now. Go on with what the owner asked for.`
      : !status.tools.length
        ? 'but it has no tools. Tell the owner in one short sentence, and end the reply.'
        : grant.tools === '*'
          ? 'but it does not say which of its tools only read, so you have none of them yet. Tell the owner in one short sentence to choose your tools with the button “Choose tools” above, and end the reply.'
          : 'but the owner has not given you any of its tools. Tell them in one short sentence that they can do so in your settings, under What it may use, and end the reply.';
    resume({
      kind: 'connector',
      refId: approvalId,
      threadId,
      dotId,
      source: 'connector',
      prompt: `${title} is connected, ${left}`,
    });
    changed();
  }
}
