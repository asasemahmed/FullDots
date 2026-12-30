// The clock on the owner's wall. FullDots often runs on a server or in a container whose clock is on
// UTC, so the owner's browser says which time zone they are in.
import { WEEKDAYS, wallTime } from '../shared/clock-schedule.js';
import type { Store } from './store.js';

/** The owner's time zone; until a browser has named one, the one of this machine. */
export const ownerTimeZone = (store: Pick<Store, 'settings'>): string =>
  store.settings().timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

/**
 * "Friday 2027-01-08 09:00 (Europe/Berlin)", for a model. It says the weekday, which models get wrong
 * when they work it out from the date.
 */
export function ownerTime(now: number, timeZone: string): string {
  const [date, time] = wallTime(now, timeZone).split('T');
  const weekday = new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
  const { long } = WEEKDAYS.find(({ day }) => day === weekday)!;
  return `${long} ${date} ${time} (${timeZone})`;
}
