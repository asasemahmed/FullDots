import {
  CheckCheck,
  ChevronRight,
  Clock3,
  LoaderCircle,
  MessageCircle,
} from 'lucide-react';
import type { Approval, Handoff, Task } from '../shared/types';
import { clockText } from '../shared/clock-schedule';
import { Mascot } from './Mascot';
import { localTimeZone, whenText } from './schedule/ScheduleFields';
export const relative = (value: number) => {
  const minutes = Math.floor((Date.now() - value) / 60000);
  return minutes < 1
    ? 'Just now'
    : minutes < 60
      ? `${minutes}m ago`
      : minutes < 1440
        ? `${Math.floor(minutes / 60)}h ago`
        : new Date(value).toLocaleDateString();
};
export const statusLabel = (task: Task) =>
  task.kind === 'goal' && task.status === 'completed' && task.summary
    ? 'Achieved'
    : task.status === 'completed' && task.nextRunAt
      ? 'Scheduled'
      : task.status.charAt(0).toUpperCase() + task.status.slice(1);

/** In the largest unit that fits evenly, so 90 minutes does not read as 2 hours. */
const every = (seconds: number) =>
  seconds % 86_400 === 0
    ? `${seconds / 86_400} day${seconds > 86_400 ? 's' : ''}`
    : seconds % 3600 === 0
      ? `${seconds / 3600} hr`
      : `${Math.round(seconds / 60)} min`;

/** The line a task is listed by: an event task's prompt starts with its trigger's instructions. */
export const taskTitle = (task: Task) =>
  task.kind === 'event'
    ? task.prompt.split('\n')[0]
    : task.kind === 'delegation'
      ? (task.prompt.match(/^Brief: (.*)$/m)?.[1] ?? task.prompt)
      : task.prompt;

/** What kind of work this is and how far it got, for the task list. */
export function taskSchedule(task: Task): string {
  const runs = task.runCount
    ? ` · ${task.runCount} ${task.runCount === 1 ? 'run' : 'runs'}`
    : '';
  const limit = task.maxRuns ? ` of ${task.maxRuns}` : '';
  const next =
    (task.status === 'completed' || task.status === 'failed') && task.nextRunAt
      ? ` · Next run ${whenText(task.nextRunAt)}`
      : task.status === 'failed'
        ? ' · Schedule off'
        : '';
  const when = task.clock
    ? clockText(task.clock, localTimeZone())
    : task.intervalSeconds
      ? `every ${every(task.intervalSeconds)}`
      : '';
  if (task.kind === 'goal')
    return task.summary
      ? `Goal achieved${runs}`
      : `Goal · checks ${when || 'on request'}${runs}${limit}${next}`;
  if (task.kind === 'check')
    return `Check · looks ${when || 'on request'}${runs}${limit}${next}`;
  if (task.kind === 'event') return 'From a trigger';
  if (task.kind === 'delegation')
    return `Handed over by ${task.prompt.split(' handed you this work.')[0]}`;
  if (when)
    return `${task.clock ? 'Runs' : 'Repeats'} ${when}${runs}${limit}${next}`;
  return '';
}
export function Status({ task }: { task: Task }) {
  return (
    <span className={`status ${task.status}`}>
      <span />
      {statusLabel(task)}
    </span>
  );
}

/** A task as the server lists it. */
export type ListedTask = Task & {
  /** The conversation it runs in, when it has one. */
  threadId?: string | null;
  /** Its first steps are done without the model. */
  byHeart?: boolean;
};

/** What the owner has to do before this task's conversation can go on. */
export function taskWaits(
  task: ListedTask,
  approvals: Approval[],
  handoffs: Handoff[],
): string[] {
  const threadId = task.threadId;
  if (!threadId) return [];
  return [
    ...(approvals.some((a) => a.threadId === threadId && a.status === 'pending')
      ? ['Waiting for your approval']
      : []),
    ...(handoffs.some((h) => h.threadId === threadId && h.status === 'waiting')
      ? ['Waiting for you on the computer']
      : []),
  ];
}

export function TaskRow({
  task,
  onClick,
  waits = [],
  onWaitingClick,
}: {
  task: ListedTask;
  onClick: () => void;
  waits?: string[];
  onWaitingClick?: () => void;
}) {
  return (
    <button className="task-row" onClick={onClick}>
      <span className="task-row-icon">
        {task.status === 'completed' && !task.runCount && task.nextRunAt ? (
          <Clock3 size={19} />
        ) : task.status === 'completed' ? (
          <CheckCheck size={19} />
        ) : task.status === 'running' ? (
          <LoaderCircle className="spin" size={19} />
        ) : (
          <MessageCircle size={19} />
        )}
      </span>
      <div>
        <strong>{taskTitle(task)}</strong>
        <span>
          {taskSchedule(task) ? `${taskSchedule(task)} · ` : ''}
          {relative(task.updatedAt)}
          {task.byHeart ? ' · Knows this by heart' : ''}
        </span>
        {task.kind === 'goal' && task.summary && (
          <span className="task-summary">{task.summary}</span>
        )}
        {waits.map((text) => (
          <span
            key={text}
            className="task-wait"
            role="link"
            tabIndex={0}
            onClick={(event) => {
              event.stopPropagation();
              onWaitingClick?.();
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              event.stopPropagation();
              onWaitingClick?.();
            }}
          >
            {text}
          </span>
        ))}
      </div>
      <Status task={task} />
      <ChevronRight size={16} />
    </button>
  );
}
export function Empty({ title, text }: { title: string; text: string }) {
  return (
    <div className="large-empty">
      <Mascot hero />
      <h2>{title}</h2>
      <p>{text}</p>
    </div>
  );
}
