// One part of FullDots that a Dot may change, such as its routines. An area works a call out without doing
// anything, so that the owner can see what would happen; it makes the change; and it can put it back.
import type { ToolDefinition } from '@copilotkit/runtime/v2';
import type {
  ChangePart,
  ManageArea,
  ProposedChange,
} from '../../shared/managing.js';
import type { OutsideSource } from '../../shared/outside-text.js';
import type { DotModels } from '../../shared/types.js';
import { distinctSources } from '../outside-text/store.js';
import type { WorkspaceStore } from '../workspace.js';

/** Why a change cannot be undone, in a sentence for the owner. */
export class UndoError extends Error {}

/** The Dot that changes something, and the turn it does so in. */
export interface Author {
  dotId: string;
  threadId: string;
  turnId: string;
  /** The approval that this turn makes use of. */
  approvalId?: string;
  /** Nobody was asked: the Dot has Full access. */
  notAsked?: boolean;
}

/** The outside text a Dot had in front of it when it wrote something; an empty list when there was none. */
export const readBefore = (
  workspace: Pick<WorkspaceStore, 'outsideText' | 'dot'>,
  { dotId, threadId }: Pick<Author, 'dotId' | 'threadId'>,
): OutsideSource[] =>
  distinctSources([
    ...workspace.outsideText.all(threadId),
    // Its own role can come from a Dot that had read something.
    ...(workspace.dot(dotId)?.wroteAfter ?? []),
  ]);

/** The start of a text on one line, for names in a sentence. */
export const clip = (text: string, max: number) => {
  const chars = Array.from(text.replace(/\s+/g, ' ').trim());
  return chars.length > max
    ? `${chars.slice(0, max - 1).join('')}…`
    : chars.join('');
};

/** The stamp of a thing that is not there. */
export const GONE = 'gone';

/** A change that is worked out and not made. */
export interface Plan {
  change: ProposedChange;
  /** The call as it was understood. */
  input: Record<string, unknown>;
  /** What it starts from. After an edit in between this differs, and the owner is asked again. */
  from: string;
  make(): Made;
}

export interface Made {
  targetId: string;
  /** "Created the routine “Morning news”". */
  text: string;
  /** How it was before, as JSON can hold it; null for something new. Missing when there is no way back. */
  before?: unknown;
  /** Goes to the Dot with the result; `note` takes the place of the usual one. */
  more?: { note?: string } & Record<string, unknown>;
}

/** A tool as the model sees it. What it does is in `plan`. */
export type ChangeTool = Pick<
  ToolDefinition,
  'name' | 'description' | 'parameters'
>;

/** A role that a change would give to a Dot. */
export interface Role {
  name: string;
  text: string;
  /** The Dot that has another role now, and whose model answers. */
  like: DotModels | undefined;
  research: boolean;
}

export interface Area {
  readonly id: ManageArea;
  /** What the model is told about it, in a few words. */
  readonly prompt: string;
  readonly changeTools: readonly ChangeTool[];
  readTools(by: Author, check: () => void): ToolDefinition[];
  plan(
    tool: string,
    args: Record<string, unknown>,
    by: Author,
  ): Plan | { error: string };
  /** The result of a call that changes nothing by itself, such as one that opens a card to choose on. */
  answer?(
    tool: string,
    args: Record<string, unknown>,
  ): Record<string, unknown> | undefined;
  /** The same call without the pieces that the owner left out. */
  without?(
    tool: string,
    args: Record<string, unknown>,
    parts: readonly ChangePart[],
    leftOut: readonly string[],
  ): Record<string, unknown> | { error: string };
  /** The new role in a piece of a change, so that the owner can try it first. */
  roleIn?(
    tool: string,
    args: Record<string, unknown>,
    id: string,
    by: Author,
  ): Role | undefined;
  /** How it is now, in a form that can be compared; GONE when it is not there. */
  stampOf(targetId: string): string;
  /** False for a deleted thing that Undo cannot bring back any more. Without it, Undo always can. */
  comesBack?(targetId: string, before: unknown): boolean;
  /** The owner has worked with it, so that it is more than what the Dot made. Not part of the stamp. */
  inUse?(targetId: string): boolean;
  /** Back to `before`, or away when that is null. Throws an UndoError when it cannot. */
  putBack(targetId: string, before: unknown): void;
}
