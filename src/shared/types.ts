import type { TriggerRule } from './trigger-rules.js';
import type { ComposioConnectField } from './composio.js';
import type { RuleCategory } from './rules.js';
import type { ClockSchedule } from './clock-schedule.js';
import type { Cost, RunLimit } from './costs.js';
import type { ReasoningEffort } from './reasoning-effort.js';
import type { SpeechModel } from './voice-notes.js';
import type { FileReader } from './file-reader.js';
import type { NewFact } from './whats-new.js';
import type { OutsideSource } from './outside-text.js';
import type { ConnectKey, SignIn } from './connect.js';
import type { ManageArea, ProposedChange, RoleTry } from './managing.js';
import type { Temporary } from './temporary-dots.js';
export type Status =
  | 'queued'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'interrupted'
  | 'cancelled';
export interface Settings {
  name: string;
  paused: boolean;
  researchAllowed: boolean;
  memoryAllowed: boolean;
  /** Workspace switch for Composio. Absent means off, so older saved settings stay off. */
  composioAllowed?: boolean;
  /** Turns voice messages into text. Absent or null: voice messages are off. */
  speechModel?: SpeechModel | null;
  /** What the owner wants to stay good at: a Dot asks for their own try first. Absent or empty: off. */
  tryFirst?: string[];
  /** Where the owner is, as their browser last said (`Europe/Berlin`). Absent until one has. */
  timeZone?: string;
}
/** stopped: the owner stopped it (Stop on its lane, or Stop everything). */
export type DelegationStatus = 'running' | 'done' | 'failed' | 'stopped';
/** Work one Dot handed to a teammate, which runs in a new conversation of the teammate. */
export interface Delegation {
  id: string;
  parentThreadId: string;
  parentDotId: string;
  childThreadId: string;
  childDotId: string;
  /** The background task the teammate's turn runs as. */
  taskId: string;
  /** 1 for a hand-off from an ordinary conversation, 2 for one handed on again. */
  depth: number;
  status: DelegationStatus;
  brief: string;
  deliverable: string;
  result: string | null;
  createdAt: number;
  finishedAt: number | null;
  /**
   * `parentThreadId:parentRunId`: the hand-offs of one turn, whose results go back together.
   * Null for hand-offs made before batching existed.
   */
  batchKey: string | null;
  /** When the teammate's turn started. */
  startedAt: number | null;
  /** When the result reached the Dot that asked (its resume turn ran). */
  deliveredAt: number | null;
  /** The hand-off this one tries again (the owner's Try again on a failed or stopped lane). */
  retryOf: string | null;
  /**
   * Who started it: a Dot's own delegate_to_dot ('dot'), its message_dot ('message', many of which can share
   * one conversation), a step of a team run the lead started ('team'), or the owner's message sent straight
   * to a team ('owner').
   */
  origin: DelegationOrigin;
  /** What the other Dot could do when the owner allowed this message on a card, as a hash; else null. */
  allowedAs: string | null;
  /**
   * What it belongs to: `owner:…` for something the owner asked for, `channel:…` when they wrote it in
   * Slack or Telegram, `auto:…` for a routine, a trigger and the like. Null for rows from before messages.
   */
  work: string | null;
}
export type DelegationOrigin = 'dot' | 'owner' | 'team' | 'message';
export type TriggerKind = 'webhook' | 'poll';
/** bearer: Authorization header; query: ?token= in the URL; hmac: a signature of the body. */
export type TriggerAuth = 'bearer' | 'query' | 'hmac';
/** Starts work from outside: a webhook call, or a polled connector tool whose answer changed. */
export interface Trigger {
  id: string;
  dotId: string;
  threadId: string;
  kind: TriggerKind;
  name: string;
  /** What the Dot should do when the trigger fires. */
  prompt: string;
  auth: TriggerAuth | null;
  hmacHeader: string | null;
  hmacPrefix: string | null;
  connectorId: string | null;
  tool: string | null;
  args: Record<string, unknown>;
  intervalSeconds: number | null;
  /** JSON path (a.b.0.c) a poll compares; null compares the whole answer. */
  dedupePath: string | null;
  /** "Only if": an event starts work when all of them match; empty means every event does. */
  rules: TriggerRule[];
  enabled: boolean;
  createdAt: number;
  lastFiredAt: number | null;
  lastPolledAt: number | null;
  lastError: string | null;
  eventCount: number;
  /** Events that did not match the rules, and when the last one came in. */
  skippedCount: number;
  lastSkippedAt: number | null;
}
/** Tokens one Dot used on one UTC day (`YYYY-MM-DD`). */
export interface UsageDay {
  day: string;
  inputTokens: number;
  outputTokens: number;
  turns: number;
  /** Turns whose provider reported no usage; their tokens are not counted. */
  unreportedTurns: number;
}
export interface DotUsage {
  dotId: string;
  /** Tokens today (UTC). */
  today: number;
  /** Tokens this calendar month (UTC). */
  month: number;
  /** Daily token budget; null means none. Over it, background work waits for the next day. */
  budget: number | null;
  /** The last 30 days with any use, newest first. */
  days: UsageDay[];
}
/** Usage with what it cost, as far as the owner entered prices. */
export interface DotSpend extends DotUsage {
  cost: { today: Cost; month: Cost };
}
/** once: a single run; repeat: on an interval or at a time of day; goal: repeats until the Dot marks it done; check: repeats, only looks, and tells the owner only when there is something; event: started by a trigger. */
export type TaskKind =
  'once' | 'repeat' | 'goal' | 'check' | 'event' | 'delegation';
export interface Task {
  id: string;
  prompt: string;
  status: Status;
  /** Seconds between the end of a run and the next one; null without an interval. */
  intervalSeconds: number | null;
  /** The days and the time it runs at, instead of an interval. */
  clock: ClockSchedule | null;
  nextRunAt: number | null;
  createdAt: number;
  updatedAt: number;
  error: string | null;
  lease: string | null;
  leaseUntil: number | null;
  kind: TaskKind;
  /** Completed runs so far. */
  runCount: number;
  /** A repeat or goal stops after this many runs; null means no limit. */
  maxRuns: number | null;
  lastRunAt: number | null;
  /** The trigger that created an event task. */
  triggerId: string | null;
  /** How a goal ended, written by the Dot through mark_goal_done. */
  summary: string | null;
  /** Failed runs in a row of a repeating task; a run that works sets it back to 0. */
  failures: number;
  /** What would go out waits in the signing folder, and the run works on without it. */
  holdOutgoing: boolean;
  /** Ends a run with a summary before it uses more; null means no limit. */
  runLimit: RunLimit | null;
  /** The Dot that made it; null when its owner, a trigger or a template did. */
  createdBy: string | null;
  /**
   * Set while the text of the task is a Dot's own: the text from outside that Dot had read before it
   * wrote this. Null once the owner has written or confirmed it.
   */
  wroteAfter: OutsideSource[] | null;
}
/** What a repeating task's Dot does without asking the model. */
export interface ByHeartStatus {
  on: boolean;
  /** The known steps, which all only read; empty while it is learning. */
  steps: { tool: string; input: string }[];
  /** Runs of the model it has to compare, and how many it needs. */
  watched: number;
  needed: number;
  /** Averages of its latest runs, once there are runs of both kinds. */
  saving: {
    modelCalls: { before: number; now: number };
    ms: { before: number; now: number };
  } | null;
}
export interface Source {
  title: string;
  url: string;
  excerpt: string;
}
export interface Result {
  text: string;
  sources: Source[];
  sample: boolean;
  screenshot?: string;
}
export interface Run {
  id: string;
  taskId: string;
  status: string;
  startedAt: number;
  finishedAt: number | null;
  result: Result | null;
  error: string | null;
}
/** A run as the Flows page draws it. */
export type RunMark = Pick<
  Run,
  'id' | 'taskId' | 'status' | 'startedAt' | 'finishedAt'
>;
export interface TaskEvent {
  id: number;
  taskId: string;
  runId: string | null;
  text: string;
  createdAt: number;
}
export interface Memory {
  id: string;
  text: string;
  createdAt: number;
}
export interface Detail {
  task: Task;
  runs: Run[];
  events: TaskEvent[];
}
/** A task as the server lists it. */
export type ListedTask = Task & {
  /** The conversation it runs in, when it has one. */
  threadId?: string | null;
  /** Its first steps are done without the model. */
  byHeart?: boolean;
};

export interface State {
  settings: Settings;
  tasks: ListedTask[];
  memories: Memory[];
  mode: 'sample' | 'live';
  configured: boolean;
}
export type Action = 'run' | 'pause' | 'cancel';
export interface Space {
  id: string;
  name: string;
  description: string;
  createdAt: number;
  /** The local model that alone reads the files here; null: a Dot reads them with its own model. */
  fileReader: FileReader | null;
}
/** Per-Dot colour palettes. A Dot without one gets a palette derived from its id. */
export const DOT_COLORS = [
  'indigo',
  'mint',
  'coral',
  'lilac',
  'amber',
  'sky',
  'rose',
  'moss',
  'ink',
] as const;
export type DotColor = (typeof DOT_COLORS)[number];
/** The penguin a Dot is drawn as. A Dot without one gets a species derived from its id. */
export const DOT_SPECIES = [
  'emperor',
  'adelie',
  'rockhopper',
  'macaroni',
  'chick',
] as const;
export type DotSpecies = (typeof DOT_SPECIES)[number];
/** What a Dot's penguin wears; unset means nothing. */
export const DOT_GEAR = [
  'none',
  'headphones',
  'glasses',
  'beanie',
  'scarf',
  'bow',
] as const;
export type DotGear = (typeof DOT_GEAR)[number];
export interface Dot {
  id: string;
  /** Default destination for saved pages, not ownership. */
  spaceId: string;
  spaceIds: string[];
  name: string;
  instructions: string;
  researchAllowed: boolean;
  memoryAllowed: boolean;
  createdAt: number;
  /** A paused Dot starts no turns; its scheduled and triggered work waits until it is resumed. */
  paused?: boolean;
  /** Model identifier for this Dot; null uses the server default. */
  model?: string | null;
  /** Provider serving `model` (Settings → Models); null uses the default provider. */
  modelProviderId?: string | null;
  /** Answers when `model` is down. Set together with its provider; null means that there is none. */
  fallbackModel?: string | null;
  fallbackProviderId?: string | null;
  /** How long `model` may think; null leaves it to the model. */
  reasoningEffort?: ReasoningEffort | null;
  /** When to ask the owner before acting; null/undefined means 'sensitive'. */
  approvalMode?: ApprovalMode | null;
  /** Chosen palette; unset means the palette derived from the id. */
  color?: DotColor;
  /** Chosen penguin; unset means the species derived from the id. */
  species?: DotSpecies;
  /** Chosen accessory; unset means none. */
  gear?: DotGear;
  /** Off by default: when on, the Dot may propose a line for its note, which waits in the inbox. */
  notesProposals?: boolean;
  /** Off by default: when on, the Dot may search its own earlier chats and the pages it may read. */
  historySearch?: boolean;
  /** On by default: the Dot lists what it had to guess under its finished work. */
  showGuesses?: boolean;
  /**
   * Whether the Dot may draw tables and charts in its replies. Missing or null: yes, unless its model runs
   * on the owner's own computer.
   */
  richReplies?: boolean | null;
  /** Set for a Dot that another one made for one job: FullDots pauses it at the end. */
  temporary?: Temporary;
  /** All by default: the parts of FullDots this Dot may change, each time after its owner agrees. */
  manages?: ManageArea[];
  /** Off by default: it may use everything the owner has. Its own settings stay, and count again without it. */
  fullAccess?: boolean;
  /** The Dot that made this one; missing or null when the owner did. */
  createdBy?: string | null;
  /** The Dot that wrote the role, while `wroteAfter` is set. */
  roleBy?: string | null;
  /**
   * Null: the role is the owner's own text, or they have read it. A list: a Dot wrote it, and had read
   * this outside text before; the list can be empty.
   */
  wroteAfter?: OutsideSource[] | null;
  /** Off by default. Also needs the workspace switch and COMPOSIO_API_KEY. */
  composioAllowed?: boolean;
  /** Toolkit slugs such as `gmail`. Empty means every toolkit in the Composio project. */
  composioToolkits?: string[];
  /** An https AG-UI endpoint. When set, this Dot's turns go there instead of the built-in loop. */
  agentEndpoint?: string;
  /** True when an authorization header is saved. The value is never sent to the browser. */
  agentAuthSet?: boolean;
}
/** Which models answer for a Dot. */
export type DotModels = Pick<
  Dot,
  | 'model'
  | 'modelProviderId'
  | 'fallbackModel'
  | 'fallbackProviderId'
  | 'reasoningEffort'
>;
export interface Conversation {
  id: string;
  dotId: string;
  ownerId: string;
  title: string;
  createdAt: number;
  /** Set on a branch: the conversation and message it was copied from (null: before the first). */
  branchedFrom?: { threadId: string; messageId: string | null };
  /** A team chat: the named team it belongs to (its host `dotId` is the team's lead). */
  teamId?: string;
}
/** A conversation as the sidebar lists it, with activity facts from the server. */
export interface ConversationSummary extends Conversation {
  /** Last time the conversation's history changed (ms); null if never. */
  updatedAt: number | null;
  /** Nothing was ever sent, scheduled, linked or called in it. */
  empty: boolean;
  /** Group chat: the Dots added besides the host (`dotId`), in the order they joined. */
  participantIds?: string[];
  /** A teammate's chat: the chat (and Dot) that handed the work over. The sidebar nests it there. */
  handedBy?: { threadId: string; dotId: string };
  /** A turn is running in it right now. */
  running?: boolean;
  /** What was said last, on the newest chat of each Dot and the newest chats of all. */
  preview?: string;
}
export interface CallReceipt {
  anchorMessageId?: string | null;
  id: string;
  threadId: string;
  startedAt: number;
  endedAt: number | null;
  status: 'connecting' | 'active' | 'ended' | 'failed';
  transcript: string;
  error: string | null;
}
export interface SetupStatus {
  model: boolean;
  browser: boolean;
  search: boolean;
  voice: boolean;
  /** True when COMPOSIO_API_KEY is set. The switches stay hidden until then. */
  composio?: boolean;
  missing: string[];
  defaultModel?: string;
}
export interface WorkspaceState {
  spaces: Space[];
  dots: Dot[];
  conversations: ConversationSummary[];
  setup: SetupStatus;
  calls: CallReceipt[];
}

/** Who started a server-side turn. Chat turns have no source metadata. */
export type TurnSource =
  | 'task'
  | 'approval'
  | 'handoff'
  | 'trigger'
  | 'channel'
  | 'delegation'
  /** A Dot passed the baton to another Dot in a group chat (hand_to_dot). */
  | 'relay'
  | 'question'
  /** The owner signed held actions, and this turn does them. */
  | 'signing'
  /** A connector the Dot asked for is connected, and this turn goes on with it. */
  | 'connector';
export const TURN_SOURCES: readonly TurnSource[] = [
  'task',
  'approval',
  'handoff',
  'trigger',
  'channel',
  'delegation',
  'relay',
  'question',
  'signing',
  'connector',
];
/** What FullDots started a message with. Undefined when the owner wrote it, also in Slack or Telegram. */
export const startedWith = (source: unknown): TurnSource | undefined =>
  TURN_SOURCES.find((known) => known === source && known !== 'channel');
/** What a Dot gets in place of the older messages of a long chat. The chat itself keeps them all. */
export interface ChatSummary {
  text: string;
  /** How many messages of the owner and the Dots it stands for. */
  messages: number;
  createdAt: number;
}
export interface TurnMetadata {
  source: TurnSource;
  /** Task id, approval id, handoff id, ... */
  ref?: string;
  /** Kept for existing voice receipts. */
  opendotsSource?: 'voice_receipt';
  /**
   * A teammate's turn on handed-over work: its whole time limit (wrap-up and stop included), used
   * in place of AGENT_TURN_TIMEOUT plus grace. Honoured only with source 'delegation'.
   */
  turnLimitMs?: number;
  /** The text of this task was written by a Dot, and its owner had not confirmed it when it ran. */
  dotWrote?: true;
}
/**
 * An owner message addressed to one Dot of a group chat (`@Name`). `source` stays 'chat', so the
 * turn is treated exactly like a message typed in the chat (approvals, rules, limits).
 */
export interface OwnerTurnMetadata {
  source: 'chat';
  /** The Dot the owner addressed. */
  to: string;
  /** The owner message this one sends again. */
  retryOf?: string;
  /** The reply that it answers by a click: its words are those of the Dot. */
  pressed?: string;
}
export type ApprovalMode = 'sensitive' | 'writes' | 'off';

export type ConnectorTransport = 'http' | 'stdio';
/**
 * How an http connector authenticates. `oauth`: browser authorization, the
 * server sets the Authorization header itself. `token`: headers reference env
 * variables. `none`: no credentials.
 */
export type ConnectorAuth = 'oauth' | 'token' | 'none';
/** A header or env value as stored: a reference to a process env variable, or a literal non-secret. */
export type ConnectorValue = { env: string } | { literal: string };
export interface ConnectorConfig {
  /** 1-40 chars, unique, used in tool names. */
  name: string;
  transport: ConnectorTransport;
  url?: string;
  command?: string;
  args?: string[];
  cwd?: string;
  headers?: Record<string, ConnectorValue>;
  env?: Record<string, ConnectorValue>;
  /** Default: 'token' when an Authorization header is configured, else 'none'. */
  auth?: ConnectorAuth;
  /** 1000..600000, default 30000. */
  callTimeoutMs?: number;
  /** Default true. */
  enabled?: boolean;
  presetId?: string | null;
}
export interface Connector {
  id: string;
  name: string;
  transport: ConnectorTransport;
  url: string | null;
  command: string | null;
  args: string[];
  cwd: string | null;
  headers: Record<string, ConnectorValue>;
  env: Record<string, ConnectorValue>;
  auth: ConnectorAuth;
  callTimeoutMs: number;
  enabled: boolean;
  presetId: string | null;
  createdAt: number;
  updatedAt: number;
}
/** What the API returns: env references say whether the variable is set; values never leave the server. */
export type ConnectorValueView =
  | {
      env: string;
      set: boolean;
      /** The owner pasted it here, instead of putting it in `.env`. */
      pasted?: { last4?: string; lost?: true };
    }
  | { literal: string };
export interface ConnectorToolInfo {
  /** Raw MCP tool name. */
  name: string;
  /** mcp__<connector>__<tool>, sanitized. */
  toolName: string;
  description: string;
  /** annotations.readOnlyHint === true */
  readOnly: boolean;
  /** annotations.destructiveHint === true */
  destructive: boolean;
  inputSchema: Record<string, unknown>;
}
export type ConnectorState =
  | 'disabled'
  | 'missing_env'
  | 'needs_auth'
  | 'connecting'
  | 'connected'
  | 'error';
export interface ConnectorStatus {
  state: ConnectorState;
  error?: string;
  /** The service did not accept the key, or asked for one. */
  refused?: true;
  missing?: string[];
  /** One of the missing is a pasted key that cannot be used any more; `.env` does not take its place. */
  pasteAgain?: true;
  tools: ConnectorToolInfo[];
  connectedAt?: number;
  /** OAuth connectors: tokens are stored. Never the tokens themselves. */
  authorized?: boolean;
  authorizedAt?: number;
  /** Display only: email or name from the token response's id_token, when present. */
  account?: string;
}
export interface ConnectorView extends Omit<Connector, 'headers' | 'env'> {
  headers: Record<string, ConnectorValueView>;
  env: Record<string, ConnectorValueView>;
  status: ConnectorStatus;
  /** The Dot that asked for it, and goes on in this chat once it is connected. */
  waitingDot?: { dotId: string; threadId: string };
}
/** A connector a Dot asked for, as the card under its reply shows it. */
export interface AskedConnector {
  id: string;
  name: string;
  presetId: string | null;
  /** The server it connects to, and the only place its key goes to. */
  host: string;
  state: ConnectorState;
  error?: string;
  /** The service did not accept the key, or asked for one. */
  refused?: true;
  /** How the owner signs in, as it is set now. */
  signIn: SignIn;
  /** What they can paste. Missing for a service that only has a sign-in in the browser. */
  key?: ConnectKey;
  /** The Dot goes on by itself once it is connected. */
  waiting: boolean;
  /** The Dot has what only reads, and the server says that of none of its tools. */
  noneRead: boolean;
}
export type ToolOverride = 'allow' | 'ask' | 'deny';
export interface DotConnectorGrant {
  dotId: string;
  connectorId: string;
  /** '*' = every read-only tool (default); a list names tools explicitly (non-read-only tools must be listed). */
  tools: '*' | string[];
  overrides: Record<string, ToolOverride>;
  /** "Treat as": tool name to the rule category it is pinned to; absent when none is pinned. */
  categories?: Record<string, RuleCategory>;
}

export type ApprovalStatus =
  'pending' | 'approved' | 'denied' | 'consumed' | 'expired';
/** An address or a link in an action that the Dot never read anywhere: it may be made up. */
export interface UnseenFact {
  kind: 'email' | 'link';
  text: string;
  /** The most similar one the Dot did read. */
  closest?: string;
}
export interface Approval {
  id: string;
  threadId: string;
  dotId: string;
  toolCallId: string;
  /** Gated tool name, e.g. computer_exec, mcp__github__create_issue, request_approval. */
  tool: string;
  /** null = summary-only request_approval (advisory). */
  argsHash: string | null;
  /** The Dot's description. */
  summary: string;
  /** "Exact action": JSON or shell command, truncated, secrets masked. */
  argsRedacted: string;
  /** Pending desktop text, exposed only by the owner's approval routes. */
  argsPreview?: string | null;
  /** Addresses and links in the action that the Dot did not read anywhere. */
  unseen?: UnseenFact[];
  /** Only while it waits: what no approval of this tool for this Dot had before. */
  whatsNew?: NewFact[];
  /** Text from outside this chat had read, when the action can send something out or changes FullDots. */
  outside?: OutsideSource[];
  /** What the action changes in FullDots itself, before and after. */
  change?: ProposedChange;
  /** What a new role in it did with a small job, for the owner who tried it. */
  tries?: RoleTry[];
  status: ApprovalStatus;
  note: string | null;
  createdAt: number;
  expiresAt: number;
  decidedAt: number | null;
  consumedAt: number | null;
}
export type HandoffKind = 'credential' | 'two_factor' | 'captcha' | 'other';
export type HandoffStatus = 'waiting' | 'done' | 'dismissed';
export interface Handoff {
  id: string;
  dotId: string;
  threadId: string;
  kind: HandoffKind;
  reason: string;
  status: HandoffStatus;
  createdAt: number;
  finishedAt: number | null;
  /** The computer-side control request id, when the request succeeded. */
  controlRequestId: string | null;
}
/** Tool result shapes the client renders. */
export interface PendingApprovalResult {
  status: 'pending_approval';
  approvalId: string;
  summary: string;
  /** The exact action. Only its start when `partial` is set; the stored approval has all of it. */
  exact: string;
  partial?: true;
  advisory?: true;
}
export interface HandoffResult {
  status: 'handoff';
  handoffId: string;
  kind: HandoffKind;
  reason: string;
  /** Tells the model the action did not happen, so it does not report it as done. */
  note?: string;
  /** An https Connect link. Set only for a connected-app sign-in, not a computer handoff. */
  url?: string;
  /** Toolkit slug for a key form. Set together with `fields`, and never with a value. */
  toolkit?: string;
  /** The boxes Composio asks for. Names and labels only. */
  fields?: ComposioConnectField[];
}
export interface PausedResult {
  paused: 'approval pending' | 'handoff pending' | 'question pending';
  ref: string;
}
export interface ActionAuditEntry {
  id: string;
  dotId: string;
  threadId: string | null;
  tool: string;
  actor: 'owner' | 'agent';
  outcome:
    'pending' | 'succeeded' | 'failed' | 'approved' | 'denied' | 'refused';
  createdAt: number;
}
