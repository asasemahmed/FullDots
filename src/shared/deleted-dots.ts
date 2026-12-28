// A deleted Dot is out of sight and does nothing, and can come back for a while. Then it goes for good.
import type { Dot } from './types.js';

export const DELETED_KEPT_DAYS = 30;
/** When a Dot that was deleted at this time goes for good. */
export const goesAt = (deletedAt: number) =>
  deletedAt + DELETED_KEPT_DAYS * 86_400_000;

export interface DeletedDot extends Pick<
  Dot,
  'id' | 'name' | 'color' | 'species' | 'gear'
> {
  deletedAt: number;
  chats: number;
  /** It had a computer, whose files and sign-ins FullDots does not delete. */
  computer?: boolean;
}

/** The answer when a Dot is brought back. */
export interface RestoredDot {
  /** Where it answered before and does not again: "Slack", "Telegram". */
  stillOff: string[];
}

/** What goes along with a Dot, for the owner to see before they delete it. */
export interface DotBelongings {
  chats: number;
  /** Work it does by itself, that is on or paused. */
  routines: number;
  triggers: number;
  /** The names of the teams it leads. */
  leads: string[];
  /** Where people write to it: "Slack", "Telegram". */
  channels: string[];
  working: boolean;
  /** It has a computer. */
  computer: boolean;
}

/** What is still there when a Dot is gone for good. */
export const staysText = (computer: boolean) =>
  computer
    ? 'Its pages stay, and so do the files and website sign-ins on its computer.'
    : 'Its pages stay.';

const count = (n: number, one: string, many = `${one}s`) =>
  n ? [`${n.toLocaleString('en-US')} ${n === 1 ? one : many}`] : [];

/** "12 chats, 2 routines and 1 trigger"; empty for a Dot that has nothing. */
export function belongingsText({
  chats,
  routines,
  triggers,
}: DotBelongings): string {
  const parts = [
    ...count(chats, 'chat'),
    ...count(routines, 'routine'),
    ...count(triggers, 'trigger'),
  ];
  return parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
    : (parts[0] ?? '');
}
