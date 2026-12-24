import { describe, expect, it } from 'vitest';
import {
  clockText,
  dayAndTime,
  instantOfWallTime,
  isClockTime,
  isTimeZone,
  nextClockRun,
  wallTime,
  type ClockSchedule,
  type Weekday,
} from '../src/shared/clock-schedule.js';

const berlin = (
  time: string,
  days: Weekday[] = [1, 2, 3, 4, 5, 6, 7],
): ClockSchedule => ({ time, days, timeZone: 'Europe/Berlin' });
const next = (clock: ClockSchedule, after: string) =>
  new Date(nextClockRun(clock, Date.parse(after))).toISOString();
/** The next `count` runs, each worked out from the one before. */
function runs(clock: ClockSchedule, after: string, count: number) {
  const found: string[] = [];
  for (let at = Date.parse(after); found.length < count;) {
    at = nextClockRun(clock, at);
    found.push(new Date(at).toISOString());
  }
  return found;
}

describe('the next run of a clock schedule', () => {
  it('is later today, or on the next chosen day', () => {
    // Berlin is one hour ahead of UTC in winter. 5 January 2026 is a Monday.
    const weekdays = berlin('08:00', [1, 2, 3, 4, 5]);
    expect(next(weekdays, '2026-01-05T06:59:59Z')).toBe(
      '2026-01-05T07:00:00.000Z',
    );
    expect(next(weekdays, '2026-01-05T07:00:00Z')).toBe(
      '2026-01-06T07:00:00.000Z',
    );
    // From Friday morning over the weekend.
    expect(next(weekdays, '2026-01-09T07:30:00Z')).toBe(
      '2026-01-12T07:00:00.000Z',
    );
    // The same weekday, a week later.
    expect(next(berlin('08:00', [1]), '2026-01-05T07:00:00Z')).toBe(
      '2026-01-12T07:00:00.000Z',
    );
  });

  it("counts days in the schedule's zone, not in UTC", () => {
    const auckland: ClockSchedule = {
      time: '07:30',
      days: [1],
      timeZone: 'Pacific/Auckland',
    };
    // Monday 07:30 in Auckland is still Sunday in UTC.
    expect(next(auckland, '2026-01-01T00:00:00Z')).toBe(
      '2026-01-04T18:30:00.000Z',
    );
    const kolkata: ClockSchedule = {
      time: '00:15',
      days: [1],
      timeZone: 'Asia/Kolkata',
    };
    expect(next(kolkata, '2026-01-01T00:00:00Z')).toBe(
      '2026-01-04T18:45:00.000Z',
    );
  });

  it('keeps the local time when daylight saving starts and ends', () => {
    // Clocks go forward on 29 March 2026 and back on 25 October 2026.
    expect(runs(berlin('08:00'), '2026-03-27T12:00:00Z', 3)).toEqual([
      '2026-03-28T07:00:00.000Z',
      '2026-03-29T06:00:00.000Z',
      '2026-03-30T06:00:00.000Z',
    ]);
    expect(runs(berlin('08:00'), '2026-10-23T12:00:00Z', 3)).toEqual([
      '2026-10-24T06:00:00.000Z',
      '2026-10-25T07:00:00.000Z',
      '2026-10-26T07:00:00.000Z',
    ]);
  });

  it('runs an hour later on the day its time is skipped', () => {
    // 02:30 does not exist on 29 March: 03:30 is the same moment on the old clock.
    expect(runs(berlin('02:30'), '2026-03-28T00:00:00Z', 3)).toEqual([
      '2026-03-28T01:30:00.000Z',
      '2026-03-29T01:30:00.000Z',
      '2026-03-30T00:30:00.000Z',
    ]);
  });

  it('runs once on the day its time comes twice', () => {
    // 02:30 comes at 00:30 UTC and again at 01:30 UTC on 25 October.
    expect(runs(berlin('02:30'), '2026-10-24T12:00:00Z', 2)).toEqual([
      '2026-10-25T00:30:00.000Z',
      '2026-10-26T01:30:00.000Z',
    ]);
    expect(
      runs(
        { time: '01:30', days: [7], timeZone: 'America/New_York' },
        '2026-10-31T00:00:00Z',
        2,
      ),
    ).toEqual(['2026-11-01T05:30:00.000Z', '2026-11-08T06:30:00.000Z']);
  });

  it('works where the clocks change by half an hour', () => {
    const lordHowe: ClockSchedule = {
      time: '02:15',
      days: [1, 2, 3, 4, 5, 6, 7],
      timeZone: 'Australia/Lord_Howe',
    };
    // 4 October 2026: 02:00 becomes 02:30, so 02:15 is skipped and 02:45 stands in for it.
    expect(next(lordHowe, '2026-10-03T12:00:00Z')).toBe(
      '2026-10-03T15:45:00.000Z',
    );
  });

  it('refuses a schedule without a day or a time', () => {
    expect(() => nextClockRun(berlin('08:00', []), 0)).toThrow('at least one');
    expect(() => nextClockRun(berlin('25:00'), 0)).toThrow('needs a time');
  });
});

it('puts a schedule into words', () => {
  expect(clockText(berlin('08:00', [1, 2, 3, 4, 5]))).toBe(
    'weekdays at 08:00 (Europe/Berlin)',
  );
  expect(clockText(berlin('08:00'), 'Europe/Berlin')).toBe(
    'every day at 08:00',
  );
  expect(clockText(berlin('09:15', [6, 7]), 'Europe/Berlin')).toBe(
    'weekends at 09:15',
  );
  expect(clockText(berlin('09:15', [2]), 'Europe/Berlin')).toBe(
    'every Tuesday at 09:15',
  );
  expect(clockText(berlin('09:15', [1, 3, 5]), 'Europe/Berlin')).toBe(
    'Mon, Wed and Fri at 09:15',
  );
});

it('finds the instant of a day and time, and back', () => {
  const at = (text: string, zone = 'Europe/Berlin') => {
    const instant = instantOfWallTime(text, zone);
    return instant === undefined ? undefined : new Date(instant).toISOString();
  };
  expect(at('2027-01-08T09:00')).toBe('2027-01-08T08:00:00.000Z');
  expect(at('2027-07-08 09:00')).toBe('2027-07-08T07:00:00.000Z');
  expect(at('2027-01-08T23:30', 'America/New_York')).toBe(
    '2027-01-09T04:30:00.000Z',
  );
  // 28 March 2027: 02:30 is skipped. 31 October 2027: 02:30 comes twice.
  expect(at('2027-03-28T02:30')).toBe('2027-03-28T01:30:00.000Z');
  expect(at('2027-10-31T02:30')).toBe('2027-10-31T00:30:00.000Z');
  for (const text of [
    '2027-02-30T09:00',
    '2027-01-08T24:00',
    '2027-01-08',
    'tomorrow at nine',
    // These name another instant than the clock on the owner's wall does.
    '2027-01-08T09:00Z',
    '2027-01-08T09:00:00+05:00',
  ])
    expect(at(text), text).toBeUndefined();
  expect(wallTime(Date.parse('2027-01-08T08:00:00Z'), 'Europe/Berlin')).toBe(
    '2027-01-08T09:00',
  );
});

it('names a day, with the year only when it is far away', () => {
  const now = Date.parse('2026-12-24T08:00:00Z');
  const say = (at: string) => dayAndTime(Date.parse(at), 'Europe/Berlin', now);
  expect(say('2027-01-08T08:00:00Z')).toBe(
    'Friday 8 January at 09:00 (Europe/Berlin)',
  );
  expect(say('2028-01-07T08:00:00Z')).toBe(
    'Friday, 7 January 2028 at 09:00 (Europe/Berlin)',
  );
});

it('knows valid times and time zones', () => {
  expect(['00:00', '08:05', '23:59'].every(isClockTime)).toBe(true);
  expect(['24:00', '8:00', '08:60', ''].some(isClockTime)).toBe(false);
  expect(isTimeZone('Europe/Berlin')).toBe(true);
  expect(isTimeZone('Mars/Olympus')).toBe(false);
});
