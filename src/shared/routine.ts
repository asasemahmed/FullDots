// Routines: the work a Dot does by itself, as its owner reads about it.
import { clockText, type ClockSchedule } from './clock-schedule.js';
import type { TaskKind } from './types.js';

/** The kinds an owner sets up. The others come from a trigger or from another Dot. */
export const ROUTINE_KINDS = ['once', 'repeat', 'check', 'goal'] as const;
export type RoutineKind = (typeof ROUTINE_KINDS)[number];
export const isRoutineKind = (kind: TaskKind): kind is RoutineKind =>
  (ROUTINE_KINDS as readonly string[]).includes(kind);

export const ROUTINE_KIND_TEXT: Record<RoutineKind, string> = {
  once: 'Runs one time',
  repeat: 'Does the work each time and reports it',
  check: 'Only looks, and tells you when there is something',
  goal: 'Works on it until it is reached',
};

/** In the largest unit that fits evenly, so 90 minutes does not read as 2 hours. */
export const intervalText = (seconds: number) =>
  seconds % 86_400 === 0
    ? `${seconds / 86_400} day${seconds > 86_400 ? 's' : ''}`
    : seconds % 3600 === 0
      ? `${seconds / 3600} hr`
      : `${Math.round(seconds / 60)} min`;

/** "weekdays at 08:00" or "every 3 hr"; empty when it does not repeat. */
export const repeatText = (
  {
    clock,
    intervalSeconds,
  }: { clock: ClockSchedule | null; intervalSeconds: number | null },
  localZone?: string,
) =>
  clock
    ? clockText(clock, localZone)
    : intervalSeconds
      ? `every ${intervalText(intervalSeconds)}`
      : '';
