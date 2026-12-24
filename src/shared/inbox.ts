// The owner's inbox and mission control, as the API returns them. Questions come from a Dot's
// `ask_owner` call; results are written once when a background turn finishes; memory items are a
// Dot's proposal for its note (`remember_preference`), kept or dropped by the owner. Approvals and
// handoffs keep their own tables and are listed beside them.
import type {
  Approval,
  DotColor,
  DotGear,
  DotSpecies,
  Handoff,
  TurnSource,
} from './types.js';
import type { Assumption } from './assumptions.js';
import type { ParkedChat } from './bookmarks.js';
import type { MorningBrief } from './brief.js';
import type { Receipt } from './receipt.js';
import type { Reminders } from './reminders.js';
import type { SigningFolder } from './signing.js';
import type { VoiceNote } from './voice-notes.js';

export type InboxKind = 'question' | 'result' | 'memory';

/** The most answers a Dot may prepare for one question. */
export const PREPARED_MAX = 3;

/** A likely answer to a question, with the finished text the Dot wrote for it. */
export interface PreparedAnswer {
  answer: string;
  /** What sets this version apart from the others. */
  difference: string;
  title: string;
  /** Markdown. It becomes a page when the owner chooses it. */
  text: string;
}

export interface InboxItem {
  id: string;
  kind: InboxKind;
  dotId: string;
  threadId: string;
  /** The team run that produced this item (named teams, later); null otherwise. */
  teamRunId: string | null;
  /** Short, written by the server: never the prompt or the result text. */
  title: string;
  /** The question, an excerpt of the Dot's final reply, or the line a Dot proposes to remember. */
  text: string;
  /** A result the owner asked to hear about: what a check found. */
  news?: true;
  createdAt: number;
  readAt: number | null;
  archivedAt: number | null;
  /** Versions to choose from; only on questions that have any. */
  answers?: PreparedAnswer[];
  /** The owner's answer to a question. */
  answer: string | null;
  answeredAt: number | null;
  /** What the Dot had to guess in this work; only on results that have any. */
  assumptions?: Assumption[];
  /** What the Dot did in this work; only on results that have any. */
  receipt?: Receipt;
}

/** The inbox sections; `#/approvals` opens the first one. */
export type InboxSection =
  | 'reminders'
  | 'voice'
  | 'approvals'
  | 'signing'
  | 'handoffs'
  | 'questions'
  | 'memory'
  | 'results';
export const INBOX_SECTIONS: readonly InboxSection[] = [
  'reminders',
  'voice',
  'approvals',
  'signing',
  'handoffs',
  'questions',
  'memory',
  'results',
];

export interface InboxCounts {
  /** Reminders whose time has come. */
  reminders: number;
  /** Voice messages with something to decide. */
  voice: number;
  approvals: number;
  /** Actions in the signing folders. */
  toSign: number;
  handoffs: number;
  questions: number;
  /** Finished work not archived yet. */
  results: number;
  /** Finished work not read yet. */
  unread: number;
  /** What waits for the owner: reminders, voice messages, approvals, actions to sign, handoffs and open questions. */
  needsYou: number;
}

export interface InboxResponse {
  counts: InboxCounts;
  brief: MorningBrief;
  reminders: Reminders;
  voiceNotes: VoiceNote[];
  approvals: Approval[];
  /** What background work kept back for the owner to sign, by run. */
  folders: SigningFolder[];
  handoffs: Handoff[];
  questions: InboxItem[];
  /** Lines Dots propose for their notes; nothing is saved until the owner says so. */
  memory: InboxItem[];
  results: InboxItem[];
}

/** What a Dot shows in mission control. */
export type MissionState = 'working' | 'needs-input' | 'paused' | 'idle';

export interface MissionDot {
  id: string;
  name: string;
  color?: DotColor;
  species?: DotSpecies;
  gear?: DotGear;
  /** Paused on its own (the top bar's "pause all" shows in `state` and `allPaused`). */
  paused: boolean;
  state: MissionState;
  /** The turn it holds right now, if any. */
  activity: {
    threadId: string;
    threadTitle: string;
    source: TurnSource | 'chat';
    startedAt: number;
    /** The latest computer step of this turn, e.g. "navigate · Pricing". */
    step: string | null;
  } | null;
  /** Its conversation to open: the running one, else the latest. */
  threadId: string | null;
  /** Background tasks of this Dot waiting to run. */
  queued: number;
  waiting: {
    approvals: number;
    handoffs: number;
    questions: number;
    total: number;
  };
  usage: { today: number; budget: number | null };
}

/** A group of cards. One group of every Dot for now; named teams (P4) add their own. */
export interface MissionGroup {
  id: string;
  label: string;
  dotIds: string[];
}

export interface MissionResponse {
  dots: MissionDot[];
  groups: MissionGroup[];
  /** Chats the owner parked, newest first. */
  parked: ParkedChat[];
  /** Whether every Dot is paused from the top bar. */
  allPaused: boolean;
  generatedAt: number;
}
