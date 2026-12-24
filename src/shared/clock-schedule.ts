// "Weekdays at 08:00 in Berlin": a repeat bound to the clock on the wall. The next run is worked out
// from the schedule and the last instant, never from how long a run took, so it cannot drift.

/** Monday is 1 and Sunday is 7, as in ISO 8601. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export interface ClockSchedule {
  /** 24-hour local time, `HH:MM`. */
  time: string;
  /** The days it runs on, ascending. */
  days: Weekday[];
  /** IANA time zone, for example `Europe/Berlin`. */
  timeZone: string;
}

export const WEEKDAYS: { day: Weekday; short: string; long: string }[] = [
  { day: 1, short: 'Mon', long: 'Monday' },
  { day: 2, short: 'Tue', long: 'Tuesday' },
  { day: 3, short: 'Wed', long: 'Wednesday' },
  { day: 4, short: 'Thu', long: 'Thursday' },
  { day: 5, short: 'Fri', long: 'Friday' },
  { day: 6, short: 'Sat', long: 'Saturday' },
  { day: 7, short: 'Sun', long: 'Sunday' },
];

const DAY_MS = 86_400_000;
const TIME = /^([01]\d|2[0-3]):([0-5]\d)$/;

const formatters = new Map<string, Intl.DateTimeFormat>();
/** Throws a RangeError for a zone this system does not know. */
function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    formatters.set(timeZone, format);
  }
  return format;
}

export function isTimeZone(timeZone: string): boolean {
  try {
    formatter(timeZone);
    return true;
  } catch {
    return false;
  }
}

export const isClockTime = (time: string) => TIME.test(time);

/** What the clock on the wall shows at `instant`, written as if it were UTC. */
function wallClock(instant: number, timeZone: string): number {
  const part = Object.fromEntries(
    formatter(timeZone)
      .formatToParts(instant)
      .map(({ type, value }) => [type, Number(value)]),
  ) as Record<string, number>;
  return Date.UTC(
    part.year,
    part.month - 1,
    part.day,
    part.hour,
    part.minute,
    part.second,
  );
}

/**
 * The instant a wall clock shows `wall`. When the clocks go back and the time comes twice, the first
 * one counts. When they go forward and the time is skipped, it is as much later as the clocks moved
 * (02:30 becomes 03:30).
 */
function instantOf(wall: number, timeZone: string): number {
  const offsetAt = (instant: number) => wallClock(instant, timeZone) - instant;
  const before = offsetAt(wall - DAY_MS);
  const after = offsetAt(wall + DAY_MS);
  const matches = [wall - before, wall - after].filter(
    (instant) => wallClock(instant, timeZone) === wall,
  );
  return matches.length ? Math.min(...matches) : wall - before;
}

/** The date and time on the wall as `YYYY-MM-DDTHH:MM`, the way a date field holds it. */
export const wallTime = (instant: number, timeZone: string): string =>
  new Date(wallClock(instant, timeZone)).toISOString().slice(0, 16);

const WALL_TIME = /^(\d{4}-\d{2}-\d{2})[T ]([01]\d|2[0-3]):([0-5]\d)$/;
/**
 * The instant a wall clock shows `text` (`YYYY-MM-DDTHH:MM`), or undefined when there is no such day
 * or time. A text with a time zone in it is not taken: it would mean another instant.
 */
export function instantOfWallTime(
  text: string,
  timeZone: string,
): number | undefined {
  const [, date, hours, minutes] = WALL_TIME.exec(text.trim()) ?? [];
  if (!date) return undefined;
  const midnight = Date.parse(`${date}T00:00:00Z`);
  // 31 February would become a day in March.
  if (
    Number.isNaN(midnight) ||
    new Date(midnight).toISOString().slice(0, 10) !== date
  )
    return undefined;
  return instantOf(
    midnight + Number(hours) * 3_600_000 + Number(minutes) * 60_000,
    timeZone,
  );
}

/** The first run after `after` (exclusive), in ms. */
export function nextClockRun(clock: ClockSchedule, after: number): number {
  const [, hours, minutes] = TIME.exec(clock.time) ?? [];
  if (!hours || !clock.days.length)
    throw new Error('A clock schedule needs a time and at least one day.');
  const second = Math.floor(after / 1000) * 1000;
  const today = Math.floor(wallClock(second, clock.timeZone) / DAY_MS) * DAY_MS;
  // One day back as well: a skipped time can move past midnight.
  for (let offset = -1; offset <= 8; offset++) {
    const midnight = today + offset * DAY_MS;
    const weekday = (new Date(midnight).getUTCDay() || 7) as Weekday;
    if (!clock.days.includes(weekday)) continue;
    const instant = instantOf(
      midnight + Number(hours) * 3_600_000 + Number(minutes) * 60_000,
      clock.timeZone,
    );
    if (instant > after) return instant;
  }
  throw new Error('No next run was found for this schedule.');
}

/** "weekdays", "every day", "weekends" or "Mon, Wed and Fri". */
function daysText(days: Weekday[]): string {
  const key = days.join('');
  if (key === '1234567') return 'every day';
  if (key === '12345') return 'weekdays';
  if (key === '67') return 'weekends';
  const names = WEEKDAYS.filter(({ day }) => days.includes(day)).map(
    ({ short, long }) => (days.length === 1 ? `every ${long}` : short),
  );
  return names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** The schedule in words. The zone is left out where it is `localZone`, the reader's own. */
export function clockText(clock: ClockSchedule, localZone?: string): string {
  const zone = clock.timeZone === localZone ? '' : ` (${clock.timeZone})`;
  return `${daysText(clock.days)} at ${clock.time}${zone}`;
}

/** "Friday 8 January at 09:00 (Europe/Berlin)", with the year when that is not clear without it. */
export function dayAndTime(at: number, timeZone: string, now = at): string {
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    ...(Math.abs(at - now) > 300 * DAY_MS ? { year: 'numeric' as const } : {}),
  }).format(at);
  return `${day} at ${wallTime(at, timeZone).slice(11)} (${timeZone})`;
}

/** When a repeat runs next, in words: a date in the schedule's own zone, or how long an interval waits. */
export function runTimeText(
  at: number,
  clock: ClockSchedule | null,
  now: number,
): string {
  if (clock) return dayAndTime(at, clock.timeZone);
  const minutes = Math.max(1, Math.round((at - now) / 60_000));
  return minutes < 60
    ? `in ${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`
    : `in about ${Math.round(minutes / 60)} ${Math.round(minutes / 60) === 1 ? 'hour' : 'hours'}`;
}
