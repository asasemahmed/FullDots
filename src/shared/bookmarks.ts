// A parked chat: three lines that say where the owner stopped, so coming back does not start with
// reading everything again.

export const BOOKMARK_LINE_MAX = 300;
export interface BookmarkLines {
  /** Where the owner stopped. */
  stopped: string;
  /** The next small step. */
  next: string;
  /** What is still open; empty when nothing is. */
  open: string;
}
export interface Bookmark extends BookmarkLines {
  threadId: string;
  parkedAt: number;
  /** The Dot is still writing the lines. */
  writing: boolean;
  /** Why the Dot could not write them, so the owner does. */
  problem: string | null;
}
/** A parked chat in mission control. */
export interface ParkedChat {
  threadId: string;
  title: string;
  dotName: string;
  next: string;
  parkedAt: number;
}

/** The ordinary message **Continue** sends. */
export const continueMessage = ({ next, open }: BookmarkLines) =>
  [`Let’s continue. Next step: ${next}`, open && `Still open: ${open}`]
    .filter(Boolean)
    .join('\n');
