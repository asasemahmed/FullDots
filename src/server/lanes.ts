// Work lanes (P3): the progress of every hand-off a conversation made, for the lanes drawn in that
// chat, and the owner's Stop and Try again on them. Progress is read from what already exists: the
// delegation row, its task, the turn registry, approvals, handoffs, questions, budgets, and the
// teammate's runs (stored ones incrementally, the running one from memory).
import { EventType, type BaseEvent } from '@ag-ui/client';
import { previewLines, type LaneProgress } from '../shared/lanes.js';
import { readableAttachments } from '../shared/attachments.js';
import type { Delegation } from '../shared/types.js';
import { digest, laneState } from './lane-state.js';
import type { SqliteAgentRunner } from './sqlite-runner.js';
import type { Store } from './store.js';
import type { TeamService } from './team-service.js';
import type { TurnRegistry } from './turn-registry.js';
import type { WorkspaceStore } from './workspace.js';

/** How many times one hand-off may be tried in all (the first try and its retries). */
export const MAX_ATTEMPTS = 5;
/** How much of a result the progress carries; the whole one is one request away. */
export const RESULT_EXCERPT = 600;

export class LaneError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 = 409,
  ) {
    super(message);
  }
}

export interface LaneDeps {
  workspace: WorkspaceStore;
  store: Store;
  turns: Pick<TurnRegistry, 'running' | 'stop'>;
  runner: Pick<SqliteAgentRunner, 'liveRun' | 'runsAfter'>;
  team: Pick<TeamService, 'delegate'> &
    Partial<Pick<TeamService, 'stopped' | 'settle'>>;
  /** Sends a message between two Dots once more. */
  again?: (message: Delegation, batchKey: string | null) => Delegation;
  /** Takes back what the owner was asked in a chat whose work they stop. */
  dropRequests?: (threadId: string) => void;
  /** Aborts the background run of a task at once (the runner would notice the cancel in 100 ms). */
  abortTask?: (taskId: string) => void;
  /**
   * Cancels the conversation's running team runs (Stop everything), so none of them moves on to
   * a next step or its review. Returns how many steps it stopped.
   */
  cancelRuns?: (threadId: string) => number;
}

/** What the runs of one hand-off or message came to. */
interface RunDigest {
  /** Tokens reported by the runs read so far; null while none reported any. */
  tokens: number | null;
  /** The newest assistant text of those runs. */
  text: string;
}

/** The runs of a chat that were read so far: one or more for each hand-off and message in it. */
interface ChatDigest {
  lastId: number;
  /** The one that the newest run belongs to. */
  current?: string;
  rows: Map<string, RunDigest>;
}

/** The hand-off or message that a run was started for, by the message it began with. */
function startedFor(events: readonly BaseEvent[]): string | undefined {
  const begun = events.find(({ type }) => type === EventType.RUN_STARTED) as
    | {
        input?: {
          messages?: {
            role: string;
            metadata?: { source?: string; ref?: string };
          }[];
        };
      }
    | undefined;
  const asked = begun?.input?.messages?.findLast(({ role }) => role === 'user');
  return asked?.metadata?.source === 'delegation'
    ? asked.metadata.ref
    : undefined;
}

export class LaneService {
  private chats = new Map<string, ChatDigest>();

  constructor(private deps: LaneDeps) {}

  /** Every hand-off this conversation made, oldest first, as its lane shows it. */
  progress(parentThreadId: string, now = Date.now()): LaneProgress[] {
    return this.deps.workspace.team
      .forParent(parentThreadId)
      .map((delegation) => this.lane(delegation, now));
  }

  /** What the stored runs of one hand-off came to. Each run of a teammate's chat is read once. */
  private stored({ id, childThreadId }: Delegation): RunDigest | undefined {
    const { team } = this.deps.workspace;
    const known = this.chats.get(childThreadId) ?? {
      lastId: 0,
      rows: new Map<string, RunDigest>(),
    };
    for (const run of this.deps.runner.runsAfter(childThreadId, known.lastId)) {
      const read = digest(run.events);
      known.lastId = run.id;
      const ref = startedFor(run.events);
      // A turn that only goes on, after an approval or with the answer of another Dot, is part of the same.
      if (ref && team.get(ref)?.childThreadId === childThreadId)
        known.current = ref;
      known.current ??= team.byChildThread(childThreadId)?.id ?? id;
      const row = known.rows.get(known.current) ?? { tokens: null, text: '' };
      if (read.tokens !== null) row.tokens = (row.tokens ?? 0) + read.tokens;
      if (read.text.trim()) row.text = read.text;
      known.rows.set(known.current, row);
    }
    this.chats.set(childThreadId, known);
    return known.rows.get(id);
  }

  private attempt(delegation: Delegation): number {
    let count = 1;
    let current = delegation;
    for (; current.retryOf && count < 50; count++) {
      const previous = this.deps.workspace.team.get(current.retryOf);
      if (!previous) break;
      current = previous;
    }
    return count;
  }

  private lane(delegation: Delegation, now: number): LaneProgress {
    const finished = delegation.status !== 'running';
    const child = delegation.childThreadId;
    // One of the messages in a chat runs at a time, and the live run is for that one.
    const live = finished ? undefined : this.deps.runner.liveRun(child);
    const stored = this.stored(delegation);
    const liveText = live ? digest(live.events).text : '';
    const { status, wait, step } = laneState(this.deps, delegation, now);
    const text = liveText.trim() ? liveText : (stored?.text ?? '');
    const start = delegation.startedAt ?? delegation.createdAt;
    return {
      id: delegation.id,
      origin: delegation.origin,
      parentThreadId: delegation.parentThreadId,
      parentDotId: delegation.parentDotId,
      childThreadId: child,
      childDotId: delegation.childDotId,
      batchKey: delegation.batchKey,
      retryOf: delegation.retryOf,
      attempt: this.attempt(delegation),
      brief: readableAttachments(delegation.brief),
      deliverable: delegation.deliverable,
      status,
      wait,
      step,
      createdAt: delegation.createdAt,
      startedAt: delegation.startedAt,
      finishedAt: delegation.finishedAt,
      deliveredAt: delegation.deliveredAt,
      elapsedMs: Math.max(0, (delegation.finishedAt ?? now) - start),
      tokens: stored?.tokens ?? null,
      preview: previewLines(
        finished && delegation.status !== 'stopped'
          ? (delegation.result ?? text)
          : text,
      ),
      result: finished
        ? (delegation.result ?? '').slice(0, RESULT_EXCERPT)
        : null,
      resultLength: finished ? (delegation.result ?? '').length : 0,
      runId: live?.runId ?? null,
    };
  }

  /**
   * Stops one hand-off and everything it handed on: cancels the tasks, and stops the teammate's
   * turn only when that turn runs in the hand-off's own chat. A Dot busy in another chat is never
   * stopped. Returns how many hand-offs were stopped.
   */
  stop(id: string, why = 'Stopped by you.'): number {
    const { workspace, store, turns } = this.deps;
    const delegation = workspace.team.get(id);
    if (!delegation || delegation.status !== 'running') return 0;
    // Marked first, so the run that ends because of the cancel cannot report a result or a failure.
    workspace.team.finish(delegation.id, 'stopped', why);
    // A team run's step: its run moves on without it (the next step, the review, the results).
    this.deps.team.stopped?.(workspace.team.get(delegation.id)!);
    let stopped = 1;
    for (const below of workspace.team.forParent(delegation.childThreadId))
      stopped += this.stop(below.id, why);
    const task = store.task(delegation.taskId);
    if (
      task &&
      ['queued', 'running', 'paused', 'interrupted'].includes(task.status)
    )
      store.action(delegation.taskId, 'cancel');
    this.deps.abortTask?.(delegation.taskId);
    // Nothing waiting to resume the teammate's chat may start it again.
    for (const marker of workspace.resumes.all())
      if (marker.threadId === delegation.childThreadId)
        workspace.resumes.remove(marker.id);
    // The chat can go on with a later message, and an old card would hold that up.
    this.deps.dropRequests?.(delegation.childThreadId);
    if (
      turns
        .running()
        .some(
          (turn) =>
            turn.dotId === delegation.childDotId &&
            turn.threadId === delegation.childThreadId,
        )
    )
      turns.stop(delegation.childDotId);
    // A Dot that only waited for this one has nothing left to wait for.
    this.deps.team.settle?.(delegation.parentThreadId);
    return stopped;
  }

  /** Stop everything: every hand-off of this conversation still running. */
  stopAll(parentThreadId: string): number {
    let stopped = this.deps.cancelRuns?.(parentThreadId) ?? 0;
    for (const delegation of this.deps.workspace.team.forParent(parentThreadId))
      stopped += this.stop(delegation.id);
    // What came back and was not read yet would start the next turn.
    const { resumes } = this.deps.workspace;
    for (const { id, kind, threadId } of resumes.all())
      if (kind === 'delegation' && threadId === parentThreadId)
        resumes.remove(id);
    this.deps.team.settle?.(parentThreadId);
    return stopped;
  }

  /**
   * Try again: the same brief to the same teammate, as a new hand-off of the Dot that made the first
   * one. The usual checks apply (still a teammate, depth, loops), and the owner's rules and pauses.
   */
  retry(id: string): Delegation {
    const { workspace, store } = this.deps;
    const delegation = workspace.team.get(id);
    if (!delegation) throw new LaneError('Hand-off not found.', 404);
    if (delegation.status === 'running' || delegation.status === 'done')
      throw new LaneError('Only failed or stopped work can be tried again.');
    if (workspace.team.retryOfThis(id))
      throw new LaneError('This work was already tried again.');
    if (workspace.team.newestIn(delegation.childThreadId)?.id !== id)
      throw new LaneError(
        'A newer message followed in this conversation. Ask for it again in the chat instead.',
      );
    if (this.attempt(delegation) >= MAX_ATTEMPTS)
      throw new LaneError(
        `This work was tried ${MAX_ATTEMPTS} times. Hand it over again in the chat instead.`,
      );
    const member = workspace.dot(delegation.childDotId);
    const lead = workspace.dot(delegation.parentDotId);
    if (!member || !lead)
      throw new LaneError('That Dot no longer exists.', 404);
    if (store.settings().paused || member.paused || lead.paused)
      throw new LaneError(
        `${member.paused ? member.name : lead.paused ? lead.name : 'Every Dot'} is paused. Resume it first.`,
      );
    if (!store.settings().researchAllowed)
      throw new LaneError(
        'Public-page research is off in Settings, and work between Dots needs it. Switch it on first.',
      );
    if (workspace.rules.get(lead.id).hand_off_work === 'never')
      throw new LaneError(
        `${lead.name}'s rules say it never hands work over. Change that first in its settings, under When it asks you.`,
      );
    // Joins its batch while the others still work, so the results go back together.
    const batchKey =
      delegation.batchKey &&
      workspace.team
        .inBatch(delegation.batchKey)
        .some((other) => other.status === 'running')
        ? delegation.batchKey
        : null;
    try {
      if (delegation.origin === 'message' && this.deps.again)
        return this.deps.again(delegation, batchKey);
      return this.deps.team.delegate({
        fromDotId: lead.id,
        threadId: delegation.parentThreadId,
        to: member.id,
        brief: delegation.brief,
        deliverable: delegation.deliverable,
        batchKey,
        retryOf: delegation.id,
        ...(delegation.work ? { work: delegation.work } : {}),
        holdOutgoing: !!store.task(delegation.taskId)?.holdOutgoing,
      });
    } catch (error) {
      throw new LaneError(
        error instanceof Error ? error.message : 'Could not hand over.',
      );
    }
  }
}
