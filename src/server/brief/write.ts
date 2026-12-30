// What goes into a brief. No model is asked: every line is a record FullDots already has.
import type { Brief, BriefLine, BriefList } from '../../shared/brief.js';
import { instantOfWallTime, wallTime } from '../../shared/clock-schedule.js';
import type { InboxItem } from '../../shared/inbox.js';
import type { Reminder } from '../../shared/reminders.js';
import type { Task } from '../../shared/types.js';

const DAY_MS = 86_400_000;
const LINES_MAX = 6;
const TEXT_MAX = 140;
/** Plans a notification names; the Inbox has the others. */
const NAMED_MAX = 3;

export interface BriefRecords {
  /** Finished work the owner has not read, the newest first. */
  unread: readonly InboxItem[];
  /** Tasks that can run today, with the conversation they run in. */
  tasks: readonly (Pick<Task, 'kind' | 'prompt' | 'nextRunAt'> & {
    threadId: string | null;
  })[];
  /** Reminders still to come. */
  reminders: readonly Reminder[];
}

const firstLine = (text: string): string => {
  const line = Array.from(
    (text.split('\n').find((part) => part.trim()) ?? '').trim(),
  );
  return line.length > TEXT_MAX
    ? `${line
        .slice(0, TEXT_MAX - 1)
        .join('')
        .trimEnd()}…`
    : line.join('');
};

const listed = (lines: BriefLine[]): BriefList => ({
  lines: lines.slice(0, LINES_MAX),
  count: lines.length,
});

/** The midnight that ends the day of `now` on the owner's clock. */
function endOfDay(now: number, timeZone: string): number {
  const today = Date.parse(`${wallTime(now, timeZone).slice(0, 10)}T00:00:00Z`);
  const tomorrow = new Date(today + DAY_MS).toISOString().slice(0, 10);
  return instantOfWallTime(`${tomorrow}T00:00`, timeZone)!;
}

export function writeBrief(
  { unread, tasks, reminders }: BriefRecords,
  { now, since, timeZone }: { now: number; since: number; timeZone: string },
): Brief {
  const end = endOfDay(now, timeZone);
  return {
    at: now,
    since,
    finished: listed(
      unread
        .filter(({ createdAt }) => createdAt >= since)
        .map(({ createdAt, title, text, threadId }) => ({
          at: createdAt,
          title,
          text: firstLine(text),
          threadId,
        })),
    ),
    today: listed(
      [
        // A check says something only when there is something, so it is no plan for the day.
        ...tasks.flatMap(({ kind, prompt, nextRunAt, threadId }) =>
          (kind === 'repeat' || kind === 'goal') &&
          nextRunAt !== null &&
          nextRunAt < end
            ? [
                {
                  at: Math.max(nextRunAt, now),
                  title: '',
                  text: firstLine(prompt),
                  threadId,
                },
              ]
            : [],
        ),
        ...reminders
          .filter(({ at }) => at < end)
          .map(({ at, text, threadId }) => ({
            at,
            title: 'Reminder',
            text: firstLine(text),
            threadId,
          })),
      ].sort((a, b) => a.at - b.at),
    ),
  };
}

/** The brief in one or two sentences, for a notification. */
export function briefText(
  { finished, today }: Brief,
  needsYou: number,
  timeZone: string,
): string {
  const plans = today.lines
    .slice(0, NAMED_MAX)
    .map(({ at, text }) => `${wallTime(at, timeZone).slice(11)} ${text}`);
  const more = today.count - plans.length;
  return [
    ...(needsYou
      ? [`${needsYou} ${needsYou === 1 ? 'thing needs' : 'things need'} you.`]
      : []),
    ...(finished.count
      ? [
          `${finished.count} finished ${finished.count === 1 ? 'task' : 'tasks'} to read.`,
        ]
      : []),
    ...(plans.length
      ? [`Today: ${plans.join(', ')}${more > 0 ? ` and ${more} more` : ''}.`]
      : []),
  ].join(' ');
}
