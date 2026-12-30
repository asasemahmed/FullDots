// Makes a Dot that runs out of steps or time end its turn with a summary instead of mid-sentence.
//
// The agent loop counts model turns. Stopping it when the count is reached leaves the last turn's tool
// results unanswered: the person gets no reply at all, or one that was cut off. Instead the last turn
// the budget allows is spent without tools, with an instruction to say where things stand.
import { defineChatMiddleware } from '@tanstack/ai';

/** Shared between the timers that notice a budget running out and the loop that acts on it. */
export interface TurnBudget {
  /** Set when the turn has run out of something; the next model turn becomes the summary. */
  wrapUp?:
    'steps' | 'time' | 'cost' | 'approval' | 'handoff' | 'question' | 'circles';
  /** True once that summary turn has been started. */
  summarizing?: boolean;
}

// Models drift into the language of a web page or a tool result; name the one that counts.
const OWNER_LANGUAGE =
  "in the language of the owner's own messages (not the language of web pages, tool results or these instructions)";

export const wrapUpInstruction = (
  reason: NonNullable<TurnBudget['wrapUp']>,
): string =>
  reason === 'question'
    ? `You asked the owner a question and they answer it from their inbox, so you cannot use any more tools in this turn. Reply with a short message ${OWNER_LANGUAGE}: what you asked, and what you will do once they answer. Do not guess the answer.`
    : reason === 'circles'
      ? `You repeated the same step several times and got the same answer each time, so this turn ends here and you cannot use any more tools. Reply to the user with a short final message ${OWNER_LANGUAGE}: first that you stopped because you were going in circles, and at which step; then what you found or did before that, what is still left, and what could help. Do not claim anything succeeded without tool evidence, and do not promise to do more in this reply.`
      : otherWrapUp(reason);

const USED_UP = {
  steps: 'You have used all the steps allowed for this turn',
  time: 'The time allowed for this turn has run out',
  cost: 'This run has reached the limit the owner set for what a run may use',
};

const otherWrapUp = (reason: keyof typeof USED_UP | 'approval' | 'handoff') =>
  reason === 'approval'
    ? `An action you asked for is waiting for the owner's approval, so you cannot use any more tools in this turn. Reply with a short message ${OWNER_LANGUAGE}: what you were about to do, that it is waiting for approval, and what you will do once it is decided. Do not claim it was done.`
    : reason === 'handoff'
      ? `You stopped because the page needs the owner (a password, a verification code or a human check). You cannot use any more tools in this turn. Tell the user in one or two sentences, ${OWNER_LANGUAGE}, to open the live computer view and take control, and that you will continue once they hand it back. Never ask them to paste the secret into the chat.`
      : `${USED_UP[reason]}, so you cannot use any more tools now. Reply to the user with a short final message ${OWNER_LANGUAGE}: what you did, what is still left to do, and anything you need from them to continue. Do not claim anything succeeded without tool evidence, do not start new work, and do not promise to do more in this reply.`;

/**
 * Spends the last allowed model turn on a summary.
 *
 * With a limit of one step there is no turn to spare, so tools stay available. The summary turn is
 * also used when `budget.wrapUp` is set from outside, which is how the turn timeout asks for it.
 */
export function turnBudget(maxSteps: number, budget: TurnBudget) {
  return defineChatMiddleware({
    name: 'turn-budget',
    onConfig(ctx, config) {
      if (ctx.phase !== 'beforeModel') return;
      if (!budget.wrapUp && maxSteps > 1 && ctx.iteration >= maxSteps - 1)
        budget.wrapUp = 'steps';
      if (!budget.wrapUp) return;
      budget.summarizing = true;
      return {
        tools: [],
        systemPrompts: [
          ...config.systemPrompts,
          wrapUpInstruction(budget.wrapUp),
        ],
      };
    },
    onShouldContinue() {
      if (budget.summarizing) return false;
    },
  });
}
