// What a Dot may change in FullDots itself, where its owner lets it. The owner sees on a card how it is now
// and how it will be, and decides. Only a Dot with Full access makes most changes without that.

import type { ConnectOffer } from './connect.js';

/** The parts of FullDots a Dot can be allowed to change. A new Dot has all of them, one from a pack none. */
export const MANAGE_AREAS = ['routines', 'dots', 'connectors'] as const;
export type ManageArea = (typeof MANAGE_AREAS)[number];

export const LIST_ROUTINES = 'list_routines';
export const CHANGE_ROUTINE = 'change_routine';
export const LIST_DOTS = 'list_dots';
export const CHANGE_DOT = 'change_dot';
export const CHANGE_TEAM = 'change_team';
export const SET_UP = 'set_up_dots';
/** It finds what other people wrote as well, such as entries of the MCP registry. */
export const FIND_CONNECTOR = 'find_connector';
export const ADD_CONNECTOR = 'add_connector';
/** The tools a Dot looks with before it changes something. Their results are FullDots' own. */
export const LIST_TOOLS: readonly string[] = [LIST_ROUTINES, LIST_DOTS];

const CHANGE_TOOLS: Readonly<Record<string, ManageArea>> = {
  [CHANGE_ROUTINE]: 'routines',
  [CHANGE_DOT]: 'dots',
  [CHANGE_TEAM]: 'dots',
  [SET_UP]: 'dots',
  [ADD_CONNECTOR]: 'connectors',
};
/** The part of FullDots a tool changes; undefined for every other tool. */
export const changedArea = (
  tool: string | undefined,
): ManageArea | undefined =>
  tool && Object.hasOwn(CHANGE_TOOLS, tool) ? CHANGE_TOOLS[tool] : undefined;
export const changeToolsOf = (areas: readonly ManageArea[]): string[] =>
  Object.keys(CHANGE_TOOLS).filter((tool) =>
    areas.includes(CHANGE_TOOLS[tool]!),
  );

/** The connector that a finished `add_connector` made: the chat shows how to connect it. */
export function addedConnector(
  tool: string,
  raw: string | undefined,
): { id: string; name: string } | undefined {
  if (tool !== ADD_CONNECTOR || !raw) return undefined;
  try {
    const { status, connector } = JSON.parse(raw) as {
      status?: unknown;
      connector?: { id?: unknown; name?: unknown };
    };
    return status === 'changed' && typeof connector?.id === 'string'
      ? { id: connector.id, name: String(connector.name) }
      : undefined;
  } catch {
    return undefined;
  }
}

/** Where the owner goes on after a set-up: its team, or the first new Dot when there is no team. */
export interface SetUpStart {
  is: 'team' | 'dot';
  id: string;
  name: string;
}
/** The start in a finished `set_up_dots`; undefined for every other tool, and for an error. */
export function setUpStart(
  tool: string,
  raw: string | undefined,
): SetUpStart | undefined {
  if (tool !== SET_UP || !raw) return undefined;
  try {
    const { status, start } = JSON.parse(raw) as {
      status?: unknown;
      start?: { is?: unknown; id?: unknown; name?: unknown };
    };
    return status === 'changed' && typeof start?.id === 'string'
      ? {
          is: start.is === 'team' ? 'team' : 'dot',
          id: start.id,
          name: String(start.name),
        }
      : undefined;
  } catch {
    return undefined;
  }
}

export const readAreas = (value: unknown): ManageArea[] => {
  try {
    const areas: unknown = JSON.parse(String(value ?? '[]'));
    return MANAGE_AREAS.filter(
      (area) => Array.isArray(areas) && areas.includes(area),
    );
  } catch {
    return [];
  }
};

/** One line of a change. Both sides are the same for what stays as it is. */
export interface ChangeRow {
  label: string;
  /** Missing for something new. */
  before?: string;
  /** Missing for something that goes away. */
  after?: string;
}

/** A piece of a change that the owner can leave out, such as one Dot of a new team. */
export interface ChangePart {
  id: string;
  /** "New Dot Press reader" */
  title: string;
  rows: ChangeRow[];
  /** The pieces it cannot do without. */
  needs?: string[];
  /** Of each of these groups it needs one or more. `what` stands after "Not without". */
  needsOne?: { of: string[]; what: string }[];
}

/** A role that the owner can see at work before they agree. */
export interface TryableRole {
  /** The piece it is in, or the change itself. */
  id: string;
  name: string;
  /** A small job to try it on, from the Dot that asks. */
  job: string;
}

/** What a role did with a small job, before the owner agreed to it. */
export interface RoleTry {
  /** The id of the TryableRole. */
  id: string;
  job: string;
  status: 'running' | 'done' | 'failed' | 'stopped';
  /** The answer, or why there is none. */
  text: string;
  startedAt: number;
}
/** Tries for one approval, all together. */
export const TRIES_MAX = 10;

/** What the owner decides about. */
export interface ProposedChange {
  /** What stands after "<Dot> wants to". */
  what: string;
  rows: ChangeRow[];
  /** What `rows` says, in pieces that can be left out one by one. */
  parts?: ChangePart[];
  /** What holds for all of the pieces. */
  common?: ChangeRow[];
  /** The pieces that the owner left out when they agreed. */
  leftOut?: string[];
  tryable?: TryableRole[];
  /** What stays for the owner to do afterwards, such as connecting an app. */
  later?: string[];
  /** What goes with it, or cannot come back. */
  note?: string;
  /** Something goes away with it. A Dot with Full access asks before that too. */
  deletes?: boolean;
  /** It is about a Dot that may do more than the one that asks, or that has Full access itself. */
  stronger?: boolean;
  /** What is left to do for a connector, so that the same click can do that too. */
  connect?: ConnectOffer;
  /** It can be put back for `CHANGES_KEPT_DAYS` days. */
  undo: boolean;
}
export const CHANGES_KEPT_DAYS = 30;

/** The pieces that are left without the ones in `leftOut`, and without what cannot do without those. */
export function keptParts(
  parts: readonly ChangePart[],
  leftOut: readonly string[],
): Set<string> {
  const kept = new Set(
    parts.map(({ id }) => id).filter((id) => !leftOut.includes(id)),
  );
  for (;;) {
    const lost = parts.filter(
      ({ id, needs = [], needsOne = [] }) =>
        kept.has(id) &&
        (needs.some((other) => !kept.has(other)) ||
          needsOne.some(({ of }) => !of.some((other) => kept.has(other)))),
    );
    if (!lost.length) return kept;
    for (const { id } of lost) kept.delete(id);
  }
}

export const isMoved = ({ before, after }: ChangeRow) =>
  before !== undefined && after !== undefined && before !== after;

/** The change as plain text, for places without the card. */
export const changeText = ({ rows, note, later }: ProposedChange): string =>
  [
    ...rows.flatMap((row) =>
      isMoved(row)
        ? [
            `${row.label}, now: ${row.before}`,
            `${row.label}, new: ${row.after}`,
          ]
        : [`${row.label}: ${row.after ?? row.before}`],
    ),
    ...(note ? [note] : []),
    ...(later?.length ? [`Left for you: ${later.join('; ')}`] : []),
  ].join('\n');

/** A change that a Dot made, in the list "Changed by Dots". */
export interface ManagedChange {
  id: string;
  dotId: string;
  dotName: string;
  area: ManageArea;
  /** "Created the routine “Morning news”". */
  text: string;
  rows: ChangeRow[];
  changedAt: number;
  undone: boolean;
  /** The Dot made it, and Undo deletes it. */
  isNew: boolean;
  /** Somebody deleted it after the Dot changed it. */
  gone: boolean;
  /** Undo can put it back, or take away what is new. */
  canUndo: boolean;
  /** It was changed or came to its end after the Dot changed it, and Undo would take that away too. */
  changedSince: boolean;
  /** The routine that was changed, as long as it is there: the list links to it. */
  routineId?: string;
  /** It is new, and there are chats with it that Undo would take away too. */
  inUse?: boolean;
}
