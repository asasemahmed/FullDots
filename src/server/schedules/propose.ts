// `propose_schedule`: the owner says what should happen again and again, and the Dot fills in the form. It
// stores nothing. The card under the reply has the button that turns the schedule on.
import { defineTool } from '@copilotkit/runtime/v2';
import { z } from 'zod';
import { WEEKDAYS, isClockTime } from '../../shared/clock-schedule.js';
import {
  PROPOSE_SCHEDULE,
  type ScheduleProposal,
} from '../../shared/schedule-proposal.js';

const UNITS = {
  minutes: 60,
  hours: 3600,
  days: 86_400,
  weeks: 604_800,
} as const;
const YEAR_SECONDS = 31_536_000;

export const proposeScheduleInput = z
  .object({
    kind: z
      .enum(['check', 'repeat'])
      .describe(
        'check: you only look, and the owner hears from you only when there is something to tell. repeat: you do the work each time and report it.',
      ),
    task: z
      .string()
      .trim()
      .min(3)
      .max(4000)
      .describe(
        'What to do in each run, in the owner\'s language, complete enough to be understood weeks from now: name the pages, links and people instead of "this". For a check also say what the owner wants to hear about.',
      ),
    time: z
      .string()
      .refine(isClockTime, 'Write the time as HH:MM.')
      .optional()
      .describe("A time of day on the owner's clock, as HH:MM."),
    days: z
      .array(z.number().int().min(1).max(7))
      .min(1)
      .max(7)
      .optional()
      .describe(
        'With `time`: the days it runs, 1 is Monday and 7 is Sunday. Leave it out for every day.',
      ),
    every: z
      .object({
        amount: z.number().int().min(1).max(100_000),
        unit: z.enum(Object.keys(UNITS) as [keyof typeof UNITS]),
      })
      .strict()
      .optional()
      .describe(
        'Instead of `time`: how long to wait between two runs, for example 30 days.',
      ),
  })
  .strict()
  .refine(({ time, every }) => !time !== !every, {
    message: 'Give either `time` or `every`.',
  })
  .refine(({ time, days }) => time || !days, {
    message: '`days` needs a `time`.',
  })
  .refine(
    ({ every }) => !every || every.amount * UNITS[every.unit] <= YEAR_SECONDS,
    { message: 'Wait at most one year between two runs.' },
  );

export function proposeScheduleTool(deps: {
  timeZone: () => string;
  /** Throws when the turn was stopped. */
  check: () => void;
}) {
  return defineTool({
    name: PROPOSE_SCHEDULE,
    description:
      'Propose work that repeats, when the owner asks for something every day, each Monday, regularly, or wants you to keep an eye on something. The owner gets a card with a button that turns it on. When they name a day but no time, use 08:00. For a single reminder use set_reminder instead.',
    parameters: proposeScheduleInput,
    execute: async ({ kind, task, time, days, every }) => {
      deps.check();
      const chosen = new Set<number>(days ?? WEEKDAYS.map(({ day }) => day));
      const proposal: ScheduleProposal = {
        kind,
        prompt: task,
        clock: time
          ? {
              time,
              days: WEEKDAYS.map(({ day }) => day).filter((day) =>
                chosen.has(day),
              ),
              timeZone: deps.timeZone(),
            }
          : null,
        intervalSeconds: every ? every.amount * UNITS[every.unit] : null,
      };
      return {
        status: 'proposed' as const,
        proposal,
        note: 'It is not on yet. The owner sees a card with what you will do, when, and the button "Turn on". Finish with one short sentence that points to it, and do not repeat what the card says.',
      };
    },
  });
}
