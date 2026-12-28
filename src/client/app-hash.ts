import type { InboxSection } from '../shared/inbox';

export type NavView =
  | 'chat'
  | 'tasks'
  | 'memories'
  | 'space'
  | 'threads'
  | 'inbox'
  | 'schedule'
  | 'mission'
  | 'team'
  | 'library'
  | 'usage'
  | 'store'
  | 'settings'
  | 'computer';

/** The pages with a link of their own. A Space and a team have an id in theirs. */
export const PAGE_HASHES = {
  threads: '#/threads',
  inbox: '#/inbox',
  mission: '#/mission',
  tasks: '#/flows',
  schedule: '#/schedule',
  library: '#/library',
  usage: '#/usage',
  memories: '#/memories',
  store: '#/store',
  settings: '#/settings',
  computer: '#/computer',
} as const;
export type PageName = keyof typeof PAGE_HASHES;

export type AppHashTarget =
  | { view: 'inbox'; section?: InboxSection }
  | { view: Exclude<PageName, 'inbox' | 'store' | 'tasks'> }
  | { view: 'store'; connectorId?: string }
  | { view: 'tasks'; taskId?: string }
  | { view: 'space'; spaceId: string; pageId?: string; fileId?: string }
  | { view: 'team'; teamId: string }
  | { view: 'thread'; dotId: string; threadId: string };

/** Opens one connector in the Store. */
export const connectorHash = (id: string) =>
  `${PAGE_HASHES.store}/connectors/${encodeURIComponent(id)}`;
/** Opens one task in Flows. */
export const flowHash = (taskId: string) =>
  `${PAGE_HASHES.tasks}/${encodeURIComponent(taskId)}`;

/** Opens one chat of a Dot. */
export const threadHash = (dotId: string, threadId: string) =>
  `#/dots/${encodeURIComponent(dotId)}/threads/${encodeURIComponent(threadId)}`;

const decode = (value: string): string | undefined => {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
};

/**
 * Where a `location.hash` points: one of `PAGE_HASHES`, `#/approvals` (kept for notification links
 * and bookmarks: the inbox, on its Approvals section), `#/spaces/<id>[/pages/<id> | /files/<id>]`,
 * `#/store/connectors/<id>`, `#/flows/<taskId>`, `#/team/<id>` or `#/dots/<dotId>/threads/<threadId>`. Anything else is `undefined` and ignored.
 */
export function parseAppHash(hash: string): AppHashTarget | undefined {
  if (hash === '#/approvals') return { view: 'inbox', section: 'approvals' };
  const page = (Object.keys(PAGE_HASHES) as PageName[]).find(
    (view) => PAGE_HASHES[view] === hash,
  );
  if (page) return { view: page };
  const space = hash.match(/^#\/spaces\/([^/]+)(?:\/(pages|files)\/([^/]+))?$/);
  if (space)
    return {
      view: 'space',
      spaceId: space[1]!,
      ...(space[2] === 'pages' ? { pageId: space[3]! } : {}),
      ...(space[2] === 'files' ? { fileId: space[3]! } : {}),
    };
  const connector = hash.match(/^#\/store\/connectors\/([^/]+)$/);
  if (connector) {
    const connectorId = decode(connector[1]!);
    if (connectorId) return { view: 'store', connectorId };
  }
  const flow = hash.match(/^#\/flows\/([^/]+)$/);
  if (flow) {
    const taskId = decode(flow[1]!);
    if (taskId) return { view: 'tasks', taskId };
  }
  const team = hash.match(/^#\/team\/([^/]+)$/);
  if (team) {
    const teamId = decode(team[1]!);
    if (teamId) return { view: 'team', teamId };
  }
  const thread = hash.match(/^#\/dots\/([^/]+)\/threads\/([^/]+)$/);
  if (thread) {
    const dotId = decode(thread[1]!);
    const threadId = decode(thread[2]!);
    if (dotId && threadId) return { view: 'thread', dotId, threadId };
  }
  return undefined;
}
