// Changes that a Dot makes in FullDots itself. The owner has agreed to every one of them; this is where
// they are worked out, made, noted, and undone.
import type { Message } from '@ag-ui/core';
import {
  changedArea,
  keptParts,
  type ManageArea,
  type ManagedChange,
} from '../../shared/managing.js';
import {
  TURN_SOURCES,
  type Approval,
  type TurnMetadata,
  type TurnSource,
} from '../../shared/types.js';
import type { ApprovalStore, NarrowedApproval } from '../approval-store.js';
import {
  GONE,
  UndoError,
  type Area,
  type Author,
  type Made,
  type Plan,
  type Role,
} from './area.js';
import type { ManagedChangeStore, StoredChange } from './store.js';
import { ManagingTurn, hashOf } from './turn.js';

export interface ManagingDeps {
  areas: readonly Area[];
  changes: ManagedChangeStore;
  approvals: Pick<ApprovalStore, 'approvedCall' | 'get'>;
  dotName: (dotId: string) => string | undefined;
}

const isProblem = (
  value: Record<string, unknown> | { error: string },
): value is { error: string } => typeof value.error === 'string';

export class Managing {
  constructor(private deps: ManagingDeps) {}

  private area(id: ManageArea): Area {
    return this.deps.areas.find((area) => area.id === id)!;
  }

  /**
   * What a Dot may change in this turn. Only in a chat its owner writes in: a page, a trigger or a
   * teammate never gets a Dot to ask for a change.
   */
  forTurn({
    by,
    areas,
    source,
    ref,
    messages,
    check,
  }: {
    by: Author;
    areas: readonly ManageArea[];
    source: TurnSource | 'chat';
    ref?: string;
    messages: readonly Message[];
    check: () => void;
  }): ManagingTurn | undefined {
    const approved =
      source === 'approval' && ref
        ? this.deps.approvals.approvedCall(ref)
        : undefined;
    const area = changedArea(approved?.tool);
    const isApproved = !!area && areas.includes(area);
    if (!areas.length || !(isApproved || this.ownerStarted(messages)))
      return undefined;
    return new ManagingTurn({
      managing: this,
      areas: areas.map((id) => this.area(id)),
      by: isApproved ? { ...by, approvalId: ref } : by,
      check,
      ...(isApproved ? { approved } : {}),
    });
  }

  /**
   * True when a message the owner wrote started this turn, or the work that an approval or a new connector
   * goes on with. That is the message before the call that asked; the owner may have written something else
   * since then.
   */
  private ownerStarted(messages: readonly Message[]): boolean {
    let before = messages;
    for (;;) {
      const at = before.findLastIndex(({ role }) => role === 'user');
      if (at < 0) return false;
      const { source, ref, opendotsSource } =
        (before[at] as { metadata?: Partial<TurnMetadata> }).metadata ?? {};
      // What was said in a call comes in as a message too.
      if (opendotsSource) return false;
      if (source !== 'approval' && source !== 'connector')
        return !TURN_SOURCES.includes(source as TurnSource);
      const call = ref && this.deps.approvals.get(ref)?.toolCallId;
      const asked = before.findLastIndex(
        (message, index) =>
          index < at &&
          message.role === 'assistant' &&
          !!message.toolCalls?.some(({ id }) => id === call),
      );
      if (asked < 0) return false;
      before = before.slice(0, asked);
    }
  }

  /** The call that still waits for the owner, with the area it is in and the Dot that asked. */
  private asked(approval: Approval) {
    const call = this.deps.approvals.approvedCall(approval.id, 'pending');
    const id = changedArea(call?.tool);
    const { dotId, threadId } = approval;
    return call && id
      ? { ...call, area: this.area(id), by: { dotId, threadId, turnId: '' } }
      : undefined;
  }

  /** The same change without the pieces that the owner left out. Nothing is made here. */
  narrow(
    approval: Approval,
    leaveOut: readonly string[],
  ): NarrowedApproval | { error: string } {
    const asked = this.asked(approval);
    const { change } = approval;
    const { tool = '', args = {}, area, by } = asked ?? {};
    if (!area?.without || !by || !change?.parts)
      return { error: 'Nothing can be left out of this.' };
    const kept = keptParts(change.parts, leaveOut);
    const leftOut = change.parts
      .map(({ id }) => id)
      .filter((id) => !kept.has(id));
    const now = area.plan(tool, args, by);
    if ('error' in now)
      return {
        error: `It cannot be made any more: ${now.error} Deny this, and let the Dot ask again.`,
      };
    if (hashOf(tool, now) !== approval.argsHash)
      return {
        error:
          'Something changed since the Dot asked. Deny this, and let it ask again.',
      };
    const rest = area.without(tool, args, change.parts, leftOut);
    if (isProblem(rest)) return rest;
    const plan = area.plan(tool, rest, by);
    if ('error' in plan)
      return {
        error: `The rest cannot be made like this: ${plan.error}`,
      };
    // The card keeps every piece and says which ones are out; the words around it are about the rest.
    const { what, note, later } = plan.change;
    return {
      args: plan.input,
      argsHash: hashOf(tool, plan),
      summary: approval.summary.replace(change.what, () => what),
      change: { ...change, what, leftOut, note, later },
    };
  }

  /** The new role in a piece of a change that waits for the owner. */
  roleIn(approval: Approval, id: string): Role | undefined {
    const asked = this.asked(approval);
    return asked?.area.roleIn?.(asked.tool, asked.args, id, asked.by);
  }

  /** Makes a change, and notes how it was before. */
  make(area: Area, { change, make }: Plan, by: Author): Made {
    const made = make();
    const { targetId, text, before } = made;
    try {
      this.deps.changes.add({
        ...by,
        dotName: this.deps.dotName(by.dotId) ?? 'A Dot',
        area: area.id,
        targetId,
        text,
        rows: change.rows,
        ...(before === undefined ? {} : { before }),
        stamp: area.stampOf(targetId),
      });
    } catch (error) {
      // The change itself is made, and the Dot has to hear that.
      console.error(
        'A change could not be noted, so it cannot be undone:',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
    return made;
  }

  /** The changes of one turn, or of all, newest first. */
  list(turnId?: string): ManagedChange[] {
    return (
      this.deps.changes
        .list(turnId)
        // A later version can have noted changes in a part that this one does not know.
        .filter(({ area }) => this.deps.areas.some(({ id }) => id === area))
        .map((change) => this.shown(change))
    );
  }

  private shown(change: StoredChange): ManagedChange {
    const { id, dotId, dotName, area, text, rows, changedAt } = change;
    const undone = change.undoneAt !== null;
    const { targetId } = change;
    const now = this.area(area).stampOf(targetId);
    // Only the change that deleted a thing brings it back, and only while that is kept.
    const gone =
      now === GONE &&
      (change.stamp !== GONE ||
        this.area(area).comesBack?.(targetId, change.before) === false);
    const isNew = change.before === null;
    const canUndo = !undone && !gone && change.before !== undefined;
    return {
      id,
      dotId,
      dotName: this.deps.dotName(dotId) ?? dotName,
      area,
      text,
      rows,
      changedAt,
      undone,
      gone,
      isNew,
      canUndo,
      changedSince: now !== change.stamp,
      ...(area === 'routines' && !undone && now !== GONE
        ? { routineId: change.targetId }
        : {}),
      // Only what is new goes away with an Undo, and what was done with it since goes along.
      ...(canUndo && isNew && this.area(area).inUse?.(targetId)
        ? { inUse: true }
        : {}),
    };
  }

  /** Puts back how it was. What somebody changed since goes away only when the owner says so. */
  undo(id: string, anyway = false): ManagedChange {
    const change = this.deps.changes.get(id);
    if (!change) throw new UndoError('This change is no longer listed.');
    const { canUndo, changedSince, inUse, gone } = this.shown(change);
    if (gone)
      throw new UndoError('It was deleted since, so there is nothing to undo.');
    if (!canUndo) throw new UndoError('There is nothing to undo here.');
    if (changedSince && !anyway)
      throw new UndoError(
        'It was changed, or has finished, after this. Undo would lose that.',
      );
    if (inUse && !anyway)
      throw new UndoError('It was used after this. Undo would take that away.');
    this.area(change.area).putBack(change.targetId, change.before);
    this.deps.changes.setUndone(id);
    return this.shown(this.deps.changes.get(id)!);
  }
}
