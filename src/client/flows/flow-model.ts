// A flow is work that starts by itself: a schedule or a trigger, the Dot that does it, and what it
// does. It is drawn from the tasks and triggers there already are; nothing of its own is stored.
import { isRoutineKind } from '../../shared/routine';
import type { ListedTask, RunMark, Trigger } from '../../shared/types';
import { repeatText, taskTitle } from '../TaskPresentation';
import { whenText } from '../schedule/ScheduleFields';

export type FlowState = 'running' | 'on' | 'attention' | 'off' | 'done';

export interface FlowRun {
  id: string;
  status: string;
  at: number;
}
export interface Flow {
  id: string;
  task?: ListedTask;
  trigger?: Trigger;
  dotId?: string;
  threadId?: string;
  state: FlowState;
  when: string;
  /** The line under `when`: the next run, or when it last started. */
  next: string;
  what: string;
  /** What the owner has to do before it can go on. */
  waits: string[];
  /** The oldest first. */
  runs: FlowRun[];
}

export const FLOW_STATE_TEXT: Record<FlowState, string> = {
  running: 'Working now',
  on: 'On',
  attention: 'Needs a look',
  off: 'Paused',
  done: 'Finished',
};

const RUNS_SHOWN = 12;

export const isFlowTask = (task: ListedTask) =>
  task.kind === 'goal' ||
  task.kind === 'check' ||
  !!task.clock ||
  !!task.intervalSeconds;

/** How many routines of each chat are not over yet, also those that wait for a retry: they go away with it. */
export function liveRoutines(
  tasks: readonly ListedTask[],
): ReadonlyMap<string, number> {
  const counts = new Map<string, number>();
  for (const { threadId, kind, status, nextRunAt } of tasks)
    if (
      threadId &&
      isRoutineKind(kind) &&
      (nextRunAt || !['completed', 'cancelled'].includes(status))
    )
      counts.set(threadId, (counts.get(threadId) ?? 0) + 1);
  return counts;
}

function taskState(task: ListedTask): FlowState {
  if (task.status === 'running') return 'running';
  if (task.status === 'queued') return 'on';
  if (task.status === 'failed' || task.status === 'interrupted')
    return 'attention';
  if (task.status === 'paused') return 'off';
  return task.status === 'completed' && task.nextRunAt ? 'on' : 'done';
}

/** The next run, or why there is none now. */
function taskNext(task: ListedTask, state: FlowState): string {
  if (task.status === 'queued') return 'Waits for its turn';
  if (task.nextRunAt && state !== 'off' && state !== 'running')
    return `Next ${whenText(task.nextRunAt)}`;
  if (task.status === 'cancelled') return 'Cancelled';
  if (state === 'done' && task.kind === 'goal' && task.summary)
    return 'Achieved';
  return FLOW_STATE_TEXT[state];
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

function triggerWhen(trigger: Trigger): string {
  if (trigger.kind === 'webhook') return 'When a webhook arrives';
  return `When ${trigger.tool ?? 'a connector'} has news`;
}

const ORDER: FlowState[] = ['running', 'attention', 'on', 'off', 'done'];

export function flowsOf(
  tasks: ListedTask[],
  triggers: Trigger[],
  runs: RunMark[],
  dotOf: (threadId: string) => string | undefined,
  waitsIn: (threadId: string) => string[] = () => [],
): Flow[] {
  const marks = new Map<string, FlowRun[]>();
  const add = (key: string, run: FlowRun) =>
    marks.set(key, [...(marks.get(key) ?? []), run]);
  for (const { id, taskId, status, startedAt } of runs)
    add(taskId, { id, status, at: startedAt });
  // What a trigger started is a task of its own.
  for (const task of [...tasks].sort((a, b) => a.createdAt - b.createdAt))
    if (task.triggerId)
      add(task.triggerId, {
        id: task.id,
        status: task.status,
        at: task.createdAt,
      });
  const runsOf = (id: string) => (marks.get(id) ?? []).slice(-RUNS_SHOWN);
  return [
    ...tasks.filter(isFlowTask).map((task): Flow => {
      const threadId = task.threadId ?? undefined;
      const waits = threadId ? waitsIn(threadId) : [];
      const state = waits.length ? 'attention' : taskState(task);
      return {
        id: task.id,
        task,
        ...(threadId ? { threadId, dotId: dotOf(threadId) } : {}),
        state,
        when: capital(repeatText(task) || 'when you ask'),
        next: waits[0] ?? taskNext(task, state),
        what: taskTitle(task) ?? '',
        waits,
        runs: runsOf(task.id),
      };
    }),
    ...triggers.map((trigger): Flow => {
      const started = runsOf(trigger.id);
      const last = started.at(-1)?.status;
      const waits = trigger.threadId ? waitsIn(trigger.threadId) : [];
      return {
        id: trigger.id,
        trigger,
        dotId: trigger.dotId,
        threadId: trigger.threadId,
        state: waits.length
          ? 'attention'
          : !trigger.enabled
            ? 'off'
            : last === 'running'
              ? 'running'
              : trigger.lastError || last === 'failed'
                ? 'attention'
                : 'on',
        when: triggerWhen(trigger),
        next:
          waits[0] ??
          (trigger.lastFiredAt
            ? `Last ${whenText(trigger.lastFiredAt)}`
            : 'Not started yet'),
        what: trigger.name,
        waits,
        runs: started,
      };
    }),
  ].sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state));
}
