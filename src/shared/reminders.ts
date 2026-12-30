// A reminder: one line the owner wants to hear at a time. A Dot sets it with `set_reminder`, or the
// owner writes it in the Inbox. When the time comes FullDots says it itself; no model is asked.
import { instantOfWallTime, wallTime } from './clock-schedule.js';

export interface Reminder {
  id: string;
  text: string;
  /** When to say it, in ms. */
  at: number;
  /** The Dot that set it; null when the owner did. */
  dotId: string | null;
  /** The conversation it was set in; null for the owner's own, or when that conversation is gone. */
  threadId: string | null;
  createdAt: number;
  /** When it was said; null while it is still to come. */
  toldAt: number | null;
}

export interface Reminders {
  /** Said and not done yet, the newest first. */
  due: Reminder[];
  /** Still to come, the next one first. */
  coming: Reminder[];
}

export const REMINDER_TEXT_MAX = 500;
/** Reminders not done yet that FullDots keeps at most. */
export const REMINDERS_MAX = 200;
export const REMINDER_DAYS_AHEAD = 3660;

const MORNING = '09:00';

/** The next morning at nine, for "remind me tomorrow". */
export function tomorrowMorning(now: number, timeZone: string): number {
  const today = Date.parse(`${wallTime(now, timeZone).slice(0, 10)}T00:00:00Z`);
  const tomorrow = new Date(today + 86_400_000).toISOString().slice(0, 10);
  return instantOfWallTime(`${tomorrow}T${MORNING}`, timeZone)!;
}
