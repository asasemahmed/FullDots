// Taking back what a turn of a Dot changed in the owner's Spaces.

/** The tools whose work can be taken back. Everything else a Dot changes is outside FullDots' reach. */
export const TAKE_BACK_TOOLS: ReadonlySet<string> = new Set([
  'create_space_page',
  'edit_space_page',
  'save_space_file',
  'update_space_file',
  'copy_computer_file_to_space',
]);

export type ChangedKind = 'page' | 'file';

/** A page or a file that one turn created or changed. */
export interface SpaceChange {
  kind: ChangedKind;
  id: string;
  spaceId: string;
  /** The name of the Space. */
  space: string;
  name: string;
  /** It did not exist before. */
  created: boolean;
  takenBack: boolean;
  /** It is not as the turn left it, so somebody changed it since. */
  changedSince: boolean;
}

export interface TurnChanges {
  changes: SpaceChange[];
  /** What the turn did elsewhere, in the words of its receipt. It cannot be taken back. */
  stays: string[];
}

export interface TakeBackRequest {
  /** False brings back what was taken back. */
  back: boolean;
  /** Only these. Without it, all that nobody changed since. */
  ids?: string[];
  /** Also what somebody changed since. Only for changes that are named in `ids`. */
  anyway?: boolean;
}

export interface ChangeCount {
  total: number;
  takenBack: number;
}
