// The signing folder: what a run wanted to send or change, kept back until the owner has signed it.
import type { UnseenFact } from './types.js';
import type { NewFact } from './whats-new.js';
import type { OutsideSource } from './outside-text.js';

/** One value of a held call, as the owner reads it and may change it. */
export interface HeldField {
  /** Where it is in the arguments: a JSON pointer. */
  path: string;
  label: string;
  value: string;
  editable: boolean;
  /** A secret: it is there, and it is not shown. */
  hidden?: true;
}

export interface HeldAction {
  id: string;
  /** What it does, for example "Send email in Gmail". */
  summary: string;
  /** Everything it will be called with. */
  fields: HeldField[];
  /** Sending, paying, deleting and publishing: listed first. */
  hardToUndo: boolean;
  /** Addresses and links in it that the Dot never read. */
  unseen?: UnseenFact[];
  /** What no earlier approval or signature for this Dot had. */
  whatsNew?: NewFact[];
  /** Text from outside the chat had read before. */
  outside?: OutsideSource[];
  /** The owner changed it after the Dot wrote it. */
  changed: boolean;
  createdAt: number;
  /** Too old to be signed as it is: the Dot has to look at it again. */
  expired: boolean;
}

/** What one run held. */
export interface SigningFolder {
  runId: string;
  dotId: string;
  threadId: string;
  createdAt: number;
  actions: HeldAction[];
}

export interface HeldChange {
  path: string;
  value: string;
}
