// What a Dot may change in FullDots itself, once its owner lets it. Every change waits for the owner, who
// sees on a card how it is now and how it will be.

/** The parts of FullDots a Dot can be allowed to change. Each is off until the owner turns it on. */
export const MANAGE_AREAS = ['routines', 'dots', 'connectors'] as const;
export type ManageArea = (typeof MANAGE_AREAS)[number];

export const LIST_ROUTINES = 'list_routines';
export const CHANGE_ROUTINE = 'change_routine';
export const LIST_DOTS = 'list_dots';
export const CHANGE_DOT = 'change_dot';
export const CHANGE_TEAM = 'change_team';
/** It finds what other people wrote as well, such as entries of the MCP registry. */
export const FIND_CONNECTOR = 'find_connector';
export const ADD_CONNECTOR = 'add_connector';
/** The tools a Dot looks with before it changes something. Their results are FullDots' own. */
export const LIST_TOOLS: readonly string[] = [LIST_ROUTINES, LIST_DOTS];

const CHANGE_TOOLS: Readonly<Record<string, ManageArea>> = {
  [CHANGE_ROUTINE]: 'routines',
  [CHANGE_DOT]: 'dots',
  [CHANGE_TEAM]: 'dots',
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

/** What the owner decides about. */
export interface ProposedChange {
  /** What stands after "<Dot> wants to". */
  what: string;
  rows: ChangeRow[];
  /** What goes with it, or cannot come back. */
  note?: string;
  /** It can be put back for `CHANGES_KEPT_DAYS` days. */
  undo: boolean;
}
export const CHANGES_KEPT_DAYS = 30;

export const isMoved = ({ before, after }: ChangeRow) =>
  before !== undefined && after !== undefined && before !== after;

/** The change as plain text, for places without the card. */
export const changeText = ({ rows, note }: ProposedChange): string =>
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
  ].join('\n');

/** A change that a Dot made and its owner had approved, in the list "Changed by Dots". */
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
}
