// Changes that a Dot makes in FullDots itself. The owner has agreed to every one of them; this is where
// they are worked out, made, noted, and undone.
import type { Message } from '@ag-ui/core';
import {
  changedArea,
  type ManageArea,
  type ManagedChange,
} from '../../shared/managing.js';
import {
  TURN_SOURCES,
  type TurnMetadata,
  type TurnSource,
} from '../../shared/types.js';
import type { ApprovalStore } from '../approval-store.js';
import {
  GONE,
  UndoError,
  type Area,
  type Author,
  type Made,
  type Plan,
} from './area.js';
import type { ManagedChangeStore, StoredChange } from './store.js';
import { ManagingTurn } from './turn.js';

export interface ManagingDeps {
  areas: readonly Area[];
  changes: ManagedChangeStore;
  approvals: Pick<ApprovalStore, 'approvedCall' | 'get'>;
  dotName: (dotId: string) => string | undefined;
}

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
    const now = this.area(area).stampOf(change.targetId);
    // Only the change that deleted a thing brings it back.
    const gone = now === GONE && change.stamp !== GONE;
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
      isNew: change.before === null,
      canUndo: !undone && !gone && change.before !== undefined,
      changedSince: now !== change.stamp,
    };
  }

  /** Puts back how it was. What somebody changed since goes away only when the owner says so. */
  undo(id: string, anyway = false): ManagedChange {
    const change = this.deps.changes.get(id);
    if (!change) throw new UndoError('This change is no longer listed.');
    const { canUndo, changedSince, gone } = this.shown(change);
    if (gone)
      throw new UndoError('It was deleted since, so there is nothing to undo.');
    if (!canUndo) throw new UndoError('There is nothing to undo here.');
    if (changedSince && !anyway)
      throw new UndoError(
        'It was changed, or has finished, after this. Undo would lose that.',
      );
    this.area(change.area).putBack(change.targetId, change.before);
    this.deps.changes.setUndone(id);
    return this.shown(this.deps.changes.get(id)!);
  }
}
