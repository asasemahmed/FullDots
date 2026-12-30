// Tables, comparisons and charts in a reply: which turns get the instructions for them, and what a model
// reads of earlier ones.
import type { Dot, TurnSource } from '../shared/types.js';
import { replyAsMarkdown } from '../shared/reply-parts/as-text.js';
import { isVoiceReceiptPrompt } from '../shared/voice-receipt.js';
import { runsAtHome } from './model-providers.js';

interface Asked {
  id: string;
  role: string;
  metadata?: unknown;
}
/** Turns that go on with what was asked before: after an approval, an answer, or the work of another Dot. */
const GOES_ON: readonly string[] = [
  'approval',
  'question',
  'connector',
  'handoff',
  'signing',
  'delegation',
  'relay',
] satisfies TurnSource[];

/** The owner asked by voice and hears the answer. */
export const SPOKEN = { spoken: true } as const;
export const wasSpoken = (messages: readonly Asked[]): boolean =>
  !!(
    messages.findLast(({ role }) => role === 'user')?.metadata as
      Origin | undefined
  )?.spoken;

/** Only where the owner reads the reply in FullDots: not in Slack, by voice, or for another Dot. */
export function mayDraw({
  dot,
  model,
  forTeammate,
  messages,
}: {
  dot: Pick<Dot, 'richReplies'>;
  /** The model that answers. */
  model: { baseURL: string; model: string };
  /** Works for a Dot that handed it something. */
  forTeammate: boolean;
  messages: readonly Asked[];
}): boolean {
  const { source, spoken } = (messages.findLast(
    ({ role, metadata }) =>
      role === 'user' &&
      !GOES_ON.includes(String((metadata as Origin | undefined)?.source)),
  )?.metadata ?? {}) as Origin;
  const last = messages.findLast(({ role }) => role === 'user');
  return (
    !forTeammate &&
    // Scheduled work, a trigger or a channel began it.
    (source === undefined || source === 'chat') &&
    !spoken &&
    // What the Dot notes after a call.
    !(last && isVoiceReceiptPrompt(last)) &&
    // Small models on the owner's own computer have not been tried with it.
    (dot.richReplies ?? !runsAtHome(model.baseURL, model.model))
  );
}
interface Origin {
  source?: unknown;
  spoken?: unknown;
}

/** The messages with a text in place of every drawing, so that a model does not copy how it is written. */
export const withoutDrawings = <T extends { role: string; content?: unknown }>(
  messages: readonly T[],
): T[] =>
  messages.map((message) => {
    if (message.role !== 'assistant' || typeof message.content !== 'string')
      return message;
    const content = replyAsMarkdown(message.content);
    return content === message.content ? message : { ...message, content };
  });
