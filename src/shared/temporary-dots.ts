// Dots that are there for one job. After so many days, or once it has used so many tokens, such a Dot is
// paused, and the owner says if it stays.
const DAY_MS = 86_400_000;

export const TEMPORARY_DAYS_MAX = 90;
export const TEMPORARY_TOKENS_MIN = 20_000;
export const TEMPORARY_TOKENS_MAX = 20_000_000;

/** How long a Dot stays, as it is asked for. */
export interface Stay {
  days: number;
  tokens: number;
}

/** A Dot that is there for a while only. */
export interface Temporary {
  endsAt: number;
  tokens: number;
  /** When FullDots paused it; null while it is still at work. */
  endedAt: number | null;
}

export const endOf = ({ days }: Stay, now: number) => now + days * DAY_MS;

/** No date in it: the owner can answer tomorrow, and then the days begin tomorrow. */
export const stayText = ({ days, tokens }: Stay) =>
  `For ${days} ${days === 1 ? 'day' : 'days'}, or until it has used ${tokens.toLocaleString('en-US')} tokens. Then it is paused, and you say if it stays.`;
