// Owns the life of an approval: asked for (and the owner told), decided (and the Dot told to continue),
// used once, expired. The gate (approval-gate.ts) asks and consumes; the HTTP routes decide.
import { randomUUID } from 'node:crypto';
import type { ProposedChange } from '../shared/managing.js';
import type { OutsideSource } from '../shared/outside-text.js';
import type { Approval, UnseenFact } from '../shared/types.js';
import { MESSAGE_DOT } from '../shared/writing.js';
import type { ApprovalStore, NarrowedApproval } from './approval-store.js';
import type { ComputerStore } from './computer-store.js';
import type { Notify } from './notify.js';
import type { ResumeQueue } from './resume-queue.js';
import type { ActionFact } from './whats-new/action-facts.js';

export interface ApprovalServiceDeps {
  approvals: ApprovalStore;
  resumes: Pick<ResumeQueue, 'enqueue'>;
  audit: Pick<ComputerStore, 'record'>;
  notify: Notify;
  ttlMs: number;
  /** The task a thread belongs to, if any. */
  taskOf?: (threadId: string) => string | undefined;
  recordTaskEvent?: (taskId: string, text: string) => void;
  /** Works out what is left of a change without the pieces the owner unticked. */
  narrow?: (
    approval: Approval,
    leftOut: readonly string[],
  ) => NarrowedApproval | { error: string };
  /** Called after the sweep: work can wait for an answer that will not come any more. */
  expired?: () => void;
  log?: (line: string) => void;
}

export interface ApprovalRequestInput {
  threadId: string;
  dotId: string;
  toolCallId: string;
  tool: string;
  /** null = a summary-only request: advisory, never consumed. */
  argsHash: string | null;
  summary: string;
  argsRedacted: string;
  argsPreview?: string;
  unseen?: UnseenFact[];
  /** What the action touches, compared with what was approved before. */
  facts?: ActionFact[];
  outside?: OutsideSource[];
  /** What the action changes in FullDots itself, and the call that makes it. */
  change?: ProposedChange;
  args?: Record<string, unknown>;
}

/** Why an approval cannot be given for a part only, in a sentence for the owner. */
export class LeaveOutError extends Error {}

const DEFAULT_SWEEP_MS = 600_000;

export class ApprovalService {
  private timer: ReturnType<typeof setInterval> | undefined;
  private readonly log: (line: string) => void;

  constructor(private deps: ApprovalServiceDeps) {
    this.log = deps.log ?? ((line) => console.error(line));
  }

  /**
   * Idempotent on (threadId, toolCallId) for the same pending action; the owner is notified only when
   * the row is new. Some providers reuse tool call ids (`call_0`) across turns, so an id whose row is
   * for another action, or already decided, gets a fresh row under a suffixed id instead of the old row.
   */
  request(input: ApprovalRequestInput): Approval {
    const existing = this.deps.approvals.byToolCall(
      input.threadId,
      input.toolCallId,
    );
    const waiting =
      input.change || input.tool === MESSAGE_DOT
        ? this.sameCard(input)
        : existing?.status === 'pending' &&
            existing.tool === input.tool &&
            existing.argsHash === input.argsHash
          ? existing
          : undefined;
    if (waiting) return waiting;
    const approval = this.deps.approvals.create({
      ...input,
      toolCallId: existing
        ? `${input.toolCallId}#${randomUUID().slice(0, 8)}`
        : input.toolCallId,
      ttlMs: this.deps.ttlMs,
    });
    this.tell({
      title: 'Approval needed',
      text: approval.summary,
      url: '/#/approvals',
    });
    return approval;
  }

  /**
   * The card that waits for the same change of FullDots or the same message to a Dot, for example because the
   * owner agreed in words and the Dot asked again. One answer settles both; two would do it twice. What the
   * Dot has read from outside since then is added to the card. It stays the same card, with what the owner
   * unticked.
   */
  private sameCard(input: ApprovalRequestInput): Approval | undefined {
    // By the clock of the store: what is still pending after this can be approved.
    this.deps.approvals.expire();
    const waiting = this.deps.approvals
      .list({
        status: 'pending',
        threadId: input.threadId,
        dotId: input.dotId,
      })
      .find(
        (approval) =>
          approval.tool === input.tool && approval.argsHash === input.argsHash,
      );
    if (!waiting) return undefined;
    const named = waiting.outside ?? [];
    const more = (input.outside ?? []).filter(
      (source) =>
        !named.some(
          ({ kind, name }) => kind === source.kind && name === source.name,
        ),
    );
    return more.length
      ? this.deps.approvals.nameOutside(waiting.id, [...named, ...more])
      : waiting;
  }

  /**
   * Persists the decision first, then records it and queues the resume turn, so a crash between the
   * steps never loses the decision. Throws when the approval is not pending.
   */
  decide(
    id: string,
    decision: 'approve' | 'deny',
    note?: string,
    leaveOut: readonly string[] = [],
  ): Approval {
    const approved = decision === 'approve';
    const narrowed =
      approved && leaveOut.length ? this.narrowed(id, leaveOut) : undefined;
    const approval = this.deps.approvals.decide(id, decision, note, narrowed);
    const { change } = approval;
    const without = (change?.parts ?? [])
      .filter((part) => change?.leftOut?.includes(part.id))
      .map(({ title }) => title);
    const noted = note ? ` Owner's note: ${JSON.stringify(note)}.` : '';
    // The approval counts only for exactly what was asked, so a note cannot change that any more.
    const forLater = noted
      ? `${noted} It does not change what was approved: follow it in what you do after that.`
      : '';
    this.guarded('audit', () =>
      this.deps.audit.record({
        dotId: approval.dotId,
        threadId: approval.threadId,
        tool: approval.tool,
        actor: 'owner',
        outcome: approved ? 'approved' : 'denied',
      }),
    );
    this.guarded('task event', () => {
      const taskId = this.deps.taskOf?.(approval.threadId);
      if (taskId)
        this.deps.recordTaskEvent?.(
          taskId,
          `Approval ${approval.id} ${approved ? 'approved' : 'denied'}; resumed in conversation.`,
        );
    });
    this.deps.resumes.enqueue({
      kind: 'approval',
      refId: approval.id,
      threadId: approval.threadId,
      dotId: approval.dotId,
      source: 'approval',
      prompt: approved
        ? approval.argsHash === null
          ? `Approval ${approval.id} granted for: ${approval.summary}. This grant is advisory: actions that need confirmation will still ask.${noted}`
          : approval.change
            ? `Approval ${approval.id} granted for: ${approval.summary}. FullDots makes this change itself now; the result follows. If there is none, it was not made.${without.length ? ` The owner left out: ${without.join('; ')}. That is their decision: do not make it in another way.` : ''} Then go on with the rest of what the owner asked for.${forLater}`
            : approval.tool === MESSAGE_DOT
              ? `Approval ${approval.id} granted for: ${approval.summary}. FullDots sends this message itself now; the result follows. If there is none, it was not sent. Then go on with the rest of what the owner asked for.${forLater}`
              : `Approval ${approval.id} granted for: ${approval.summary}. Perform exactly that action now.${forLater}`
        : `Approval ${approval.id} was denied.${noted} Do not perform that action. Acknowledge the decision and continue with anything else you can do, or stop.`,
    });
    return approval;
  }

  private narrowed(id: string, leaveOut: readonly string[]) {
    // By the clock of the store, which also decides below.
    this.deps.approvals.expire();
    const approval = this.deps.approvals.get(id);
    // Not there, decided already or too old: the store says so, and nothing is approved.
    if (approval?.status !== 'pending') return undefined;
    const narrowed = this.deps.narrow?.(approval, leaveOut) ?? {
      error: 'Nothing can be left out of this.',
    };
    if ('error' in narrowed) throw new LeaveOutError(narrowed.error);
    return narrowed;
  }

  /**
   * Uses up an approved intent: true once per approval. An advisory approval (no hash) never matches.
   * The use is audited as an approved action of the agent.
   */
  consume(
    threadId: string,
    argsHash: string,
    approvalId?: string,
  ): Approval | undefined {
    const approval = this.deps.approvals.consume(
      threadId,
      argsHash,
      approvalId,
    );
    if (approval)
      this.guarded('audit', () =>
        this.deps.audit.record({
          dotId: approval.dotId,
          threadId: approval.threadId,
          tool: approval.tool,
          actor: 'agent',
          outcome: 'approved',
        }),
      );
    return approval;
  }

  /** Ends an approval's validity once the turn it was delivered to is over. */
  lapse(id: string): boolean {
    let lapsed = false;
    this.guarded('lapse', () => {
      lapsed = this.deps.approvals.lapse(id);
    });
    return lapsed;
  }

  /** Marks pending approvals past their expiry. The timer never keeps the process alive. */
  startSweep(intervalMs: number = DEFAULT_SWEEP_MS): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      this.guarded('expiry sweep', () => {
        this.deps.approvals.expire();
        this.deps.expired?.();
      });
    }, intervalMs);
    this.timer.unref();
  }

  stopSweep(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }

  private tell(event: { title: string; text: string; url: string }): void {
    try {
      Promise.resolve(this.deps.notify(event)).catch((error: unknown) =>
        this.log(`Notification failed: ${errorText(error)}`),
      );
    } catch (error) {
      this.log(`Notification failed: ${errorText(error)}`);
    }
  }

  /** Side records must not undo or block a decision that is already stored. */
  private guarded(what: string, body: () => unknown): void {
    try {
      body();
    } catch (error) {
      this.log(`Approval ${what} failed: ${errorText(error)}`);
    }
  }
}

const errorText = (error: unknown) =>
  error instanceof Error ? error.message : 'unknown error';
