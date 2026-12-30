// The receipt under a reply: what the turn really did, from FullDots' own record of its tool calls.
import type { ChangeCount } from './take-back.js';

export type ReceiptState =
  /** FullDots did it, or saw it done. */
  | 'done'
  /** It was called and did not fail; only the other side knows what it changed. */
  | 'called'
  | 'failed'
  /** It is in the signing folder and has not been done. */
  | 'waiting'
  /** The reply says so, and nothing in the turn can have done it. */
  | 'unproven'
  /** Not an action: another model than the chosen one answered. */
  | 'switched'
  /** A private file that only a local model read. */
  | 'stayed'
  /** Private names or pictures that a hosted model did not get. */
  | 'hidden';

export interface ReceiptLine {
  state: ReceiptState;
  text: string;
  /** About a page or a file in a Space. */
  inSpace?: true;
  /** About FullDots itself, such as a routine. */
  inFullDots?: true;
  /** What a click shows: everything that left of a private file, or what a model got instead of names. */
  details?: string[];
}

export interface Receipt {
  /** The reply it stands under. */
  messageId: string;
  /** Missing on receipts from before turns had a name. */
  turnId?: string;
  lines: ReceiptLine[];
  /** The pages and files it changed, when that can still be taken back. */
  changes?: ChangeCount;
  /** How many things it changed in FullDots itself. */
  managed?: number;
}
