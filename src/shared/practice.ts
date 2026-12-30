// Quiet practice: a Dot tries a job the owner still does, and may ask for the job once it has proof.

/**
 * practising: the Dot tries, nothing else. offered: it has the proof and asks once. accepted: the
 * owner lets it write drafts for this job. declined: the owner said no, and it does not ask again.
 */
export type PracticeStatus = 'practising' | 'offered' | 'accepted' | 'declined';
export type PracticeVerdict = 'good' | 'not_yet';

/** Tries the owner has judged, each on a different page, before a Dot may ask for the job. */
export const PRACTICE_TRIES_NEEDED = 3;
/** The latest tries that must all be good before a Dot may ask. */
export const PRACTICE_GOOD_IN_A_ROW = 2;
/** Practice is extra model use, so each Dot gets this many tries a day (UTC). */
export const PRACTICE_TRIES_PER_DAY = 10;
export const PRACTICE_MAX_NOTES = 10;

export interface PracticeTry {
  id: string;
  jobId: string;
  /** The page with the owner's version. */
  pageId: string;
  pageTitle: string;
  /** The pages the Dot was given. Never the owner's version. */
  noteIds: string[];
  status: 'writing' | 'ready' | 'judged' | 'failed';
  /** What the Dot wrote, saved before anything compares it with the owner's version. */
  attempt: string;
  /** The owner's version when it was judged. */
  ownerText: string | null;
  verdict: PracticeVerdict | null;
  /** The owner's own words about this try, given to the Dot next time. */
  comment: string;
  changedLines: number | null;
  error: string | null;
  createdAt: number;
  judgedAt: number | null;
}

export interface PracticeJob {
  id: string;
  spaceId: string;
  dotId: string;
  name: string;
  /** What the job is, in the owner's words. */
  instructions: string;
  status: PracticeStatus;
  createdAt: number;
  /** Newest first. */
  tries: PracticeTry[];
}
