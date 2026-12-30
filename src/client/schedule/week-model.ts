// A week of work that starts by itself: the runs there were, and the ones to come, worked out from
// each schedule. Nothing of its own is stored.
import { nextClockRun } from '../../shared/clock-schedule';
import type { Reminder } from '../../shared/reminders';
import type { ListedTask, RunMark } from '../../shared/types';

/** One line on a day: a task that runs then, or a reminder. */
export interface WeekEntry {
  key: string;
  /** The first time on that day. */
  at: number;
  /** How often it runs that day; an hourly task is one line. */
  count: number;
  task?: ListedTask;
  reminder?: Reminder;
  /** How the last of these runs ended; unset while they are still to come. */
  status?: RunMark['status'];
}

/** The eight midnights that bound the week `offset` weeks from this one, Monday first. */
export function weekDays(offset: number, now = Date.now()): number[] {
  const date = new Date(now);
  date.setHours(0, 0, 0, 0);
  const monday = date.getDate() - ((date.getDay() + 6) % 7) + offset * 7;
  return Array.from({ length: 8 }, (_, day) =>
    new Date(date.getFullYear(), date.getMonth(), monday + day).getTime(),
  );
}

/** Whether the task starts by itself again. */
const comes = (task: ListedTask) =>
  task.nextRunAt !== null &&
  task.status !== 'paused' &&
  task.status !== 'running';

/** The runs of a task from `start` until `end`, as the first time and how many. */
function planned(
  task: ListedTask,
  start: number,
  end: number,
): { at: number; count: number } | undefined {
  const first = task.nextRunAt!;
  const left =
    task.maxRuns === null
      ? Infinity
      : Math.max(0, task.maxRuns - task.runCount);
  if (task.clock) {
    let at = first;
    let found: { at: number; count: number } | undefined;
    for (let run = 0; at < end && run < left; run++) {
      if (at >= start)
        found = { at: found?.at ?? at, count: (found?.count ?? 0) + 1 };
      at = nextClockRun(task.clock, at);
    }
    return found;
  }
  const step = (task.intervalSeconds ?? 0) * 1000;
  if (!step)
    return first >= start && first < end ? { at: first, count: 1 } : undefined;
  const from = Math.max(0, Math.ceil((start - first) / step));
  const to = Math.min(left, Math.ceil((end - first) / step));
  return to > from ? { at: first + from * step, count: to - from } : undefined;
}

/** What each day between two of `days` holds, in the order of time. */
export function weekEntries(
  tasks: readonly ListedTask[],
  runs: readonly RunMark[],
  reminders: readonly Reminder[],
  days: readonly number[],
): WeekEntry[][] {
  return days.slice(0, -1).map((start, index) => {
    const end = days[index + 1]!;
    const inDay = (at: number) => at >= start && at < end;
    const entries: WeekEntry[] = [];
    for (const task of tasks) {
      // The oldest first, as the server lists them.
      const ran = runs.filter(
        (run) => run.taskId === task.id && inDay(run.startedAt),
      );
      if (ran.length)
        entries.push({
          key: `${task.id}:ran`,
          at: ran[0]!.startedAt,
          count: ran.length,
          task,
          status: ran.at(-1)!.status,
        });
      const next = comes(task) ? planned(task, start, end) : undefined;
      if (next) entries.push({ key: task.id, task, ...next });
    }
    for (const reminder of reminders)
      if (inDay(reminder.at))
        entries.push({
          key: reminder.id,
          at: reminder.at,
          count: 1,
          reminder,
        });
    return entries.sort((a, b) => a.at - b.at);
  });
}

/** What starts next, the soonest first. */
export function nextUp(
  tasks: readonly ListedTask[],
  reminders: readonly Reminder[],
  max = 6,
): WeekEntry[] {
  return [
    ...tasks.filter(comes).map((task) => ({
      key: task.id,
      at: task.nextRunAt!,
      count: 1,
      task,
    })),
    ...reminders.map((reminder) => ({
      key: reminder.id,
      at: reminder.at,
      count: 1,
      reminder,
    })),
  ]
    .sort((a, b) => a.at - b.at)
    .slice(0, max);
}

/** "in 3 hours", "in 2 days"; "now" once its time has come. */
export function untilText(at: number, now = Date.now()): string {
  const minutes = Math.round((at - now) / 60_000);
  if (minutes < 1) return 'now';
  const [value, unit] =
    minutes < 60
      ? [minutes, 'minute']
      : minutes < 1440
        ? [Math.round(minutes / 60), 'hour']
        : [Math.round(minutes / 1440), 'day'];
  return `in ${value} ${unit}${value === 1 ? '' : 's'}`;
}
