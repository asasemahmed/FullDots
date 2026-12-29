// Teams of Dots: a Dot hands a brief to a teammate, the teammate works on it in a new conversation of
// its own (a background task, with its own model, permissions, approvals and budget), and the result
// comes back to the original conversation as a resume turn.
import { randomUUID } from 'node:crypto';
import { defineTool } from '@copilotkit/runtime/v2';
import { z } from 'zod';
import type {
  Delegation,
  DelegationOrigin,
  Dot,
  TurnSource,
} from '../shared/types.js';
import {
  deriveTitle,
  MAX_CONVERSATION_TITLE_LENGTH,
} from '../shared/conversation-title.js';
import { readableAttachments } from '../shared/attachments.js';
import type { Store } from './store.js';
import { RESEARCH_OFF } from './lane-state.js';
import type { WorkspaceStore } from './workspace.js';
import type { NewResumeMarker, ResumeMarker } from './resume-store.js';
import type { ResumeBatches } from './resume-queue.js';
import { siteName } from './site-name.js';

/** Hand-offs per turn, so one turn cannot fan out without bound. */
export const DELEGATIONS_PER_TURN = 3;

/** Hand-offs one turn made so far: delegate_to_dot and hand_to_dot share it. */
export interface HandOffCounter {
  handed: number;
}

export interface TeamServiceDeps {
  workspace: WorkspaceStore;
  store: Store;
  /** = resumes.enqueue */
  resume: (marker: NewResumeMarker) => void;
  /** How many hand-offs may chain (A to B to C is 2). Default 2. */
  maxDepth?: number;
  /** TEAM_MESSAGES_MAX: messages and hand-offs that belong to one thing the owner asked for. */
  maxMessages?: number;
  /** What the Dot said last in a conversation, for work that ends without one more turn. */
  lastReply?: (delegation: Delegation) => string;
  /** True while a conversation waits for the owner. */
  waitsForOwner?: (threadId: string) => boolean;
  /** True while a turn runs in a conversation. */
  isWorking?: (threadId: string) => boolean;
}

export const DEFAULT_MESSAGES_MAX = 20;
const NO_ANSWER = 'It ended without an answer.';
const NO_WORD = 'The owner did not answer.';

const firstLine = (text: string) =>
  text
    .split('\n')
    .find((line) => line.trim())
    ?.trim()
    .slice(0, 120) ?? '';

/**
 * The Dots a Dot may hand work to: the ones the owner ticked for it (dot_teams) plus the members of
 * the active named teams it leads; with Full access, all the others. Computed on every call, never stored;
 * members of a team gain nothing towards each other.
 */
export function effectiveDelegates(
  workspace: Pick<
    WorkspaceStore,
    'team' | 'teams' | 'isDeleted' | 'hasFullAccess' | 'dots'
  >,
  dotId: string,
): string[] {
  if (workspace.hasFullAccess(dotId))
    return workspace
      .dots()
      .map(({ id }) => id)
      .filter((id) => id !== dotId);
  return [
    ...new Set([
      ...workspace.team.delegates(dotId),
      ...workspace.teams.impliedDelegates(dotId).keys(),
    ]),
  ].filter((id) => id !== dotId && !workspace.isDeleted(id));
}

/** The key that groups a team run's steps and its one result marker (see Delegation.batchKey). */
export const teamBatchKey = (runId: string) => `team:${runId}`;

export class TeamService {
  readonly maxDepth: number;
  readonly maxMessages: number;
  /**
   * Set by the team run service: a finished step of a team run goes to it instead of reporting to
   * its lead on its own. Returns true when it took the delegation.
   */
  private runHook?: (delegation: Delegation) => boolean;
  constructor(private deps: TeamServiceDeps) {
    this.maxDepth = deps.maxDepth ?? 2;
    this.maxMessages = deps.maxMessages ?? DEFAULT_MESSAGES_MAX;
  }

  setRunHook(hook: (delegation: Delegation) => boolean) {
    this.runHook = hook;
  }

  /** The owner stopped a hand-off: a team run's step moves its run on (the next step, the review). */
  stopped(delegation: Delegation) {
    this.runHook?.(delegation);
  }

  get(id: string): Delegation | undefined {
    return this.deps.workspace.team.get(id);
  }

  /** The child conversation's title: "Lead → Member: first line of the brief". */
  static title(lead: string, member: string, brief: string): string {
    const head = `${lead} → ${member}: `;
    const room = Math.max(
      20,
      Math.min(60, MAX_CONVERSATION_TITLE_LENGTH - head.length),
    );
    return `${head}${deriveTitle(brief, 'Handed-over work', room)}`.slice(
      0,
      MAX_CONVERSATION_TITLE_LENGTH,
    );
  }

  /** The Dots this Dot may hand work to. */
  teammates(dotId: string): Dot[] {
    const { workspace } = this.deps;
    return effectiveDelegates(workspace, dotId)
      .map((id) => workspace.dot(id))
      .filter((dot): dot is Dot => !!dot);
  }

  /** 0 for an ordinary conversation, 1 for one created by a hand-off, and so on. */
  depthOf(threadId: string): number {
    return this.deps.workspace.team.byChildThread(threadId)?.depth ?? 0;
  }

  /** The Dots above this conversation in its chain of hand-offs, the nearest first. */
  ancestors(threadId: string): string[] {
    return this.deps.workspace.team.ancestors(threadId);
  }

  /** Whether a turn in this conversation may hand work on at all. */
  canDelegate(dotId: string, threadId: string): boolean {
    return (
      this.teammates(dotId).length > 0 && this.depthOf(threadId) < this.maxDepth
    );
  }

  /** Why nothing more goes to another Dot before the owner has said something; undefined while it may. */
  tooMany(work: string | undefined): string | undefined {
    return work && this.deps.workspace.team.countOf(work) >= this.maxMessages
      ? `Not sent. You wrote ${this.maxMessages} messages without the owner. Sum up for the owner and ask how to go on.`
      : undefined;
  }

  delegate(input: {
    fromDotId: string;
    threadId: string;
    to: string;
    brief: string;
    deliverable: string;
    /** The run of the turn that hands the work over; its hand-offs report back together. */
    runId?: string;
    /** In place of the key `runId` makes (the owner's Try again joins a batch still running). */
    batchKey?: string | null;
    /** The hand-off this one tries again. */
    retryOf?: string;
    /** See Delegation.work. */
    work?: string;
    holdOutgoing?: boolean;
  }): Delegation {
    const { workspace, store } = this.deps;
    const from = workspace.dot(input.fromDotId);
    if (!from) throw new Error('Dot not found.');
    // The owner's own Try again is never too much.
    const tooMany = !input.retryOf && this.tooMany(input.work);
    if (tooMany) throw new Error(tooMany);
    if (!store.settings().researchAllowed)
      throw new Error(`Not handed over. ${RESEARCH_OFF}`);
    const team = this.teammates(from.id);
    const wanted = input.to.trim().toLowerCase();
    const target = team.find(
      (dot) => dot.id === input.to || dot.name.toLowerCase() === wanted,
    );
    if (!target)
      throw new Error(
        team.length
          ? `${input.to} is not on your team. You can hand work to: ${team.map((dot) => dot.name).join(', ')}.`
          : 'You have no teammates to hand work to.',
      );
    // The owner's own Try again is what they ask for.
    const last =
      input.work && !input.retryOf
        ? workspace.team.lastBetween(
            input.threadId,
            from.id,
            target.id,
            input.work,
          )
        : undefined;
    if (last?.status === 'stopped')
      throw new Error(
        `Not handed over. The owner stopped what you gave ${target.name} last. Do not give it work again before they ask for it.`,
      );
    return this.handOff({
      from,
      target,
      threadId: input.threadId,
      brief: input.brief,
      deliverable: input.deliverable,
      batchKey:
        input.batchKey !== undefined
          ? input.batchKey
          : input.runId
            ? `${input.threadId}:${input.runId}`
            : null,
      origin: 'dot',
      ...(input.retryOf ? { retryOf: input.retryOf } : {}),
      ...(input.work ? { work: input.work } : {}),
      ...(input.holdOutgoing ? { holdOutgoing: true } : {}),
    });
  }

  /**
   * Starts one hand-off or message: a conversation of the target, new or gone on with, a delegation task in
   * it, and the delegation row. The depth limit and the loop check apply to every origin; the caller has
   * already checked that `from` may hand work to `target`.
   */
  handOff(input: {
    from: Dot;
    target: Dot;
    threadId: string;
    brief: string;
    deliverable: string;
    batchKey: string | null;
    origin: DelegationOrigin;
    /** Replaces "<Lead> handed you this work." (the owner's own message to a team says so). */
    intro?: string;
    /** Context after the brief, such as the previous step's result in a step-by-step run. */
    context?: string;
    /** The hand-off this one tries again (the owner's Try again on a lane). */
    retryOf?: string;
    /** The whole text for the target, in place of the brief with what to deliver. */
    prompt?: string;
    /** Goes on in this conversation of the target instead of a new one. */
    childThreadId?: string;
    /** See Delegation. */
    work?: string | null;
    allowedAs?: string | null;
    /** What the target sends out waits for the owner's signature, as it does for the one that asks. */
    holdOutgoing?: boolean;
  }): Delegation {
    const { workspace, store } = this.deps;
    const { from, target } = input;
    const depth = this.depthOf(input.threadId) + 1;
    if (depth > this.maxDepth)
      throw new Error(
        `Hand-offs can only go ${this.maxDepth} levels deep. Do this part yourself.`,
      );
    if (
      target.id === from.id ||
      this.ancestors(input.threadId).includes(target.id)
    )
      throw new Error(
        `${target.name} already handed this work down; handing it back would loop. Do it yourself or report back.`,
      );
    if (input.childThreadId && workspace.team.runningIn(input.childThreadId))
      throw new Error(`${target.name} still works on your last message.`);
    const child = input.childThreadId
      ? workspace.requireThread(input.childThreadId, target.id)
      : workspace.bindThread(
          randomUUID(),
          target.id,
          TeamService.title(from.name, target.name, input.brief),
        );
    // The brief can hold what this chat read outside, and the result what the teammate read.
    workspace.outsideText.carry(input.threadId, child.id);
    workspace.outsideText.wasRead(child.id, from.wroteAfter ?? []);
    const intro = input.intro ?? `${from.name} handed you this work.`;
    const context = input.context ? `\n\n${input.context}` : '';
    const prompt =
      input.prompt ??
      `${intro}\n\nBrief: ${input.brief}${context}\n\nWhat to deliver: ${input.deliverable}\n\nDo the work, then reply with the deliverable only: no preamble, no plan, no "I am ready", no notes about what you are about to do. Your final reply goes to ${from.name} exactly as you write it.`;
    const task = store.createTask(prompt, {
      kind: 'delegation',
      ...(input.holdOutgoing ? { holdOutgoing: true } : {}),
    });
    workspace.bindTask(task.id, child.id);
    return workspace.team.create({
      parentThreadId: input.threadId,
      parentDotId: from.id,
      childThreadId: child.id,
      childDotId: target.id,
      taskId: task.id,
      depth,
      brief: input.brief,
      deliverable: input.deliverable,
      batchKey: input.batchKey,
      origin: input.origin,
      work: input.work ?? null,
      allowedAs: input.allowedAs ?? null,
      ...(input.retryOf ? { retryOf: input.retryOf } : {}),
    });
  }

  /** A turn started: a delegation turn in a hand-off's conversation is the teammate starting. */
  started(threadId: string, source: TurnSource | 'chat') {
    if (source !== 'delegation') return;
    const delegation = this.deps.workspace.team.runningIn(threadId);
    if (delegation?.startedAt === null)
      this.deps.workspace.team.markStarted(delegation.id);
  }

  /** How the resume queue delivers the results of one turn's hand-offs together. */
  batches(windowMs: number): ResumeBatches {
    const { team } = this.deps.workspace;
    const of = (markers: ResumeMarker[]) =>
      markers
        .filter((marker) => marker.kind === 'delegation')
        .map((marker) => team.get(marker.refId))
        .filter((delegation): delegation is Delegation => !!delegation);
    return {
      windowMs,
      settled: (batchKey) =>
        team
          .inBatch(batchKey)
          .every((delegation) => delegation.status !== 'running'),
      prompt: (markers) => {
        const results = of(markers);
        return (
          this.batchPrompt([...results, ...this.stoppedWith(results)]) +
          this.stillOpen(markers)
        );
      },
      single: (marker) => {
        const [result] = of([marker]);
        const stopped = result ? this.stoppedWith([result]) : [];
        return (
          (stopped.length
            ? this.batchPrompt([result!, ...stopped])
            : result?.origin === 'message'
              ? this.answerPrompt(result)
              : marker.prompt) + this.stillOpen([marker])
        );
      },
      delivered: (markers, now) =>
        team.markDelivered(
          [
            ...of(markers).map((delegation) => delegation.id),
            // A team run's one result marker delivers every step of the run.
            ...markers
              .filter((marker) => marker.batchKey?.startsWith('team:'))
              .flatMap((marker) =>
                team.inBatch(marker.batchKey!).map((item) => item.id),
              ),
          ],
          now,
        ),
    };
  }

  /** What the owner stopped among the work of the same turn: the Dot that asked hears it will not come. */
  private stoppedWith(results: Delegation[]): Delegation[] {
    const { team } = this.deps.workspace;
    return [...new Set(results.map(({ batchKey }) => batchKey))].flatMap(
      (key) =>
        key
          ? team.inBatch(key).filter(({ status }) => status === 'stopped')
          : [],
    );
  }

  /** One line with the others that still have to answer in this chat; nothing when these are the last. */
  private stillOpen(markers: ResumeMarker[]): string {
    const { threadId, dotId } = markers[0]!;
    const names = [
      ...new Set(
        this.openFrom(
          threadId,
          markers.map(({ refId }) => refId),
        )
          // The answers to the owner's own message to a team do not come to this Dot.
          .filter((row) => row.parentDotId === dotId && row.origin !== 'owner')
          .map((row) => this.nameOf(row.childDotId)),
      ),
    ];
    if (!names.length) return '';
    return names.length === 1
      ? `\n\nStill working: ${names[0]}. Its answer comes here by itself; do not ask it again. Do not give the final answer yet unless you can do without it.`
      : `\n\nStill working: ${names.join(', ')}. Their answers come here by themselves; do not ask them again. Do not give the final answer yet unless you can do without them.`;
  }

  /** What was asked for from a chat and has not come back to it, without the results named in `except`. */
  private openFrom(threadId: string, except: readonly string[] = []) {
    const { team, resumes } = this.deps.workspace;
    const waiting = new Set(
      resumes
        .all()
        .filter(
          (marker) =>
            marker.kind === 'delegation' && marker.threadId === threadId,
        )
        .map(({ refId }) => refId),
    );
    return team
      .forParent(threadId)
      .filter(
        ({ id, status }) =>
          !except.includes(id) && (status === 'running' || waiting.has(id)),
      );
  }

  /** The Dots that a chat still waits for. */
  openNames(threadId: string): string[] {
    return [
      ...new Set(
        this.openFrom(threadId).map(({ childDotId }) =>
          this.nameOf(childDotId),
        ),
      ),
    ];
  }

  /** True while an answer is still to come to this chat, also one that waits to be read there. */
  isOpen(threadId: string): boolean {
    const { team, resumes } = this.deps.workspace;
    return (
      team.forParent(threadId).some(({ status }) => status === 'running') ||
      resumes
        .all()
        .some(
          (marker) =>
            marker.kind === 'delegation' && marker.threadId === threadId,
        )
    );
  }

  private nameOf(dotId: string): string {
    const { workspace } = this.deps;
    // Why a Dot that was deleted did not answer is read after it is gone.
    const dot =
      workspace.dot(dotId) ??
      workspace.deletedDots().find(({ id }) => id === dotId);
    return dot?.name ?? 'Your teammate';
  }

  /** One message with every result of a batch, a section per teammate. */
  batchPrompt(delegations: Delegation[]): string {
    const sections = delegations.map((delegation) => {
      const { childDotId, brief, origin, result, status } = delegation;
      const name = this.nameOf(childDotId);
      const isMessage = origin === 'message';
      const asked = `${isMessage ? 'You wrote' : 'Brief'}: ${readableAttachments(brief)}`;
      if (status === 'done')
        return `## ${name}: ${isMessage ? 'answered' : 'done'}\n\n${asked}\n\n${isMessage ? 'Answer' : 'Result'}:\n${result ?? ''}`;
      return status === 'stopped'
        ? `## ${name}: stopped by the owner\n\n${asked}`
        : `## ${name}: could not ${isMessage ? 'answer' : 'finish'}\n\n${asked}\n\nWhat went wrong: ${(result ?? 'unknown error').slice(0, 300)}`;
    });
    const failed = delegations.some(({ status }) => status === 'failed');
    const stopped = delegations.some(({ status }) => status === 'stopped');
    const messages = delegations.some(({ origin }) => origin === 'message');
    const last = `${failed ? ` For the ${messages ? 'part' : 'work'} that could not be finished, do it yourself or tell the owner.` : ''}${stopped ? ' Do not redo the work the owner stopped unless they ask.' : ''}`;
    return messages
      ? `The other Dots answered (${delegations.length} results).\n\n${sections.join('\n\n')}\n\nUse this together. ${this.goOn(delegations[0]!, 'one of them')}${last}`
      : `Your teammates finished the work you handed over (${delegations.length} results).\n\n${sections.join('\n\n')}\n\nContinue from here: use the results together and tell the owner what they mean for their request.${last}`;
  }

  /** What the Dot that wrote does with an answer: write again, ask, or bring it to an end. */
  private goOn({ parentThreadId }: Delegation, name: string): string {
    const above = this.deps.workspace.team.runningIn(parentThreadId);
    if (!above)
      return `If ${name} asks you something, or you need more for the owner's request, write again with message_dot; it remembers this conversation. If it asks for something only the owner knows, ask the owner. When you have what you need, give the owner the final answer.`;
    const lead = this.nameOf(above.parentDotId);
    return `If ${name} asks you something, or you need more for what ${lead} asked, write again with message_dot; it remembers this conversation. If it asks for something that ${lead} can know, ask that in your reply. When you have what you need, reply with the final answer for ${lead}.`;
  }

  /** What the Dot that wrote a message gets back. */
  private answerPrompt(delegation: Delegation): string {
    const { childDotId, brief, result, status } = delegation;
    const name = this.nameOf(childDotId);
    const wrote = `You wrote: ${readableAttachments(brief)}`;
    return status === 'done'
      ? `${name} answered.\n\n${wrote}\n\nAnswer:\n${result ?? ''}\n\n${this.goOn(delegation, name)}`
      : `${name} could not answer (${(result ?? 'unknown error').slice(0, 300)}).\n\n${wrote}\n\nYou can write to it once more, do it yourself, or tell the owner.`;
  }

  private resultPrompt(delegation: Delegation, text: string): string {
    if (delegation.origin === 'message') return this.answerPrompt(delegation);
    const name = this.nameOf(delegation.childDotId);
    const brief = `Brief: ${readableAttachments(delegation.brief)}`;
    return delegation.status === 'done'
      ? `${name} finished the work you handed over.\n\n${brief}\n\nResult:\n${text}\n\nContinue from here: use the result and tell the owner what it means for their request.`
      : `${name} could not finish the work you handed over (${text.slice(0, 300)}).\n\n${brief}\n\nDecide what to do next: do it yourself, or tell the owner.`;
  }

  /** Writes down how it ended and what the Dot that asked is told, both or neither. */
  private end(
    { id, childThreadId, childDotId, parentThreadId, origin }: Delegation,
    status: 'done' | 'failed',
    text: string,
  ) {
    const { workspace } = this.deps;
    const finish = () => {
      workspace.team.finish(id, status, text);
      // What the other Dot has read is in its answer, also when that says why there is none.
      workspace.outsideText.carry(childThreadId, parentThreadId);
      const { wroteAfter, agentEndpoint } = workspace.dot(childDotId) ?? {};
      workspace.outsideText.wasRead(parentThreadId, [
        ...(wroteAfter ?? []),
        // Nobody can tell from here what an agent of the owner has read.
        ...(agentEndpoint
          ? [{ kind: 'website' as const, name: siteName(agentEndpoint) }]
          : []),
      ]);
      return workspace.team.get(id)!;
    };
    const report = (delegation: Delegation) =>
      this.deps.resume({
        kind: 'delegation',
        refId: delegation.id,
        threadId: delegation.parentThreadId,
        dotId: delegation.parentDotId,
        prompt: this.resultPrompt(delegation, text),
        source: 'delegation',
        // Null (a hand-off made outside a run) goes back on its own.
        batchKey: delegation.batchKey,
      });
    // The step of a team run moves its run on, which has transactions of its own.
    if (origin === 'team' || origin === 'owner') {
      const delegation = finish();
      if (!this.runHook?.(delegation)) report(delegation);
    } else workspace.transaction(() => report(finish()));
  }

  /** The teammate finished: record the result and give it to the Dot that asked. */
  completed(taskId: string, text: string) {
    const delegation = this.deps.workspace.team.byTask(taskId);
    if (delegation?.status === 'running') this.end(delegation, 'done', text);
  }

  /** The teammate's run failed: tell the Dot that asked, so it can decide what to do. */
  failed(taskId: string, error: string) {
    const delegation = this.deps.workspace.team.byTask(taskId);
    if (delegation?.status === 'running') this.end(delegation, 'failed', error);
  }

  /**
   * The teammate's own run is over. Its reply is the result, unless it stopped to wait for the owner, or for
   * a Dot it wrote to itself: then the turn that comes after that answer has the result.
   */
  answered(taskId: string, text: string, waiting: boolean) {
    const delegation = this.deps.workspace.team.byTask(taskId);
    if (delegation && !waiting && !this.isOpen(delegation.childThreadId))
      this.completed(taskId, text);
  }

  /**
   * A resume turn ran in a teammate's chat that had stopped to wait for the owner (an approval, a
   * takeover, a question) or for another Dot. Its reply is the result, unless it waits again.
   */
  resumed(threadId: string, text: string, waiting: boolean) {
    const delegation = this.deps.workspace.team.runningIn(threadId);
    // Its own task is still to run (or running): that run reports.
    if (delegation && !this.runsLater(delegation))
      this.answered(delegation.taskId, text, waiting);
  }

  private runsLater({ taskId }: Delegation): boolean {
    const status = this.deps.store.task(taskId)?.status;
    return status === 'queued' || status === 'running';
  }

  /**
   * Ends the work of a chat that nothing will move on any more: the owner stopped the last Dot it waited
   * for, nobody answered a card in time, or FullDots stopped at a bad moment. `why` says that it failed;
   * without it, what the Dot said last is the result.
   */
  settle(threadId: string, why?: string) {
    const { workspace, store, waitsForOwner, isWorking, lastReply } = this.deps;
    const delegation = workspace.team.runningIn(threadId);
    if (!delegation || this.runsLater(delegation)) return;
    if (store.task(delegation.taskId)?.status === 'paused') return;
    if (isWorking?.(threadId) || waitsForOwner?.(threadId)) return;
    if (this.isOpen(threadId)) return;
    if (workspace.resumes.all().some((marker) => marker.threadId === threadId))
      return;
    const [asked] = workspace.approvals.list({ threadId, limit: 1 });
    const unanswered =
      asked &&
      asked.decidedAt === null &&
      asked.createdAt >= delegation.createdAt &&
      (asked.status === 'expired' || asked.expiresAt <= Date.now());
    const problem = why ?? (unanswered ? NO_WORD : undefined);
    if (problem) this.failed(delegation.taskId, problem);
    else
      this.completed(delegation.taskId, lastReply?.(delegation) || NO_ANSWER);
  }

  /** What `settle` does, for all the work there is. */
  settleAll() {
    for (const { childThreadId } of this.deps.workspace.team.running())
      this.settle(childThreadId);
  }

  /**
   * A task changed. A hand-off normally ends in the teammate's own turn; when its task ends in
   * another way (the owner cancelled it, a restart cut it off, it could not start), nothing else
   * would ever tell the Dot that asked, and a team run would wait for this step forever.
   */
  taskEnded(taskId: string) {
    const delegation = this.deps.workspace.team.byTask(taskId);
    if (delegation?.status !== 'running') return;
    const task = this.deps.store.task(taskId);
    // The rest of it says what the owner should do with the task.
    const [cutOff] = task?.error?.split(/(?<=\.)\s/) ?? [];
    const reason = !task
      ? 'Its task no longer exists.'
      : task.status === 'cancelled'
        ? 'The owner cancelled this work.'
        : task.status === 'interrupted'
          ? cutOff ||
            'It was interrupted before it finished, for example by a restart.'
          : task.status === 'failed'
            ? (task.error ?? 'The run failed.')
            : undefined;
    if (reason) this.failed(taskId, reason);
  }

  /** After a restart: ends the hand-offs whose task or conversation ended while nobody looked. */
  recover() {
    const { workspace } = this.deps;
    for (const delegation of workspace.team.running()) {
      this.taskEnded(delegation.taskId);
      if (!workspace.taskThread(delegation.taskId))
        this.chatDeleted(delegation.childThreadId);
    }
    this.settleAll();
  }

  /** The teammate's conversation is deleted: its work ends, and the Dot that asked is told. */
  chatDeleted(
    threadId: string,
    why = 'The owner deleted the conversation it was working in.',
  ) {
    const delegation = this.deps.workspace.team.runningIn(threadId);
    if (!delegation) return;
    this.failed(delegation.taskId, why);
    this.deps.store.action(delegation.taskId, 'cancel');
  }

  /**
   * Cancels the hand-offs still running from a conversation (when it is deleted), and what those
   * handed on. Each is marked first, so its cancelled task reports to nobody.
   */
  cancelFrom(
    threadId: string,
    why = 'Cancelled: the conversation that asked for it was deleted.',
  ) {
    for (const delegation of this.deps.workspace.team.forParent(threadId))
      if (delegation.status === 'running') {
        this.deps.workspace.team.finish(delegation.id, 'failed', why);
        this.deps.store.action(delegation.taskId, 'cancel');
        this.cancelFrom(delegation.childThreadId, why);
      }
  }

  /**
   * What a Dot has running with the others that it can no longer hand work to. What the owner has agreed to
   * is not part of it, and neither is a message to a Dot that it made.
   */
  outOfReach(dotId: string): Delegation[] {
    const { workspace } = this.deps;
    const reach = effectiveDelegates(workspace, dotId);
    return workspace.team
      .running()
      .filter(
        (delegation) =>
          delegation.parentDotId === dotId &&
          !reach.includes(delegation.childDotId) &&
          (delegation.origin === 'dot' ||
            (delegation.origin === 'message' &&
              !delegation.allowedAs &&
              workspace.dot(delegation.childDotId)?.createdBy !== dotId)),
      );
  }
}

export const delegateInput = z
  .object({
    dot: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .describe('The teammate: its name (or id).'),
    brief: z
      .string()
      .trim()
      .min(10)
      .max(4000)
      .describe(
        'What the teammate should do, with the context it needs. It does not see this conversation.',
      ),
    deliverable: z
      .string()
      .trim()
      .min(3)
      .max(1000)
      .describe(
        'What it should hand back, for example "a 5-bullet summary with sources".',
      ),
  })
  .strict();

/** The tools a Dot gets when it has teammates: hand work over, and check on it. */
export function teamTools(
  team: TeamService,
  context: {
    dotId: string;
    threadId: string;
    runId?: string;
    counter?: HandOffCounter;
    /** See Delegation.work. */
    work?: string;
    /** True in a run that keeps what it sends out for the owner to sign. */
    holds?: () => boolean;
    waitsFor?: (delegation: Delegation) => string | undefined;
  },
) {
  const counter = context.counter ?? { handed: 0 };
  return [
    defineTool({
      name: 'delegate_to_dot',
      description:
        'Hand a bigger piece of work with one result to a teammate Dot; to talk, ask or follow up, use message_dot if you have it. The teammate works in its own conversation with its own tools, and its result comes back to this conversation as a new message. After handing work over, tell the owner and end your turn instead of waiting.',
      parameters: delegateInput,
      execute: async ({ dot, brief, deliverable }) => {
        if (counter.handed >= DELEGATIONS_PER_TURN)
          return {
            started: false,
            error: `You can hand over at most ${DELEGATIONS_PER_TURN} pieces of work per turn.`,
          };
        try {
          const delegation = team.delegate({
            fromDotId: context.dotId,
            threadId: context.threadId,
            to: dot,
            brief,
            deliverable,
            ...(context.runId ? { runId: context.runId } : {}),
            ...(context.work ? { work: context.work } : {}),
            holdOutgoing: !!context.holds?.(),
          });
          counter.handed++;
          return {
            started: true,
            id: delegation.id,
            note: 'Handed over. The result will arrive in this conversation as a new message.',
          };
        } catch (error) {
          return {
            started: false,
            error:
              error instanceof Error ? error.message : 'Could not hand over.',
          };
        }
      },
    }),
    checkDelegationTool(team, context),
  ];
}

/** Looks after work or a message that another Dot got from this chat. */
export function checkDelegationTool(
  team: TeamService,
  context: {
    threadId: string;
    /** What a running one waits for, in a sentence. */
    waitsFor?: (delegation: Delegation) => string | undefined;
  },
) {
  return defineTool({
    name: 'check_delegation',
    description:
      'Check on work handed to a teammate, or on a message to another Dot: running (with what it waits for), done (with its result) or failed. The result comes here by itself, so use this only when the owner asks.',
    parameters: z.object({ id: z.string().min(1).max(100) }).strict(),
    execute: async ({ id }) => {
      const delegation = team.get(id);
      if (!delegation || delegation.parentThreadId !== context.threadId)
        return { error: 'No hand-off with that id in this conversation.' };
      const waitsFor =
        delegation.status === 'running'
          ? context.waitsFor?.(delegation)
          : undefined;
      return {
        status: delegation.status,
        ...(waitsFor ? { waitsFor } : {}),
        ...(delegation.result ? { result: delegation.result } : {}),
      };
    },
  });
}
/** With Full access every Dot is a teammate, and this text is in front of the model in every turn. */
const NAMED_TEAMMATES = 12;

/** What a Dot with teammates is told. */
export function teamPrompt(teammates: Dot[]): string {
  const more = teammates.length - NAMED_TEAMMATES;
  const list = [
    ...teammates.slice(0, NAMED_TEAMMATES).map((dot) => {
      const role = firstLine(dot.instructions).slice(0, 80);
      return role ? `${dot.name} (${role})` : dot.name;
    }),
    ...(more > 0 ? [`and ${more} more`] : []),
  ].join('; ');
  return `You can hand work to teammate Dots: ${list}. Use delegate_to_dot with a clear, self-contained brief and the deliverable you need when a teammate's role fits part of the task better. Their result comes back here as a new message.`;
}
