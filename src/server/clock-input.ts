// A time of day on chosen days, as a request sends it.
import { z } from 'zod';
import {
  isClockTime,
  isTimeZone,
  type Weekday,
} from '../shared/clock-schedule.js';

export const clockInput = z
  .object({
    time: z.string().refine(isClockTime, 'Enter a time as HH:MM.'),
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1, 'Choose at least one day.')
      .max(7)
      .transform(
        (days) => [...new Set(days)].sort((a, b) => a - b) as Weekday[],
      ),
    timeZone: z.string().max(100).refine(isTimeZone, 'Unknown time zone.'),
  })
  .strict();
