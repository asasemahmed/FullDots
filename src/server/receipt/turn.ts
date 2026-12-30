// Follows one turn and writes its receipt. FullDots notes each call when it has run, so the receipt also
// holds for a turn that was stopped, ran out of time or said nothing at the end.
import { defineChatMiddleware } from '@tanstack/ai';
import { EventType, type BaseEvent, type Message } from '@ag-ui/core';
import type { TurnSource } from '../../shared/types.js';
import type { McpToolMeta } from '../approvals.js';
import type { GateComputer } from '../computer-agent.js';
import { claimsIn, unprovenText } from './claims.js';
import { stayedLines } from '../local-reader/receipt.js';
import { hiddenLines } from '../private-names/receipt.js';
import type { HiddenFromModel } from '../private-names/request.js';
import type { HeldResult } from '../signing/turn.js';
import {
  linesOf,
  mayChange,
  waitingLines,
  type FinishedCall,
} from './lines.js';
import type { ReceiptStore } from './store.js';

export interface ReceiptTurnOptions {
  store: Pick<ReceiptStore, 'finish'>;
  turnId?: string;
  threadId: string;
  source: TurnSource | 'chat';
  /** The chat so far. */
  messages: readonly Message[];
  computer?: Pick<GateComputer, 'identityInTurn' | 'latestUrl'>;
  mcpInfo: (tool: string) => McpToolMeta | undefined;
}

const parsed = (text: string): Record<string, unknown> => {
  try {
    const value: unknown = JSON.parse(text || '{}');
    return value && typeof value === 'object'
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
};
const siteOf = (url: string | undefined) => {
  try {
    return new URL(url ?? '').hostname.replace(/^www\./, '') || undefined;
  } catch {
    return undefined;
  }
};

export class ReceiptTurn {
  private calls: FinishedCall[] = [];
  /** Calls that are running, with what they act on. The gate answers for the others. */
  private started = new Map<string, FinishedCall['target']>();
  /** Actions of this turn that wait in the signing folder. */
  private held: string[] = [];
  private readonly notes: string[] = [];
  /** What the requests of this turn kept from the model. */
  private readonly hidden: HiddenFromModel[] = [];
  private messageId?: string;
  private reply = '';
  private written = false;

  constructor(private options: ReceiptTurnOptions) {}

  /** Goes behind the gate, so that a call the gate answers never starts here. */
  readonly middleware = defineChatMiddleware({
    name: 'receipt',
    onBeforeToolCall: (_ctx, info) => {
      const { computer } = this.options;
      const { ref, snapshotId } = info.args as Record<string, unknown>;
      this.started.set(info.toolCallId, {
        name:
          ref === undefined
            ? undefined
            : computer?.identityInTurn(String(ref), Number(snapshotId))?.name,
        site: info.toolName.startsWith('computer_')
          ? siteOf(computer?.latestUrl())
          : undefined,
      });
      return undefined;
    },
    onAfterToolCall: (_ctx, info) => {
      if (!this.started.has(info.toolCallId)) {
        const { status, summary } = (info.result ?? {}) as Partial<HeldResult>;
        if (status === 'held' && summary) this.held.push(summary);
        return;
      }
      this.calls.push({
        tool: info.toolName,
        args: parsed(info.toolCall.function.arguments),
        result: info.result,
        ok: info.ok,
        mcp: this.options.mcpInfo(info.toolName),
        target: this.started.get(info.toolCallId),
      });
      // Some providers count from `call_0` again in every reply.
      this.started.delete(info.toolCallId);
    },
  });

  /** Something the owner should know about how the work was done. */
  note(text: string) {
    this.notes.push(text);
  }

  /** A request went to a model without some private names or pictures. */
  hid(hidden: HiddenFromModel) {
    this.hidden.push(hidden);
  }

  /** An event on its way to the chat: tells which message is the reply, and what it says. */
  saw(event: BaseEvent) {
    const { messageId, parentMessageId, delta } = event as {
      messageId?: string;
      parentMessageId?: string;
      delta?: string;
    };
    if (event.type === EventType.TOOL_CALL_START && parentMessageId)
      this.startMessage(parentMessageId);
    if (event.type === EventType.TEXT_MESSAGE_CHUNK && messageId) {
      this.startMessage(messageId);
      this.reply += delta ?? '';
    }
  }

  private startMessage(id: string) {
    if (id === this.messageId) return;
    this.messageId = id;
    this.reply = '';
  }

  /** Something else that can have done what a reply claims: a call of this turn, or of the chat before. */
  private canHaveDone(): boolean {
    const { source, messages, mcpInfo } = this.options;
    if (this.calls.some((call) => mayChange(call.tool, call.mcp))) return true;
    // A scheduled run reports on itself. In a chat, "I sent it" can be about an earlier turn.
    return (
      source !== 'task' &&
      source !== 'trigger' &&
      messages.some(
        (message) =>
          message.role === 'assistant' &&
          message.toolCalls?.some(({ function: { name } }) =>
            mayChange(name, mcpInfo(name)),
          ),
      )
    );
  }

  /** The turn is over, one way or another. Later calls do nothing. */
  end() {
    if (this.written || !this.messageId) return;
    this.written = true;
    const lines = [
      ...linesOf(this.calls),
      ...stayedLines(this.calls),
      ...hiddenLines(this.hidden),
      ...waitingLines(this.held),
    ];
    if (!this.canHaveDone())
      for (const claim of claimsIn(this.reply))
        lines.push({ state: 'unproven', text: unprovenText(claim) });
    for (const text of this.notes) lines.push({ state: 'switched', text });
    this.options.store.finish({
      messageId: this.messageId,
      turnId: this.options.turnId,
      threadId: this.options.threadId,
      forInbox: !['chat', 'channel'].includes(this.options.source),
      lines,
    });
  }
}
