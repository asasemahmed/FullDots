// The morning brief: what finished, what needs the owner and what is planned, at a time the owner picked.
// FullDots puts it together from its own records; no model writes it and no Dot reads another Dot's chats.
import type { ClockSchedule } from './clock-schedule.js';

export interface BriefLine {
  /** When it finished, or when it is planned. */
  at: number;
  /** Who did it; empty for something that is planned. */
  title: string;
  text: string;
  /** The conversation to open; null for a reminder the owner wrote. */
  threadId: string | null;
}

/** The first lines, and how many there are in all. */
export interface BriefList {
  lines: BriefLine[];
  count: number;
}

export interface Brief {
  at: number;
  /** What finished before this was in an earlier brief. */
  since: number;
  finished: BriefList;
  today: BriefList;
}

export interface MorningBrief {
  /** The days and the time it comes; null while it is off. */
  clock: ClockSchedule | null;
  /** The brief the owner has not closed yet. */
  latest: Brief | null;
}
