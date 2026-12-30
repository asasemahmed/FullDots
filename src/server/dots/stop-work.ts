import type { Store } from '../store.js';
import type { WorkspaceStore } from '../workspace.js';

type Tasks = Pick<WorkspaceStore, 'taskDot'>;

/** The tasks of a Dot whose run is not closed yet. */
const running = (
  store: Pick<Store, 'tasks'>,
  workspace: Tasks,
  dotId: string,
) =>
  store
    .tasks()
    .filter(
      ({ id, status }) =>
        status === 'running' && workspace.taskDot(id) === dotId,
    );

/**
 * Also true for a moment after its turn is over, until the result of the run is kept. A run that a crash
 * cut off has no result to wait for.
 */
export const hasRun = (
  store: Pick<Store, 'tasks'>,
  workspace: Tasks,
  dotId: string,
) =>
  running(store, workspace, dotId).some(
    ({ leaseUntil }) => (leaseUntil ?? 0) > Date.now(),
  );

/** Ends what a Dot is doing by itself, without marking it as done. */
export function interruptRuns(
  store: Pick<Store, 'tasks' | 'interrupt'>,
  workspace: Tasks,
  dotId: string,
  because: string,
) {
  for (const task of running(store, workspace, dotId))
    if (task.lease)
      store.interrupt(
        { ...task, lease: task.lease },
        `Interrupted because ${because}. Review completed effects before retrying.`,
      );
}
