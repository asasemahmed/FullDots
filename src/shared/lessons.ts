// Lessons with proof: a rule a Dot takes from the owner's changes to its text. The owner sees what it would
// do to older pages of the Dot before it is kept.
import { PROPOSAL_MAX } from './notes.js';

/** Kept as one line in the note of the Dot. */
export const LESSON_MAX = PROPOSAL_MAX;
/** The older pages a lesson is tried on. */
export const LESSON_PAGES = 3;

export interface Lesson {
  dotName: string;
  /** Null when the changes hold nothing that would help in other documents. */
  text: string | null;
  /** Lines the owner changed. */
  changedLines: number;
}

/** One older page as it is, and as the Dot would write it with the lesson. The page itself stays as it is. */
export interface LessonTrial {
  pageId: string;
  title: string;
  before: string;
  after: string;
}
