// Finds the requests that come back. Their details differ each time ("Translate this to German: …"), so it
// looks for two words that keep appearing together, and then for all that those requests have in common.
import { isAbout, type Request } from './words.js';

const TIMES_MIN = 3;
/** A word belongs to what a group has in common when this share of its requests has it. */
const COMMON = 2 / 3;

export interface Asked extends Request {
  at: number;
}

export interface Group<T> {
  /** The request with the fewest details of its own. */
  plainest: T;
  all: T[];
}

const dayOf = (at: number) => new Date(at).toISOString().slice(0, 10);

/** The largest groups first. Each request is in one group only. */
export function findGroups<T extends Asked>(
  asked: readonly T[],
  limit: number,
): Group<T>[] {
  const left = new Set(asked);
  const groups: Group<T>[] = [];
  const pairs = sharedPairs(asked);
  while (groups.length < limit) {
    let best: Group<T> | undefined;
    for (const requests of pairs) {
      // The pairs come with the most frequent first: no later one can win.
      if (requests.length <= (best?.all.length ?? 0)) break;
      const group = groupOf(requests.filter((one) => left.has(one)));
      if (group && group.all.length > (best?.all.length ?? 0)) best = group;
    }
    if (!best) break;
    for (const one of best.all) left.delete(one);
    groups.push(best);
  }
  return groups;
}

/** For each two words that come together often enough, the requests that have both. */
function sharedPairs<T extends Asked>(asked: readonly T[]): T[][] {
  const having = new Map<string, T[]>();
  for (const one of asked) {
    const words = [...one.words].sort();
    for (const [index, first] of words.entries())
      for (const second of words.slice(index + 1)) {
        const pair = `${first} ${second}`;
        const requests = having.get(pair);
        if (requests) requests.push(one);
        else having.set(pair, [one]);
      }
  }
  return [...having.values()]
    .filter((requests) => requests.length >= TIMES_MIN)
    .sort((a, b) => b.length - a.length);
}

function groupOf<T extends Asked>(
  requests: readonly T[],
): Group<T> | undefined {
  const times = new Map<string, number>();
  for (const { words } of requests)
    for (const word of words) times.set(word, (times.get(word) ?? 0) + 1);
  const common = new Set(
    [...times]
      .filter(([, count]) => count >= requests.length * COMMON)
      .map(([word]) => word),
  );
  const all = requests.filter(({ words }) => isAbout(words, common));
  // Three tries within an hour are one job, not a habit.
  if (
    all.length < TIMES_MIN ||
    new Set(all.map(({ at }) => dayOf(at))).size < 2
  )
    return undefined;
  const details = ({ words }: T) =>
    [...words].filter((word) => !common.has(word)).length;
  return {
    plainest: all.reduce((a, b) => (details(b) < details(a) ? b : a)),
    all,
  };
}
