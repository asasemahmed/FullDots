// `ask_owner`: a Dot working in the background asks the owner a question. Like `request_approval`
// it is answered by the approval gate (src/server/approval-gate.ts), which stores the question and
// wraps up the turn; the placeholder executor below never runs while the gate is installed. A
// question unlocks nothing: the answer only starts a new turn in the same thread.
import { defineTool } from '@copilotkit/runtime/v2';
import { z } from 'zod';
import { PREPARED_MAX, type PreparedAnswer } from '../shared/inbox.js';

const preparedAnswer = z
  .object({
    answer: z
      .string()
      .trim()
      .min(1)
      .max(60)
      .describe('The answer in a few words, as it stands on the button.'),
    difference: z
      .string()
      .trim()
      .min(1)
      .max(240)
      .describe(
        'One sentence that says what is different in this version. The owner reads it instead of comparing the texts.',
      ),
    title: z.string().trim().min(1).max(160).describe('Title of the page.'),
    text: z
      .string()
      .trim()
      .min(1)
      .max(12_000)
      .describe('The complete text in Markdown, ready to use.'),
  })
  .strict() satisfies z.ZodType<PreparedAnswer>;

export const askOwnerInput = z
  .object({
    question: z
      .string()
      .trim()
      .min(1)
      .max(1000)
      .describe(
        'The question, in one or two sentences the owner can answer without opening the conversation. Never ask for a password or a code.',
      ),
    answers: z
      .array(preparedAnswer)
      .min(2)
      .max(PREPARED_MAX)
      .optional()
      .describe(
        'Only when your work is a text: the finished text for each likely answer.',
      ),
  })
  .strict();

/** What the gate returns to the model once the question is stored. */
export interface QuestionResult {
  status: 'question';
  questionId: string;
  note: string;
}

export function askOwnerTool() {
  return defineTool({
    name: 'ask_owner',
    description:
      "Ask the owner a question you genuinely cannot decide yourself while you work in the background (a choice between options, a missing detail only they know). The question goes to the owner's inbox. After calling it, stop using tools and summarize: you will be resumed in this conversation with the answer, or told that there is none.",
    parameters: askOwnerInput,
    execute: async () => ({
      error: 'This tool is handled by the approval system.',
    }),
  });
}

const ABOUT_QUESTIONS =
  'Do not ask about things you can reasonably decide yourself. When the owner wants a text from you and it depends on the answer, first write the whole text for each of the two or three likely answers and pass them as `answers`: the owner then picks finished work, and FullDots saves the one they choose as a page. Leave `answers` out when the versions would hardly differ, when you cannot guess the likely answers, or when the work is not a text.';

/** What a background turn adds to the system prompt. `lead` is the Dot that reads the reply, if there is one. */
export const askOwnerPrompt = (lead?: string): string =>
  `You are working in the background and the owner is not watching this conversation. ${
    lead
      ? `You work for ${lead}. What ${lead} can know, ask in your reply. Use ask_owner only for a decision that only the owner can make: call \`ask_owner({ question })\` once and stop.`
      : 'When you need a decision or a detail only the owner can give, call `ask_owner({ question })` once and stop; do not ask in your reply text.'
  } ${ABOUT_QUESTIONS}`;
