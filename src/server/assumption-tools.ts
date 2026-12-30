// `list_assumptions`: a Dot that had to guess to finish says what it guessed. The owner sees a short
// list under the reply, with Right and Change. It asks nothing, waits for nothing and unlocks nothing.
import { defineTool } from '@copilotkit/runtime/v2';
import { z } from 'zod';
import {
  ASSUMPTION_ABOUT,
  ASSUMPTION_TEXT_MAX,
  ASSUMPTIONS_MAX,
} from '../shared/assumptions.js';
import type { TurnSource } from '../shared/types.js';
import type { AssumptionStore } from './assumption-store.js';

const line = z.string().trim().min(1).max(ASSUMPTION_TEXT_MAX);

export const listAssumptionsInput = z
  .object({
    assumptions: z
      .array(
        z
          .object({
            guess: line.describe(
              'What you went with, as a short statement: "Prices in euro", "Daniel is Daniel Roth from Studio Roth".',
            ),
            reason: line.describe(
              'Why, in one short sentence: "Your last quote was in euro", "You did not say".',
            ),
            about: z
              .enum(ASSUMPTION_ABOUT)
              .describe('What a wrong guess would touch.'),
          })
          .strict(),
      )
      .min(1)
      .max(ASSUMPTIONS_MAX),
  })
  .strict();

/** Work the owner did not watch, so its guesses also go to the inbox with its result. */
const BACKGROUND: readonly (TurnSource | 'chat')[] = [
  'task',
  'trigger',
  'delegation',
  'question',
];

export function listAssumptionsTool(deps: {
  assumptions: Pick<AssumptionStore, 'add'>;
  dotId: string;
  threadId: string;
  source: TurnSource | 'chat';
  check: () => void;
}) {
  let shown = 0;
  return defineTool({
    name: 'list_assumptions',
    description: `Show the owner what you had to guess to finish their work: up to ${ASSUMPTIONS_MAX} short guesses, each with its reason. They appear in a list under your reply, where the owner can confirm or change each one. Only for finished work with a real guess that would change the result.`,
    parameters: listAssumptionsInput,
    execute: async ({ assumptions }) => {
      deps.check();
      if (shown + assumptions.length > ASSUMPTIONS_MAX)
        return {
          error: `The owner sees at most ${ASSUMPTIONS_MAX} guesses for one piece of work. Keep to the ones already listed.`,
        };
      shown += assumptions.length;
      return {
        status: 'shown' as const,
        assumptions: deps.assumptions
          .add({
            threadId: deps.threadId,
            dotId: deps.dotId,
            background: BACKGROUND.includes(deps.source),
            assumptions,
          })
          .map(({ id, about, guess, reason }) => ({
            id,
            about,
            guess,
            reason,
          })),
        note: 'The owner sees this list under your reply. Do not repeat it: finish with your answer.',
      };
    },
  });
}

export const listAssumptionsPrompt = `When the owner's request left something open and you had to guess to finish the work, call \`list_assumptions\` once, just before your final reply: at most ${ASSUMPTIONS_MAX} guesses that would change the result if they were wrong, such as an amount, a currency, a date, who is meant, the audience or the scope. Work first and list your guesses after; ask beforehand only when a wrong guess could not be undone. Do not call it when you guessed nothing, for a question you only answered, or for style and wording. When a message says "You assumed ... Use this instead ...", change only what depends on that guess and leave the rest as it is.`;
