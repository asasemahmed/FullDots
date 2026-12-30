// What a Dot had to guess to finish a piece of work, as the API and the chat card use it.

/** More than this is not a list of guesses but a sign that the Dot should have asked. */
export const ASSUMPTIONS_MAX = 5;
export const ASSUMPTION_TEXT_MAX = 200;
/** What a wrong guess would touch. The first ones hurt most, so the list starts with them. */
export const ASSUMPTION_ABOUT = ['money', 'date', 'person', 'other'] as const;
export type AssumptionAbout = (typeof ASSUMPTION_ABOUT)[number];

export interface Assumption {
  id: string;
  threadId: string;
  dotId: string;
  about: AssumptionAbout;
  /** What the Dot went with, such as "Prices in euro". */
  guess: string;
  /** Why, such as "Your last quote was in euro". */
  reason: string;
  /** null while the owner has not said anything. */
  answer: 'right' | 'changed' | null;
  /** What the owner wants instead. */
  changedTo: string | null;
  createdAt: number;
}

/** The ordinary chat message that corrects one guess. */
export const changeMessage = (guess: string, instead: string) =>
  `You assumed: ${guess}\nUse this instead: ${instead.trim()}\n\nChange only what depends on it and leave the rest as it is.`;

/** The line a guess becomes in the Dot's note when the owner wants it from now on. */
export const assumptionNote = (guess: string) =>
  `Unless told otherwise: ${guess}`;
