// Dots that write to each other. A message goes into a chat of the other Dot, which works there like on any
// hand-off, and its answer comes back as a new message. What two Dots wrote before in the same chat stays
// together, so they can talk. Who may write to whom is decided in one place here, for the tool, for the card
// that asks the owner, and for Try again.
import { defineTool, type ToolDefinition } from '@copilotkit/runtime/v2';
import type { AnyTextAdapter } from '@tanstack/ai';
import { z } from 'zod';
import {
  MESSAGE_DOT,
  MESSAGE_MAX,
  messagePrompt,
} from '../../shared/writing.js';
import { thatCount } from '../../shared/outside-text.js';
import type { Delegation, Dot, TurnSource } from '../../shared/types.js';
import type { ApprovalStore } from '../approval-store.js';
import { intentHash } from '../approvals.js';
import {
  laneState,
  RESEARCH_OFF,
  waitsForTheOwner,
  waitText,
} from '../lane-state.js';
import type { LaneStateDeps } from '../lane-state.js';
import { clip } from '../managing/area.js';
import { answeringWith, askFor, streamOf } from '../scripted-calls.js';
import {
  DELEGATIONS_PER_TURN,
  effectiveDelegates,
  type HandOffCounter,
  type TeamService,
} from '../team-service.js';
import type { Store } from '../store.js';
import { ownerReads } from '../turn-start.js';
import { namedForFullAccess } from './full-access.js';
import type { OtherDots } from './other-dots.js';
import { powersText } from './without-asking.js';

/** How many Dots the prompt names of each kind. */
const NAMED_MAX = 12;
const ROLE_MAX = 60;
const NOT_AGREED = 'Not sent. The owner has not agreed to this message.';
const NEW_CHAT = (name: string) =>
  `This is a new conversation; ${name} does not remember the earlier messages, so repeat what it needs.`;

export const messageInput = z
  .object({
    dot: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe('The Dot: its name (or id).'),
    message: z
      .string()
      .trim()
      .min(1)
      .max(MESSAGE_MAX)
      .describe('What you write to it, with what it needs to know.'),
  })
  .strict();

export interface WritingDeps extends LaneStateDeps {
  store: Pick<Store, 'task' | 'settings' | 'codingSessions'>;
  team: TeamService;
  approvals: Pick<ApprovalStore, 'approvedCall'>;
  dots: Pick<OtherDots, 'powers' | 'morePowers'>;
}

/** The turn in which a Dot can write. */
export interface WritingContext {
  dotId: string;
  threadId: string;
  runId: string;
  source: TurnSource | 'chat';
  ref?: string;
  /** See Delegation.work. */
  work: string;
  /** The other Dots of a group chat, which take turns here instead. */
  mates: readonly Dot[];
  /** True when the turn can make a Dot, which can be written to right away. */
  mayCreate: boolean;
  /** The owner said it in a call, and hears the reply. */
  spoken: boolean;
  /** Shared with the other ways to hand something over. */
  counter: HandOffCounter;
  /** True in a run that keeps what it sends out for the owner to sign. */
  holds: () => boolean;
  /** Throws when the turn was stopped. */
  check: () => void;
}

/** A message that waits for the owner, or that they have agreed to. */
export interface WritingProposal {
  /** False when it goes out without asking. */
  asks: boolean;
  /** What comes after "<Dot> wants to". */
  what: string;
  /** All that the owner agrees to, word for word. */
  exact: string;
  /** The call to make after the yes, with the id in place of the name. */
  args: { dot: string; message: string };
  /** Stands for this message to this Dot with what it may do now. */
  hash: string;
}

const firstLine = (text: string) =>
  clip(text.split('\n').find((line) => line.trim()) ?? '', ROLE_MAX);
const withRole = ({ name, instructions }: Dot) => {
  const role = firstLine(instructions);
  return role ? `${name} (${role})` : name;
};
const listed = (names: string[], separator = ', ') =>
  names.slice(0, NAMED_MAX).join(separator) +
  (names.length > NAMED_MAX ? ` and ${names.length - NAMED_MAX} more` : '');

/** A name as a model writes it: in any case, with an @ before it, or in quotes. */
const plain = (name: string) =>
  name
    .replace(/^[\s@"'“”‘’`«»]+|[\s"'“”‘’`«»]+$/g, '')
    .replace(/\s+/g, ' ')
    .toLowerCase();
const withoutDot = (name: string) => name.replace(/ dot$/, '');

export class Writing {
  constructor(private deps: WritingDeps) {}

  /** Undefined where a Dot cannot reach another one. */
  forTurn(turn: WritingContext): WritingTurn | undefined {
    const { workspace, team, approvals } = this.deps;
    if (
      team.depthOf(turn.threadId) >= team.maxDepth ||
      workspace.rules.get(turn.dotId).hand_off_work === 'never'
    )
      return undefined;
    if (!turn.mayCreate && !this.others(turn).length) return undefined;
    const approved =
      turn.source === 'approval' && turn.ref
        ? approvals.approvedCall(turn.ref)
        : undefined;
    return new WritingTurn(
      this,
      turn,
      approved?.tool === MESSAGE_DOT ? approved : undefined,
    );
  }

  /** The Dots that can be written to from here. */
  others({
    dotId,
    threadId,
    mates,
  }: Pick<WritingContext, 'dotId' | 'threadId' | 'mates'>): Dot[] {
    const { workspace, team } = this.deps;
    const above = team.ancestors(threadId);
    return workspace
      .dots()
      .filter(
        ({ id }) =>
          id !== dotId &&
          !above.includes(id) &&
          !mates.some((mate) => mate.id === id),
      );
  }

  /** True when a Dot may write to another one without a card. */
  isFree(dotId: string, target: Dot): boolean {
    const { workspace } = this.deps;
    if (workspace.rules.get(dotId).hand_off_work === 'ask') return false;
    return (
      workspace.hasFullAccess(dotId) ||
      effectiveDelegates(workspace, dotId).includes(target.id) ||
      (target.createdBy === dotId && !this.more(target, dotId).length)
    );
  }

  /** What the other Dot may do and the one that writes may not. */
  more(target: Dot, dotId: string): string[] {
    const { workspace, dots } = this.deps;
    return workspace.hasFullAccess(dotId)
      ? []
      : dots.morePowers(target, { dotId });
  }

  /** Stands for all that a Dot may do now, exactly: the words for the owner say it more roughly. */
  stampOf(target: Dot): string {
    const { workspace, store, dots } = this.deps;
    const { id } = target;
    return intentHash({
      tool: MESSAGE_DOT,
      args: {
        may: dots.powers(target, true),
        everything: workspace.hasFullAccess(id),
        computer: workspace.computers.permissions(id),
        connectors: workspace.connectors.grantHash(id),
        codes: store.codingSessions.enabled(id),
      },
    });
  }

  /** Another Dot as this one is told about it. */
  named = (dotId: string, dot: Dot): Dot =>
    this.deps.workspace.hasFullAccess(dotId) ? namedForFullAccess(dot) : dot;

  /**
   * True while the owner's yes to an earlier message goes for the next one too: the other Dot may still do
   * the same, and nothing from outside was read here since that could be behind what is written now.
   */
  stillCounts(
    { allowedAs, childThreadId }: Delegation,
    target: Dot,
    threadId: string,
  ): boolean {
    const { workspace } = this.deps;
    const { outsideText } = workspace;
    if (!allowedAs || allowedAs !== this.stampOf(target)) return false;
    // What came back with an answer is known to the Dot that gave it.
    const known = [
      ...outsideText.all(childThreadId),
      ...(target.wroteAfter ?? []),
    ];
    return thatCount(
      outsideText.all(threadId),
      workspace.underFullAccess(target.id, childThreadId),
    ).every(({ kind, name }) =>
      known.some((source) => source.kind === kind && source.name === name),
    );
  }

  /** The last thing between two Dots in a chat. A routine and the like only sees that of its own run. */
  last(
    {
      dotId,
      threadId,
      work,
    }: Pick<WritingContext, 'dotId' | 'threadId' | 'work'>,
    target: Dot,
  ): Delegation | undefined {
    return this.deps.workspace.team.lastBetween(
      threadId,
      dotId,
      target.id,
      ownerReads(work) ? undefined : work,
    );
  }

  /** The chat of the two that goes on, if it is still there. */
  private chatOf(last: Delegation | undefined): string | undefined {
    try {
      return (
        last &&
        this.deps.workspace.requireThread(last.childThreadId, last.childDotId)
          .id
      );
    } catch {
      return undefined;
    }
  }

  send(input: {
    from: Dot;
    target: Dot;
    threadId: string;
    message: string;
    work: string | null;
    batchKey: string | null;
    last: Delegation | undefined;
    allowedAs: string | null;
    holdOutgoing: boolean;
    retryOf?: string;
  }): { row: Delegation; isNew: boolean } {
    const { from, target, message, last, ...rest } = input;
    const childThreadId = this.chatOf(last);
    const row = this.deps.team.handOff({
      ...rest,
      from,
      target,
      brief: message,
      deliverable: '',
      origin: 'message',
      prompt: messagePrompt(from.name, message),
      ...(childThreadId ? { childThreadId } : {}),
    });
    return { row, isNew: !childThreadId };
  }

  /** The owner's Try again: the same words once more, in the same chat. */
  again(row: Delegation, batchKey: string | null): Delegation {
    const { workspace, store } = this.deps;
    const from = workspace.dot(row.parentDotId);
    const target = workspace.dot(row.childDotId);
    if (!from || !target) throw new Error('That Dot no longer exists.');
    // With the rule to ask first, the owner's click is the yes.
    const asks = workspace.rules.get(from.id).hand_off_work === 'ask';
    if (
      !asks &&
      !this.isFree(from.id, target) &&
      !this.stillCounts(row, target, row.parentThreadId)
    )
      throw new Error(
        `Things changed since you agreed to this message. Let ${from.name} ask you again in the chat.`,
      );
    return this.send({
      from,
      target,
      threadId: row.parentThreadId,
      message: row.brief,
      work: row.work,
      batchKey,
      last: row,
      allowedAs: row.allowedAs,
      holdOutgoing: !!store.task(row.taskId)?.holdOutgoing,
      retryOf: row.id,
    }).row;
  }

  /** The Dot that is meant, or why none is. */
  find(wanted: string, turn: WritingContext): Dot | string {
    const { workspace } = this.deps;
    const dots = workspace.dots();
    const byId = dots.find(({ id }) => id === wanted.trim());
    if (byId) return byId;
    const name = plain(wanted);
    const called = (of: (name: string) => string) =>
      dots.filter((dot) => of(plain(dot.name)) === of(name));
    const exact = called((text) => text);
    const found = exact.length ? exact : called(withoutDot);
    if (found.length > 1)
      return `Not sent. ${found.length} Dots have this name. Give the id: ${found.map((dot) => withRole({ ...this.named(turn.dotId, dot), name: dot.id })).join('; ')}.`;
    if (found[0]) return found[0];
    const deleted = workspace
      .deletedDots()
      .find((dot) => dot.id === wanted.trim() || plain(dot.name) === name);
    if (deleted)
      return `Not sent. The owner deleted ${deleted.name}. They can bring it back in Settings under Deleted Dots.`;
    const there = this.others(turn).map((dot) => dot.name);
    return there.length
      ? `Not sent. There is no Dot named ${clip(wanted, 60)}. There are: ${listed(there)}.`
      : `Not sent. There is no Dot named ${clip(wanted, 60)}, and no other one that you can write to.`;
  }

  /** Why a message cannot go out now, and what to do instead; undefined when it can. */
  problem(target: Dot, turn: WritingContext): string | undefined {
    const { workspace, store, team } = this.deps;
    const { dotId, threadId, work } = turn;
    const { name } = target;
    if (target.id === dotId) return 'Not sent. That is you.';
    const above = team.ancestors(threadId);
    if (above.includes(target.id)) {
      const lead = workspace.dot(above[0]!)?.name ?? 'the Dot that asked';
      return target.id === above[0]
        ? `Nothing was sent. You are answering ${lead} already: write it as your reply here.`
        : `Nothing was sent. This work comes from ${name}, by way of ${lead}: write it as your reply here, and ${lead} passes it on.`;
    }
    if (turn.mates.some(({ id }) => id === target.id))
      return `Nothing was sent. ${name} is in this chat. Use hand_to_dot.`;
    if (store.settings().paused)
      return 'Not sent. The owner paused everything. Tell them to resume it.';
    if (!store.settings().researchAllowed) return `Not sent. ${RESEARCH_OFF}`;
    if (target.temporary?.endedAt)
      return `Not sent. ${name} was there for one job, and that is over. Tell the owner: they can keep it.`;
    if (target.paused)
      return `Not sent. ${name} is paused. Tell the owner to resume it.`;
    const last = this.last(turn, target);
    if (last?.status === 'running') {
      const { wait } = laneState(this.deps, last);
      const still = `${name} still works on ${last.origin === 'message' ? 'your last message' : 'what you gave it'}.`;
      return `Not sent. ${wait ? waitText(wait, name) : still}${
        wait && waitsForTheOwner(wait)
          ? ' Tell the owner; its answer comes here after that.'
          : ' Its answer comes here by itself; do not write to it before that.'
      }`;
    }
    if (last?.status === 'stopped' && last.work === work)
      return `Not sent. The owner stopped what you sent to ${name} last. Do not write to it again before they ask for it.`;
    if (
      // The owner's own words and their yes come first.
      !['chat', 'channel', 'approval'].includes(turn.source) &&
      workspace.usage.overBudgetDots().includes(dotId)
    )
      return 'Not sent. You have used your tokens for today. Sum up for the owner what you have.';
    const tooMany = team.tooMany(work);
    if (tooMany) return tooMany;
    return turn.counter.handed >= DELEGATIONS_PER_TURN
      ? `Not sent. You can write to other Dots or hand work over ${DELEGATIONS_PER_TURN} times per turn at most.`
      : undefined;
  }

  /** Why the answer will take longer, or nothing. */
  private delay({ id, name }: Dot): string {
    const { workspace, turns } = this.deps;
    if (workspace.usage.overBudgetDots().includes(id))
      return ` ${name} has used its tokens for today and answers tomorrow.`;
    return turns.running().some(({ dotId }) => dotId === id)
      ? ` ${name} is busy in another chat and reads it after that.`
      : '';
  }

  /** What the Dot reads after its message went out. */
  sent(
    { row, isNew }: { row: Delegation; isNew: boolean },
    target: Dot,
    turn: WritingContext,
    before: Delegation | undefined,
  ) {
    const { workspace, team } = this.deps;
    const { name } = target;
    return {
      started: true as const,
      id: row.id,
      to: name,
      chat: isNew ? ('new' as const) : ('same' as const),
      left: Math.max(0, team.maxMessages - workspace.team.countOf(turn.work)),
      note: `${
        turn.spoken
          ? 'Sent. The answer comes in the chat after the call; say so to the owner.'
          : `Sent to ${name}. Its answer comes here by itself; do not write to it again before that.`
      }${this.delay(target)}${isNew && before ? ` ${NEW_CHAT(name)}` : ''}`,
    };
  }

  /** What a running one waits for, in a sentence; undefined while it goes on. */
  waitsFor(row: Delegation): string | undefined {
    const { wait } = laneState(this.deps, row);
    const name = this.deps.workspace.dot(row.childDotId)?.name ?? 'The Dot';
    return wait ? waitText(wait, name) : undefined;
  }

  dot = (dotId: string) => this.deps.workspace.dot(dotId)!;
  isTeammate = (dotId: string, target: Dot) =>
    effectiveDelegates(this.deps.workspace, dotId).includes(target.id);
  /** The newest thing between the two in this chat, of whatever work. */
  everBetween = ({ dotId, threadId }: WritingContext, target: Dot) =>
    this.deps.workspace.team.lastBetween(threadId, dotId, target.id);
  asksEveryTime = (dotId: string) =>
    this.deps.workspace.rules.get(dotId).hand_off_work === 'ask';
}

/** One turn of a Dot that can write to others. */
export class WritingTurn {
  /** What the owner has agreed to and that was not sent yet. */
  private readonly allowed = new Set<string>();
  private made = false;
  /** The Dots whose role is in front of the model from the start. */
  readonly known: readonly Dot[];
  readonly prompt: string;

  constructor(
    private writing: Writing,
    private turn: WritingContext,
    /** The message that the owner has just agreed to. */
    readonly approved:
      { tool: string; args: Record<string, unknown> } | undefined,
  ) {
    const others = writing.others(turn);
    const free = others.filter((dot) => this.mayWrite(dot));
    const ask = others.filter((dot) => !free.includes(dot));
    const named = free.map((dot) => writing.named(turn.dotId, dot));
    this.known = named.slice(0, NAMED_MAX);
    const teammates = free.filter((dot) => writing.isTeammate(turn.dotId, dot));
    const givesWork = (
      writing.asksEveryTime(turn.dotId) ? ask : teammates
    ).filter((dot) => writing.isTeammate(turn.dotId, dot));
    this.prompt = [
      ...(free.length
        ? [
            `You can write to these Dots with ${MESSAGE_DOT}: ${listed(named.map(withRole), '; ')}.`,
          ]
        : []),
      ...(ask.length
        ? [
            `${free.length ? 'To these' : `You can write to these Dots with ${MESSAGE_DOT}`} after the owner agrees: ${listed(ask.map(({ name }) => name))}.`,
          ]
        : []),
      ...(turn.mayCreate && !others.length
        ? [
            `A Dot that you make can be written to with ${MESSAGE_DOT} right away.`,
          ]
        : []),
      ...(givesWork.length
        ? [
            `A bigger piece of work with one result goes to ${givesWork.length === free.length && !ask.length ? 'them' : listed(givesWork.map(({ name }) => name))} with delegate_to_dot, with a clear brief and what to deliver.`,
          ]
        : []),
      "Writing a Dot's name in your reply does not reach it.",
    ].join(' ');
  }

  /** No card is needed for this Dot now. */
  private mayWrite(target: Dot): boolean {
    const { writing, turn } = this;
    if (writing.isFree(turn.dotId, target)) return true;
    if (writing.asksEveryTime(turn.dotId)) return false;
    const last = writing.last(turn, target);
    return !!last && writing.stillCounts(last, target, turn.threadId);
  }

  /** The message as it would go out; undefined when it cannot, which the tool says itself. */
  propose(args: Record<string, unknown>): WritingProposal | undefined {
    const input = messageInput.safeParse(args);
    if (!input.success) return undefined;
    const { writing, turn } = this;
    const target = writing.find(input.data.dot, turn);
    if (typeof target === 'string' || writing.problem(target, turn))
      return undefined;
    const { message } = input.data;
    const from = writing.dot(turn.dotId);
    const more = writing.more(target, from.id);
    return {
      asks: !this.mayWrite(target),
      what: `write to ${target.name}`,
      exact: [
        message,
        ...(more.length
          ? [
              `${target.name} may do more than ${from.name}: ${powersText(more)}.`,
            ]
          : []),
        ...(writing.asksEveryTime(from.id)
          ? []
          : [
              `After your yes it can go on writing to ${target.name} in this chat without asking.`,
            ]),
      ].join('\n\n'),
      args: { dot: target.id, message },
      hash: this.hashOf(target, message),
    };
  }

  /** The owner has agreed to exactly this. */
  allow({ hash }: WritingProposal) {
    this.allowed.add(hash);
  }

  tool(): ToolDefinition {
    return defineTool({
      name: MESSAGE_DOT,
      description:
        'Write to another Dot and get its answer. Use it to ask, answer or follow up. It remembers what you two wrote before in this chat, but does not see this chat, so give it what it needs. Its answer comes here as a new message. After sending, tell the owner in one line and end your reply.',
      parameters: messageInput,
      execute: async ({ dot, message }) => {
        this.turn.check();
        try {
          return this.send(dot, message);
        } catch (error) {
          return {
            started: false as const,
            error: error instanceof Error ? error.message : 'Not sent.',
          };
        }
      },
    }) as ToolDefinition;
  }

  /** The Dot's model, which is asked only once the message that the owner agreed to is out. */
  adapter<Adapter extends AnyTextAdapter>(model: Adapter): Adapter {
    const { approved } = this;
    if (!approved) return model;
    return answeringWith(model, (options) => {
      if (this.made) return model.chatStream(options);
      this.made = true;
      return streamOf(askFor([approved], options));
    });
  }

  private hashOf = (target: Dot, message: string) =>
    intentHash({
      tool: MESSAGE_DOT,
      args: {
        dot: target.id,
        message,
        may: this.writing.stampOf(target),
      },
    });

  private send(wanted: string, message: string) {
    const { writing, turn } = this;
    const target = writing.find(wanted, turn);
    if (typeof target === 'string') throw new Error(target);
    const problem = writing.problem(target, turn);
    if (problem) throw new Error(problem);
    const last = writing.last(turn, target);
    const before = writing.everBetween(turn, target);
    const isFree = writing.isFree(turn.dotId, target);
    const agreed = this.allowed.delete(this.hashOf(target, message));
    // The gate comes first; without its word nothing goes to a stranger, whatever called this.
    if (!agreed && !this.mayWrite(target)) throw new Error(NOT_AGREED);
    const sent = writing.send({
      from: writing.dot(turn.dotId),
      target,
      threadId: turn.threadId,
      message,
      work: turn.work,
      batchKey: `${turn.threadId}:${turn.runId}`,
      last,
      // With the rule to ask first, one yes is for one message.
      allowedAs:
        isFree || writing.asksEveryTime(turn.dotId)
          ? null
          : writing.stampOf(target),
      holdOutgoing: turn.holds(),
    });
    turn.counter.handed++;
    return writing.sent(sent, target, turn, before);
  }
}
