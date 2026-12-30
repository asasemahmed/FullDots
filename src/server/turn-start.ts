// What a turn goes back to. A card, a question or a new connector only lets earlier work go on, and who started
// that work decides what the turn may do and what it counts for.
import type { Message } from '@ag-ui/core';
import {
  TURN_SOURCES,
  type TurnMetadata,
  type TurnSource,
} from '../shared/types.js';
import type { TeamStore } from './team-store.js';

export interface TurnStart {
  /** The message that started the work. */
  id: string;
  /** 'chat' for the owner's own words. */
  source: TurnSource | 'chat';
  ref?: string;
  /** The note about a call that has ended, which FullDots writes itself. */
  receipt: boolean;
  /** What the work went on after since then, the newest first. */
  after: TurnSource[];
}

/** The id of the tool call that an approval or a connector was asked for with. */
type CallOf = (ref: string) => string | null | undefined;

const ASKED: readonly TurnSource[] = ['approval', 'connector'];
const WENT_ON: readonly TurnSource[] = [
  ...ASKED,
  'handoff',
  'question',
  'signing',
  'relay',
];

/**
 * The message that started this turn, or the work that it goes on with after one of `through`. Behind an
 * approval that is the message before the call that asked: the owner may have written something else since.
 */
export function turnStart(
  messages: readonly Message[],
  callOf: CallOf,
  through: readonly TurnSource[] = ASKED,
): TurnStart | undefined {
  const after: TurnSource[] = [];
  let before = messages;
  for (;;) {
    const at = before.findLastIndex(({ role }) => role === 'user');
    if (at < 0) return undefined;
    const message = before[at]!;
    const { source, ref, opendotsSource } =
      (message as { metadata?: Partial<TurnMetadata> }).metadata ?? {};
    if (opendotsSource || !source || !through.includes(source))
      return {
        id: message.id,
        source: source && TURN_SOURCES.includes(source) ? source : 'chat',
        ...(ref ? { ref } : {}),
        receipt: !!opendotsSource,
        after,
      };
    after.push(source);
    let end = at;
    if (ASKED.includes(source)) {
      const call = ref && callOf(ref);
      end = before.findLastIndex(
        (item, index) =>
          index < at &&
          item.role === 'assistant' &&
          !!item.toolCalls?.some(({ id }) => id === call),
      );
      if (end < 0) return undefined;
    }
    before = before.slice(0, end);
  }
}

const OWNER = 'owner:';
const CHANNEL = 'channel:';
/** True for work that began with the owner's own words; false for a routine, a trigger or a channel. */
export const isOwnersWork = (work: string | null | undefined): boolean =>
  !!work?.startsWith(OWNER);
/** The owner reads the replies to this work, in the chat or in Slack or Telegram. */
export const ownerReads = (work: string): boolean =>
  isOwnersWork(work) || work.startsWith(CHANNEL);

/** The work that what this turn sends to other Dots belongs to. See Delegation.work. */
export function workOfTurn({
  threadId,
  runId,
  messages,
  team,
  callOf,
}: {
  threadId: string;
  runId: string;
  messages: readonly Message[];
  team: Pick<TeamStore, 'runningIn' | 'get'>;
  callOf: CallOf;
}): string {
  const running = team.runningIn(threadId);
  if (running) return running.work ?? `auto:${threadId}:${running.id}`;
  const start = turnStart(messages, callOf, WENT_ON);
  if (!start || start.receipt) return `auto:${threadId}:${runId}`;
  const own = `${OWNER}${threadId}:${runId}`;
  if (start.source === 'chat') return own;
  const work =
    (start.source === 'delegation' && start.ref && team.get(start.ref)?.work) ||
    `${start.source === 'channel' ? CHANNEL : 'auto:'}${threadId}:${start.id}`;
  // What the owner decides or answers on the way is a new word of theirs.
  return isOwnersWork(work) && start.after.some((source) => source !== 'relay')
    ? own
    : work;
}
