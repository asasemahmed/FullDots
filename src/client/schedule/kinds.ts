// The kinds of work an owner can schedule, in the words of the form.
import type { TaskKind } from '../../shared/types';

export type ScheduleKind = Exclude<TaskKind, 'event' | 'delegation'>;

export const SCHEDULE_KINDS: Record<
  ScheduleKind,
  {
    label: string;
    hint: string;
    /** Above the text of the task. */
    ask: string;
    example?: string;
    /** Above the interval or time of day. */
    repeat: string;
    /** What the owner should know before it starts. */
    about?: string;
  }
> = {
  once: {
    label: 'Once',
    hint: 'Runs one time.',
    ask: 'Task to revisit',
    repeat: '',
  },
  repeat: {
    label: 'Repeat',
    hint: 'Runs again on a schedule.',
    ask: 'Task to revisit',
    repeat: 'Repeat after each run',
  },
  check: {
    label: 'Check',
    hint: 'Only looks, and tells you when there is something.',
    ask: 'What to look at, and what you want to hear about',
    example:
      'Look at the status page of our host and at the support page in this Space. Tell me about outages, and about questions older than a day.',
    repeat: 'Look again after each run',
    about:
      'It can read pages, files and connectors, and has no tools to change or send anything. News comes to your Inbox. A run without news only shows in the history of the task.',
  },
  goal: {
    label: 'Goal',
    hint: 'Keeps working until the Dot says it is done.',
    ask: 'Goal',
    example:
      'Keep the release notes in the Launch space up to date with every merged change.',
    repeat: 'Check on the goal',
    about:
      'Each check is a turn in this conversation. The Dot closes the goal itself when it is achieved, or it stops at the run limit.',
  },
};

export const isScheduleKind = (kind: TaskKind): kind is ScheduleKind =>
  Object.hasOwn(SCHEDULE_KINDS, kind);
