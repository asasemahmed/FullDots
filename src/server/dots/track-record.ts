// How the work of a Dot went in the last 30 days, for another Dot that helps the owner with it: what failed,
// what the owner refused, and what it cost. Numbers and short lines only; its chats stay its own, and of a Dot
// in a Space that the other one cannot use there are only the numbers.
import type { OutsideSource } from '../../shared/outside-text.js';
import { isRoutineKind } from '../../shared/routine.js';
import type { Dot } from '../../shared/types.js';
import { clip } from '../managing/area.js';
import type { Store } from '../store.js';
import type { WorkspaceStore } from '../workspace.js';

const DAYS = 30;
const DAY_MS = 86_400_000;
const LINES_MAX = 10;
const LINE_MAX = 200;

export interface TrackRecord {
  days: number;
  turns: number;
  tokens: number;
  /** US dollars, for the models with a price. */
  cost?: string;
  /** Runs of its routines. */
  runs: { done: number; failed: number };
  failures?: { routine: string; times: number; lastProblem: string }[];
  /** What it wanted to do and the owner did not allow, with their note. */
  refused?: { action: string; ownersNote?: string }[];
}

export function trackRecord(
  { store, workspace }: { store: Store; workspace: WorkspaceStore },
  dot: Dot,
  askerId: string,
  now = Date.now(),
): { work: TrackRecord; outside: OutsideSource[] } {
  const since = now - DAYS * DAY_MS;
  // What the work was about stays in its Space. The numbers say nothing about that.
  const { spaceIds = [] } = workspace.actingDot(dot.id) ?? {};
  const open = [dot.spaceId, ...spaceIds].every((spaceId) =>
    workspace.canAccessSpace(askerId, spaceId),
  );
  const runs = store
    .runsSince(since)
    .filter(
      ({ taskId, kind }) =>
        isRoutineKind(kind) && workspace.taskDot(taskId) === dot.id,
    );
  const failed = runs.filter(({ status }) => status === 'failed');
  const failures = new Map<
    string,
    NonNullable<TrackRecord['failures']>[number]
  >();
  // The newest run comes first, so the first problem of each routine is its last one.
  for (const { taskId, prompt, error } of open ? failed : []) {
    const known = failures.get(taskId);
    if (known) known.times += 1;
    else
      failures.set(taskId, {
        routine: clip(prompt, LINE_MAX),
        times: 1,
        lastProblem: clip(error ?? 'It did not say why.', LINE_MAX),
      });
  }
  const refused = open
    ? workspace.approvals
        .list({ dotId: dot.id, status: 'denied' })
        .filter(({ createdAt }) => createdAt >= since)
        .slice(0, LINES_MAX)
    : [];
  const threads = refused.map(({ threadId }) => threadId);
  const told = [...failures.keys()].slice(0, LINES_MAX);
  for (const taskId of told) {
    const threadId = workspace.taskThread(taskId);
    if (threadId) threads.push(threadId);
  }
  const { days } = workspace.usage.summary(dot.id, now, DAYS);
  const cost = workspace.costs.lastDays(dot.id, DAYS, now).amount;
  return {
    work: {
      days: DAYS,
      turns: days.reduce((sum, day) => sum + day.turns, 0),
      tokens: days.reduce(
        (sum, day) => sum + day.inputTokens + day.outputTokens,
        0,
      ),
      ...(cost ? { cost: `$${cost.toFixed(2)}` } : {}),
      runs: {
        done: runs.filter(({ status }) => status === 'completed').length,
        failed: failed.length,
      },
      ...(failures.size
        ? { failures: [...failures.values()].slice(0, LINES_MAX) }
        : {}),
      ...(refused.length
        ? {
            refused: refused.map(({ summary, note }) => ({
              action: clip(summary, LINE_MAX),
              ...(note ? { ownersNote: clip(note, LINE_MAX) } : {}),
            })),
          }
        : {}),
    },
    // An action, a routine and an error can hold what the Dot had read before.
    outside: [
      ...told.flatMap((taskId) => store.task(taskId)?.wroteAfter ?? []),
      ...[...new Set(threads)].flatMap((threadId) =>
        workspace.outsideText.all(threadId),
      ),
    ],
  };
}
