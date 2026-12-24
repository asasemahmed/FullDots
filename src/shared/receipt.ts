// The receipt under a reply: what the turn really did, from FullDots' own record of its tool calls.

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
  | 'switched';

export interface ReceiptLine {
  state: ReceiptState;
  text: string;
}

export interface Receipt {
  /** The reply it stands under. */
  messageId: string;
  lines: ReceiptLine[];
}
