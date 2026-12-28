import type { Store } from '../store.js';
import type { WorkspaceStore } from '../workspace.js';

/** Ends what a Dot is doing by itself, without marking it as done. */
export function interruptRuns(
  store: Pick<Store, 'tasks' | 'interrupt'>,
  workspace: Pick<WorkspaceStore, 'taskDot'>,
  dotId: string,
  because: string,
) {
  for (const task of store.tasks())
    if (
      task.status === 'running' &&
      task.lease &&
      workspace.taskDot(task.id) === dotId
    )
      store.interrupt(
        { ...task, lease: task.lease },
        `Interrupted because ${because}. Review completed effects before retrying.`,
      );
}
