// The approval gate: a chat middleware that stands between the model and every server tool.
//
// Before a tool runs it decides one of three things: let it run, answer for it with a stored result
// (a gated action waits for the owner, a secret field needs the owner, the owner denied the tool), or,
// once the turn is paused, answer "paused" for every other tool of the same reply. Pausing also asks the
// turn budget for a tool-less summary, so the model explains what it waits for and the turn ends. The
// owner's decision later starts a new turn in the same thread (ApprovalService -> ResumeQueue).
//
// IMPORTANT: TanStack may run the hooks of the tool calls of one reply concurrently. Everything in
// `onBeforeToolCall` up to the moment a decision is made is therefore synchronous, and `gate.pause`
// runs before the first `await`, so a sibling call sees the pause.
import {
  defineChatMiddleware,
  type AfterToolCallInfo,
  type ChatMiddleware,
} from '@tanstack/ai';
import {
  computerInputs,
  type ComputerInputs,
} from '../shared/computer-types.js';
import type {
  ApprovalMode,
  Handoff,
  HandoffKind,
  HandoffResult,
  PausedResult,
  PendingApprovalResult,
  TurnSource,
  UnseenFact,
} from '../shared/types.js';
import type { OutsideSource } from '../shared/outside-text.js';
import { RULE_LABELS, type DotRules } from '../shared/rules.js';
import type { ApprovalService } from './approval-service.js';
import { describeComposioAction } from './composio-approval.js';
import { requestApprovalInput, requestHandoffInput } from './approval-tools.js';
import {
  dockerSetupInput,
  type DockerStep,
} from '../shared/docker-setup-types.js';
import {
  classify,
  intentHash,
  pickIntentArgs,
  redactArgs,
  type Classification,
  type ClassifyInput,
  type ElementIdentity,
  type McpToolMeta,
} from './approvals.js';
import {
  searchInputSchema,
  selectInputSchema,
  type GateComputer,
} from './computer-agent.js';
import { detectChallenge, detectTypeHandoff } from './handoff-detect.js';
import type { TurnBudget } from './turn-budget.js';
import type { FactLog } from './fact-check.js';
import { askOwnerInput, type QuestionResult } from './inbox-tools.js';
import type { InboxService } from './inbox-service.js';
import {
  fileSource,
  opensUnread,
  reasonsToAsk,
  sendsOut,
  sourcesOf,
  typesMuch,
} from './outside-text/tools.js';
import { factsOf, type ActionFact } from './whats-new/action-facts.js';
import {
  ADD_CONNECTOR,
  changeText,
  changedArea,
  type ProposedChange,
} from '../shared/managing.js';
import type { ManagingTurn, NoProposal, Proposal } from './managing/turn.js';
import { MESSAGE_DOT } from '../shared/writing.js';
import type { WritingTurn } from './dots/writing.js';
import { zodText } from './zod-text.js';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import type {
  RequestPermissionRequest,
  RequestPermissionResponse,
} from '@agentclientprotocol/sdk';
import type { WorkspaceStore } from './workspace.js';
import type { HoldTurn, SignedTurn } from './signing/turn.js';
import { unsafePermissionOption } from './agents/acp-policy.js';

export type { GateComputer };

/**
 * What a coding agent asks for, as an action of the Dot itself. Undefined when the request does not say
 * enough, and for a file that could change what the coding agent asks about.
 */
export function codingActions({
  kind,
  rawInput,
  locations,
}: RequestPermissionRequest['toolCall']): ClassifyInput[] | undefined {
  const { command } = isRecord(rawInput) ? rawInput : {};
  if (kind === 'execute') {
    const parts = Array.isArray(command) ? command : [command];
    if (
      !parts.length ||
      !parts.every((part) => typeof part === 'string' && part.trim())
    )
      return undefined;
    // `bash -lc "<script>"` comes as a list, where the script is one of its parts.
    return [
      ...new Set([parts.join(' '), ...parts.filter((part) => /\s/.test(part))]),
    ].map((command) => ({ tool: 'computer_exec', args: { command } }));
  }
  if (kind !== 'edit' || command !== undefined || !locations?.length)
    return undefined;
  const inside = locations.every(({ path }) => {
    const parts = path.replaceAll('\\', '/').split('/');
    return (
      (!path.startsWith('/') || path.startsWith('/workspace/')) &&
      !parts.some((part) => ['..', '~', '.claude', '.codex'].includes(part))
    );
  });
  return inside
    ? locations.map(({ path }) => ({
        tool: 'computer_files_write',
        args: { path },
      }))
    : undefined;
}

/** What a coding agent wants to get from the web, as an action of the Dot; undefined for anything else. */
function fetches({
  kind,
  rawInput,
}: RequestPermissionRequest['toolCall']): ClassifyInput[] | undefined {
  if (kind !== 'fetch') return undefined;
  const { url } = isRecord(rawInput) ? rawInput : {};
  return typeof url === 'string' && url
    ? [{ tool: 'read_public_page', args: { url } }]
    : [{ tool: 'search_web', args: {} }];
}

/** ACP requests remain inside their live turn; only this path consumes its own resume marker. */
export async function codingPermission(
  deps: {
    dotId: string;
    threadId: string;
    approvals: Pick<ApprovalService, 'request' | 'consume'>;
    workspace: WorkspaceStore;
    signal: AbortSignal;
    redact: (text: string) => string;
    timeoutMs?: number;
    modes?: readonly string[];
    /** Whether the Dot may do these actions itself without asking, because it has Full access. */
    mayRun?: (actions: ClassifyInput[]) => boolean;
    /** Hears what the owner has allowed on a card. */
    allowed?: (toolCall: RequestPermissionRequest['toolCall']) => void;
  },
  request: RequestPermissionRequest,
): Promise<RequestPermissionResponse> {
  const deny = (): RequestPermissionResponse => {
    const option = request.options.find(
      (item) =>
        item.kind === 'reject_once' &&
        !unsafePermissionOption(item.optionId, deps.modes),
    );
    return {
      outcome: option
        ? { outcome: 'selected', optionId: option.optionId }
        : { outcome: 'cancelled' },
    };
  };
  const allow = request.options.find(
    (item) =>
      item.kind === 'allow_once' &&
      !unsafePermissionOption(item.optionId, deps.modes),
  );
  if (deps.signal.aborted) return deny();
  const actions = allow && deps.mayRun && codingActions(request.toolCall);
  if (allow && actions && deps.mayRun?.(actions))
    return { outcome: { outcome: 'selected', optionId: allow.optionId } };
  const title = deps
    .redact(request.toolCall.title ?? 'Coding agent action')
    .slice(0, 240);
  const paths = (request.toolCall.locations ?? [])
    .slice(0, 10)
    .map((location) => deps.redact(location.path).slice(0, 240));
  const nonce = randomUUID();
  const hash = intentHash({
    tool: 'coding_agent_permission',
    args: {
      nonce,
      sessionId: request.sessionId,
      toolCallId: request.toolCall.toolCallId,
    },
  });
  const approval = deps.approvals.request({
    dotId: deps.dotId,
    threadId: deps.threadId,
    toolCallId: `acp-${nonce}`,
    tool: 'coding_agent_permission',
    argsHash: hash,
    summary: `Coding agent requests: ${title}${paths.length ? ` (${paths.join(', ')})` : ''}`,
    argsRedacted: deps.redact(
      redactArgs('coding_agent_permission', {
        action: title,
        paths,
        input: request.toolCall.rawInput,
      }),
    ),
  });
  const deadline = Math.min(
    approval.expiresAt,
    Date.now() + (deps.timeoutMs ?? 120_000),
  );
  try {
    while (!deps.signal.aborted && Date.now() < deadline) {
      const current = deps.workspace.approvals.get(approval.id);
      if (current?.status === 'approved') {
        const consumed = deps.approvals.consume(
          deps.threadId,
          hash,
          approval.id,
        );
        if (!consumed || !allow) return deny();
        deps.allowed?.(request.toolCall);
        return { outcome: { outcome: 'selected', optionId: allow.optionId } };
      }
      if (!current || current.status !== 'pending') return deny();
      await delay(100, undefined, { signal: deps.signal }).catch(
        () => undefined,
      );
    }
    return deny();
  } finally {
    const current = deps.workspace.approvals.get(approval.id);
    if (current?.status === 'pending') {
      try {
        deps.workspace.approvals.decide(approval.id, 'deny');
      } catch {
        /* Expiry is also a denial. */
      }
    } else if (current?.status === 'approved')
      deps.workspace.approvals.lapse(approval.id);
    // The Dot lock defers this marker while the worker waits; its action has already been answered.
    for (const marker of deps.workspace.resumes.all())
      if (marker.kind === 'approval' && marker.refId === approval.id)
        deps.workspace.resumes.remove(marker.id);
  }
}

// handoff hooks (E2 adjusts this region: the starter contract and the pieces below that use it)
/** What the gate needs from the handoff service. `HandoffService` implements it. */
export interface HandoffStarter {
  start(input: {
    dotId: string;
    threadId: string;
    kind: HandoffKind;
    reason: string;
  }): Promise<Handoff>;
}
const HANDOFF_FAILED =
  'The owner could not be asked to take over just now. Do not retry; tell the user what is blocking you.';
// end handoff hooks

export interface GateDeps {
  dotId: string;
  /** The Dot's name, used in the owner-facing summary: "<name> wants to ...". */
  dotName: string;
  threadId: string;
  source: TurnSource | 'chat';
  /** The approval id when this is an approval resume turn: only that approval can be used. */
  ref?: string;
  mode: ApprovalMode;
  budget: TurnBudget;
  approvals: Pick<ApprovalService, 'request' | 'consume'>;
  handoffs: HandoffStarter;
  computer?: GateComputer;
  mcpInfo: (toolName: string) => McpToolMeta | undefined;
  /** The Dot's rules per category, read on every call so a change applies at once. */
  rules?: () => Partial<DotRules>;
  /** Zod parse for computer tools (defaults applied), the raw object for the others. See {@link gateParse}. */
  parse: (toolName: string, args: unknown) => Record<string, unknown>;
  /** The commands a Docker setup step runs, shown to the owner as the exact action to approve. */
  dockerCommands?: (step: DockerStep) => string[];
  /** Stores `ask_owner` questions; given only on turns that offer the tool. */
  questions?: Pick<InboxService, 'ask'>;
  /** What the Dot has read in this conversation before the turn; built when it is first needed. */
  facts?: () => FactLog;
  /** Text from outside in this conversation: noted when it is read, and doubted before anything goes out. */
  outside?: {
    wasRead(sources: OutsideSource[]): void;
    doubtful(): OutsideSource[];
    /** Everything that was read, also from sources the owner trusts. */
    all(): OutsideSource[];
  };
  /** A run that keeps what goes out for the owner to sign, instead of stopping for it. */
  hold?: Pick<HoldTurn, 'holds' | 'hold'>;
  /** The actions the owner has signed, on the turn that does them. */
  signed?: Pick<SignedTurn, 'take'>;
  /** What this Dot may change in FullDots itself, on a turn where it may. */
  managing?: Pick<ManagingTurn, 'propose' | 'allow'> & {
    /** False when something else than the owner's own words started the turn. */
    direct?: boolean;
  };
  /** What this Dot may write to other Dots, on a turn where it can reach one. */
  writing?: Pick<WritingTurn, 'propose' | 'allow'>;
  /** Whether the Dot has Full access now. */
  fullAccess?: () => boolean;
  /** Whether it works for a Dot that has it, which reads the answer and could have it do what it asks about itself. */
  worksForFullAccess?: () => boolean;
  /** A check: it never waits for the owner, whose answer would start a turn that can do more than look. */
  looksOnly?: boolean;
}

export interface TurnGate {
  paused?: { kind: 'approval' | 'handoff' | 'question'; ref: string };
  pause(kind: 'approval' | 'handoff' | 'question', ref: string): void;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

const knownComputerTools = new Set([
  ...Object.keys(computerInputs)
    .filter((name) => !name.startsWith('human_'))
    .map((name) => (name.startsWith('desktop_') ? name : `computer_${name}`)),
  'computer_search',
  'computer_select',
]);
const unknownComputerTool = (name: string) =>
  (name.startsWith('computer_') || name.startsWith('desktop_')) &&
  !knownComputerTools.has(name);

/**
 * Parses the arguments of computer tools with the same schemas the tools use (defaults applied), and
 * passes every other tool's arguments through as a plain object. Throws a ZodError for invalid
 * computer arguments. `inputs` defaults to the default limits; pass `ComputerService.inputs` to use
 * the configured ones.
 */
export function gateParse(
  toolName: string,
  args: unknown,
  inputs: ComputerInputs = computerInputs,
): Record<string, unknown> {
  const object = isRecord(args) ? args : {};
  if (unknownComputerTool(toolName)) throw new Error('Unknown computer tool.');
  if (toolName === 'docker_setup') return dockerSetupInput.parse(object);
  if (toolName.startsWith('computer_')) {
    const action = toolName.slice('computer_'.length);
    if (action === 'select')
      return { ...selectInputSchema.parse(object) } as Record<string, unknown>;
    if (action === 'search')
      return { ...searchInputSchema.parse(object) } as Record<string, unknown>;
    if (!action.startsWith('human_') && Object.hasOwn(inputs, action))
      return inputs[action as keyof ComputerInputs].parse(object) as Record<
        string,
        unknown
      >;
  }
  if (toolName.startsWith('desktop_')) {
    if (Object.hasOwn(inputs, toolName))
      return inputs[toolName as keyof ComputerInputs].parse(object) as Record<
        string,
        unknown
      >;
  }
  return object;
}

/** Tools that act on an element of the page the agent saw in this turn. */
const REF_TOOLS = new Set([
  'computer_click',
  'computer_type',
  'computer_select',
]);
/** Tools whose meaning depends on which page is open, so the page address is part of the approved intent. */
const PAGE_TOOLS = new Set([...REF_TOOLS, 'computer_key']);

const UNKNOWN_REF =
  'That ref is not from this turn. Take a fresh snapshot and call request_approval again.';
const FOCUS_FIRST =
  'No key was pressed: it is not known which field has focus. Take a fresh snapshot, click the field you were approved to press the key in, then press the key again.';
const DENIED = 'The owner denied this tool for this Dot.';
const NOT_HERE =
  'You cannot change this from here. The owner has to ask for it in a chat with you.';
const CALL_IT =
  'This needs no approval of its own: call message_dot. FullDots asks the owner when that is needed.';
const NOT_NEEDED = {
  status: 'not_needed',
  note: 'You need no approval for this. Make the call itself now.',
};
const NOT_IN_A_CHECK =
  'This needs the owner, and a check does not wait for them. Go on without it and tell the owner what you could not look at.';
/** A rule set to Never: the same refusal as a `deny` override, naming the rule. */
const ruleDenied = (classification: Classification) =>
  `The owner does not allow this Dot to do this (rule: ${
    classification.category ? RULE_LABELS[classification.category] : 'unknown'
  }: Never). Do not try another way; tell the owner what you could not do.`;

/** With Full access nobody chose the tools one by one, so one that FullDots cannot place now asks. */
const UNKNOWN_TOOL: McpToolMeta = {
  readOnly: false,
  destructive: false,
  override: 'ask',
};

const clip = (text: string, max: number) => {
  const flat = text.replace(/\s+/g, ' ').trim();
  const chars = Array.from(flat);
  return chars.length > max ? `${chars.slice(0, max - 1).join('')}…` : flat;
};
const label = (element: ElementIdentity) =>
  `${element.role} "${clip(element.name, 80)}"`;

/** A short description of the action for the owner: what comes after "<Dot> wants to". */
const DOCKER_ACTIONS: Record<string, string> = {
  check: 'check whether Docker is installed and running',
  'start-docker': 'open Docker Desktop and wait for it to start',
  'install-docker': 'install Docker Desktop on this machine',
  'create-computers':
    'build and start the Dot computers with Docker (adds computer settings to .env)',
};
function describeAction(
  tool: string,
  args: Record<string, unknown>,
  element: ElementIdentity | undefined,
  focus: ElementIdentity | undefined,
): string {
  const target = element ? label(element) : 'an element on the page';
  switch (tool) {
    case 'computer_exec':
      return 'run a shell command';
    case 'computer_files_write':
      return 'write a file';
    case 'computer_navigate':
    case 'read_public_page':
      return `open ${clip(String(args.url ?? 'a page'), 120)}`;
    case 'save_space_file':
      return `save ${clip(String(args.name ?? 'a file'), 60)} in a Space`;
    case 'copy_computer_file_to_space':
      return `copy ${clip(String(args.path ?? 'a file'), 60)} into a Space`;
    case 'update_space_file':
      return `${args.mode === 'append' ? 'add to' : 'replace the content of'} ${clip(String(args.name ?? args.id ?? 'a file'), 60)}`;
    case 'create_space_page':
      return 'create a page';
    case 'edit_space_page':
      return 'edit a page';
    case 'delegate_to_dot':
      return `hand work to ${clip(String(args.dot ?? 'a teammate'), 40)}`;
    case MESSAGE_DOT:
      return `write to ${clip(String(args.dot ?? 'another Dot'), 40)}`;
    case 'hand_to_dot':
      return `hand this chat to ${clip(String(args.dot ?? 'another Dot'), 40)}`;
    case 'start_team_run': {
      const names = Object.keys((args.briefs ?? {}) as object);
      return names.length
        ? `start a team run with ${clip(names.join(', '), 60)}`
        : 'start a team run with every member';
    }
    case 'docker_setup':
      return (
        DOCKER_ACTIONS[String(args.step)] ?? 'change Docker on this machine'
      );
    case 'computer_click':
      return `click the ${target}`;
    case 'computer_select':
      return `choose an option in the ${target}`;
    case 'computer_type':
      return `type into the ${target}${args.submit === true ? ' and press Enter' : ''}`;
    case 'computer_key':
      return `press ${clip(String(args.key ?? 'a key'), 40)}${
        focus ? ` in the ${label(focus)}` : ''
      }`;
    case 'desktop_screenshot':
      return 'take a desktop screenshot';
    case 'desktop_click': {
      const btn =
        args.button && args.button !== 'left'
          ? ` using ${args.button} button`
          : '';
      return `${args.double ? 'double ' : ''}click at (${args.x}, ${args.y})${btn} on the desktop`;
    }
    case 'desktop_drag': {
      const from = (args.from ?? {}) as { x?: number; y?: number };
      const to = (args.to ?? {}) as { x?: number; y?: number };
      return `drag from (${from.x}, ${from.y}) to (${to.x}, ${to.y}) on the desktop`;
    }
    case 'desktop_type':
      return 'type on the desktop';
    case 'desktop_key':
      return `press ${clip(String(args.keys ?? 'a key'), 40)} on the desktop`;
    case 'desktop_scroll':
      return `scroll at (${args.x}, ${args.y}) on the desktop`;
    default:
      return describeComposioAction(tool) ?? `use ${tool}`;
  }
}

const skip = (result: unknown) => ({ type: 'skip' as const, result });

/** The model wrote the action itself, so its result repeats only the start of a long one. */
const RESULT_EXACT = 2000;
const exactForModel = (text: string) =>
  text.length > RESULT_EXACT
    ? { exact: `${text.slice(0, RESULT_EXACT)}…`, partial: true as const }
    : { exact: text };

export function approvalGate(deps: GateDeps): {
  middleware: ChatMiddleware;
  gate: TurnGate;
  /** For a coding agent that works for the Dot. Only Full access lets it go on without a card. */
  mayRun(actions: ClassifyInput[]): boolean;
  /** The owner let the coding agent do this. What it reads comes back in its answer, as with `mayRun`. */
  allowed(toolCall: RequestPermissionRequest['toolCall']): void;
} {
  const gate: TurnGate = {
    paused: undefined,
    pause(kind, ref) {
      this.paused = { kind, ref };
    },
  };
  let log: FactLog | undefined;
  const facts = () => (log ??= deps.facts?.());
  /** The addresses and links of an action the Dot never read. A problem here never blocks the request. */
  const unseenIn = (tool: string, args: unknown) => {
    try {
      const unseen = facts()?.unseen(tool, args) ?? [];
      return unseen.length ? { unseen } : {};
    } catch (error) {
      console.error(
        `Facts could not be checked: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return {};
    }
  };
  /** Whether the Dot has read this address nowhere. When that cannot be told, it has not. */
  const unread = (link: string) => {
    try {
      return !!facts()?.unseen('', link).length;
    } catch {
      return true;
    }
  };
  /** Whether more of what it does counts as sending something out, and what its coding agent reads. */
  const looksCloser = () =>
    !!(deps.fullAccess?.() || deps.worksForFullAccess?.());
  /** The outside text that could have talked the Dot into an action, when that can send something out. */
  const outsideOf = (action: ClassifyInput) => {
    const full = looksCloser();
    const outside =
      (sendsOut(action, full) ||
        (full && (opensUnread(action, unread) || typesMuch(action)))) &&
      deps.outside?.doubtful();
    return outside ? reasonsToAsk(action, outside) : [];
  };
  /** What the owner should look at before deciding about an action. */
  const marksOf = (action: ClassifyInput, outside: OutsideSource[]) => ({
    ...unseenIn(action.tool, action.args),
    ...(outside.length ? { outside } : {}),
  });
  /** The calls the gate answered itself: such an answer is nothing the Dot has read. */
  const answered = new Set<string>();

  /** One handoff per turn is enough: the turn ends with the first one. */
  let handoffStarted = false;

  const pausedResult = (): PausedResult => ({
    paused: `${gate.paused?.kind ?? 'approval'} pending`,
    ref: gate.paused?.ref ?? '',
  });

  /** What identifies an action: the hash the approval is matched by, and the text the owner reads. */
  function fingerprint(
    tool: string,
    parsed: Record<string, unknown>,
    element: ElementIdentity | undefined,
    focus: ElementIdentity | undefined,
  ) {
    const url = PAGE_TOOLS.has(tool) ? deps.computer?.latestUrl() : undefined;
    return {
      hash: intentHash({
        tool,
        url,
        // A key press acts on the element with focus, so that is part of what the owner approves.
        element: element ?? focus,
        args: pickIntentArgs(tool, parsed),
      }),
      redacted:
        tool === 'docker_setup' && deps.dockerCommands
          ? deps.dockerCommands(parsed.step as DockerStep).join('\n')
          : redactArgs(tool, parsed, element, focus),
      facts: factsOf(tool, parsed, url),
    };
  }

  function elementOf(
    tool: string,
    parsed: Record<string, unknown>,
  ): ElementIdentity | undefined {
    if (!REF_TOOLS.has(tool)) return undefined;
    return deps.computer?.identityInTurn(
      String(parsed.ref),
      Number(parsed.snapshotId),
    );
  }

  /** Puts an action into the signing folder and lets the run go on, on a run that holds what goes out. */
  function keep(
    action: ClassifyInput,
    gated: boolean,
    outside: OutsideSource[],
  ) {
    if (!deps.hold?.holds(action, gated)) return undefined;
    return skip(deps.hold.hold(action, marksOf(action, outside)));
  }

  function pendApproval(input: {
    toolCallId: string;
    tool: string;
    argsHash: string | null;
    summary: string;
    argsRedacted: string;
    argsPreview?: string;
    unseen?: UnseenFact[];
    outside?: OutsideSource[];
    facts?: ActionFact[];
    change?: ProposedChange;
    args?: Record<string, unknown>;
  }) {
    const approval = deps.approvals.request({
      threadId: deps.threadId,
      dotId: deps.dotId,
      ...input,
    });
    gate.pause('approval', approval.id);
    deps.budget.wrapUp = 'approval';
    const result: PendingApprovalResult = {
      status: 'pending_approval',
      approvalId: approval.id,
      summary: approval.summary,
      ...exactForModel(approval.argsRedacted),
      ...(approval.argsHash === null ? { advisory: true as const } : {}),
    };
    return skip(result);
  }

  // handoff hooks
  /**
   * Pauses the turn for a handoff. The pause is set before the first await, so sibling calls that
   * the engine starts meanwhile see it; the placeholder ref is replaced once the handoff exists.
   */
  async function beginHandoff(detection: {
    kind: HandoffKind;
    reason: string;
  }) {
    const placeholder = 'pending';
    handoffStarted = true;
    gate.pause('handoff', placeholder);
    deps.budget.wrapUp = 'handoff';
    try {
      const handoff = await deps.handoffs.start({
        dotId: deps.dotId,
        threadId: deps.threadId,
        kind: detection.kind,
        reason: detection.reason,
      });
      if (gate.paused?.ref === placeholder) gate.pause('handoff', handoff.id);
      const result: HandoffResult = {
        status: 'handoff',
        handoffId: handoff.id,
        kind: handoff.kind,
        reason: handoff.reason,
        note: 'Nothing was typed: the owner enters this on the live screen.',
      };
      return skip(result);
    } catch (error) {
      // No handoff exists, so nobody would ever be asked: do not leave the turn paused.
      if (gate.paused?.ref === placeholder) gate.paused = undefined;
      if (deps.budget.wrapUp === 'handoff') deps.budget.wrapUp = undefined;
      handoffStarted = false;
      console.error(
        `Handoff could not be started: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
      return skip({ error: HANDOFF_FAILED });
    }
  }

  function requestHandoff(args: unknown) {
    const input = requestHandoffInput.safeParse(args);
    if (!input.success) return skip({ error: zodText(input.error) });
    return beginHandoff({ kind: 'other', reason: input.data.reason });
  }

  /** A verification challenge in a computer result: the page needs the owner, whatever the model does next. */
  async function challengeHandoff(result: unknown) {
    const detection = detectChallenge(result);
    if (!detection || handoffStarted || deps.looksOnly) return;
    // Synchronous up to here, then the same pause-before-await rule as for typing into a secret field.
    handoffStarted = true;
    const placeholder = 'pending';
    const alreadyPaused = !!gate.paused;
    if (!alreadyPaused) gate.pause('handoff', placeholder);
    const hadWrapUp = !!deps.budget.wrapUp;
    if (!hadWrapUp) deps.budget.wrapUp = 'handoff';
    try {
      const handoff = await deps.handoffs.start({
        dotId: deps.dotId,
        threadId: deps.threadId,
        kind: detection.kind,
        reason: detection.reason,
      });
      if (gate.paused?.ref === placeholder) gate.pause('handoff', handoff.id);
    } catch (error) {
      if (gate.paused?.ref === placeholder) gate.paused = undefined;
      if (!hadWrapUp && deps.budget.wrapUp === 'handoff')
        deps.budget.wrapUp = undefined;
      handoffStarted = false;
      console.error(
        `Handoff could not be started: ${error instanceof Error ? error.message : 'unknown error'}`,
      );
    }
  }
  // end handoff hooks

  /** Why the owner is asked although the Dot has Full access; undefined when the change can be made. */
  function whyAskAnyway(
    tool: string,
    { deletes, stronger }: ProposedChange,
    outside: readonly OutsideSource[],
  ): string | undefined {
    if ((deps.rules?.().change_fulldots ?? 'inherit') !== 'inherit')
      return `because of your rule for “${RULE_LABELS.change_fulldots}”`;
    if (deletes) return 'before it deletes something';
    if (tool === ADD_CONNECTOR) return 'before it adds a connector';
    if (stronger)
      return 'because this is about a Dot with Full access, or one that may do more than it may itself';
    if (outside.length)
      return 'because it has read text from outside in this chat';
    return deps.managing?.direct === false
      ? 'because you did not start this turn yourself'
      : undefined;
  }

  /**
   * A change of FullDots itself: the owner sees what is there now and what would be there, whatever the
   * approval mode and whatever sources they trust. Only Full access can do without that.
   */
  function changeFullDots(
    toolCallId: string,
    tool: string,
    proposal: Proposal | NoProposal | undefined,
  ) {
    if (!proposal) return skip({ error: NOT_HERE });
    if ('answer' in proposal) return skip(proposal.answer);
    if ('error' in proposal) return skip({ error: proposal.error });
    const { args, hash } = proposal;
    let { change } = proposal;
    if (
      deps.source === 'approval' &&
      deps.ref &&
      deps.approvals.consume(deps.threadId, hash, deps.ref)
    ) {
      deps.managing?.allow(proposal);
      return undefined;
    }
    const outside = deps.outside?.all() ?? [];
    if (deps.fullAccess?.()) {
      const why = whyAskAnyway(tool, change, outside);
      if (!why) {
        deps.managing?.allow(proposal, { notAsked: true });
        return undefined;
      }
      const reason = `${deps.dotName} has Full access, and still asks ${why}.`;
      change = {
        ...change,
        note: change.note ? `${reason} ${change.note}` : reason,
      };
    }
    return pendApproval({
      toolCallId,
      tool,
      argsHash: hash,
      summary: `${deps.dotName} wants to ${change.what}`,
      argsRedacted: changeText(change),
      change,
      args,
      ...(change.connect?.yours ? {} : unseenIn(tool, args)),
      ...(outside.length ? { outside } : {}),
    });
  }

  /**
   * A message to another Dot. The owner reads all of it before the first one goes to a Dot that this one
   * may not write to by itself. Undefined lets the call run, which also says why a message cannot go out.
   */
  function writeToDot(toolCallId: string, args: Record<string, unknown>) {
    const proposal = deps.writing?.propose(args);
    if (!proposal) return undefined;
    if (
      deps.source === 'approval' &&
      deps.ref &&
      deps.approvals.consume(deps.threadId, proposal.hash, deps.ref)
    ) {
      deps.writing?.allow(proposal);
      return undefined;
    }
    if (!proposal.asks) return undefined;
    if (deps.looksOnly) return skip({ error: NOT_IN_A_CHECK });
    const outside = deps.outside?.all() ?? [];
    return pendApproval({
      toolCallId,
      tool: MESSAGE_DOT,
      argsHash: proposal.hash,
      summary: `${deps.dotName} wants to ${proposal.what}`,
      argsRedacted: proposal.exact,
      args: proposal.args,
      ...unseenIn(MESSAGE_DOT, args),
      ...(outside.length ? { outside } : {}),
    });
  }

  function requestApproval(toolCallId: string, args: unknown) {
    const input = requestApprovalInput.safeParse(args);
    if (!input.success) return skip({ error: zodText(input.error) });
    const { summary, intent } = input.data;
    if (!intent)
      return pendApproval({
        toolCallId,
        tool: 'request_approval',
        argsHash: null,
        summary,
        argsRedacted: '(no specific action: advisory)',
        ...unseenIn('request_approval', summary),
      });
    let parsed: Record<string, unknown>;
    try {
      parsed = deps.parse(intent.tool, intent.args);
    } catch (error) {
      return skip({ error: zodText(error) });
    }
    if (deps.mcpInfo(intent.tool)?.override === 'deny')
      return skip({ error: DENIED });
    const element = elementOf(intent.tool, parsed);
    if (REF_TOOLS.has(intent.tool) && !element)
      return skip({ error: UNKNOWN_REF });
    const focus =
      intent.tool === 'computer_key'
        ? deps.computer?.presumedFocus()
        : undefined;
    const action = {
      tool: intent.tool,
      args: parsed,
      element,
      focus,
      latestElements: deps.computer?.latestElements(),
      mcp: deps.mcpInfo(intent.tool),
    };
    const ruled = classify(action, deps.mode, deps.rules?.());
    if (ruled.denied) return skip({ error: ruleDenied(ruled) });
    if (changedArea(intent.tool))
      return (
        changeFullDots(
          toolCallId,
          intent.tool,
          deps.managing?.propose(intent.tool, parsed),
        ) ?? skip(NOT_NEEDED)
      );
    if (intent.tool === MESSAGE_DOT)
      return writeToDot(toolCallId, parsed) ?? skip({ error: CALL_IT });
    const outside = outsideOf(action);
    const kept = keep(action, true, outside);
    if (kept) return kept;
    const { hash, redacted, facts } = fingerprint(
      intent.tool,
      parsed,
      element,
      focus,
    );
    return pendApproval({
      toolCallId,
      tool: intent.tool,
      argsHash: hash,
      summary,
      argsRedacted: redacted,
      facts,
      ...marksOf(action, outside),
      ...(intent.tool === 'desktop_type'
        ? { argsPreview: String(parsed.text) }
        : {}),
    });
  }

  /** A question for the owner: stored, and the turn wraps up. It unlocks nothing. */
  function askOwner(args: unknown) {
    const questions = deps.questions;
    if (!questions) return undefined;
    const input = askOwnerInput.safeParse(args);
    if (!input.success) return skip({ error: zodText(input.error) });
    const item = questions.ask({
      dotId: deps.dotId,
      threadId: deps.threadId,
      ...input.data,
    });
    gate.pause('question', item.id);
    deps.budget.wrapUp = 'question';
    const result: QuestionResult = {
      status: 'question',
      questionId: item.id,
      note: "The question is in the owner's inbox. You will be resumed in this conversation with the answer.",
    };
    return skip(result);
  }

  /** Undefined lets the call run; anything else is the answer it gets instead. */
  function decide(toolName: string, toolCallId: string, args: unknown) {
    // Once the turn is paused nothing else may act: siblings of the paused call get a stored answer.
    if (gate.paused) return skip(pausedResult());
    if (unknownComputerTool(toolName))
      return skip({ error: 'Unknown computer tool.' });
    if (toolName === 'request_approval')
      return requestApproval(toolCallId, args);
    if (toolName === 'request_handoff') return requestHandoff(args);
    if (toolName === 'ask_owner' && deps.questions) return askOwner(args);

    let parsed: Record<string, unknown>;
    try {
      parsed = deps.parse(toolName, args);
    } catch {
      // Invalid arguments: the tool's own validation reports them, and nothing runs.
      return undefined;
    }
    const computer = deps.computer;
    const element = elementOf(toolName, parsed);
    // An element that is not from this turn: AgentComputer refuses to act blind and hands back a fresh page.
    if (REF_TOOLS.has(toolName) && !element) return undefined;

    if (toolName === 'computer_type') {
      const detection = detectTypeHandoff(
        element,
        computer?.latestElements() ?? [],
      );
      if (detection) return beginHandoff(detection);
    }

    const mcp =
      deps.mcpInfo(toolName) ??
      (toolName.startsWith('mcp__') && deps.fullAccess?.()
        ? UNKNOWN_TOOL
        : undefined);
    if (mcp?.override === 'deny') return skip({ error: DENIED });
    const focus =
      toolName === 'computer_key' ? computer?.presumedFocus() : undefined;
    const action = {
      tool: toolName,
      args: parsed,
      element,
      focus,
      latestElements: computer?.latestElements(),
      mcp,
    };
    const classification = classify(action, deps.mode, deps.rules?.());
    // Never: refused before anything runs, and no approval can unlock it.
    if (classification.denied)
      return skip({ error: ruleDenied(classification) });
    if (deps.looksOnly && classification.gated)
      return skip({ error: NOT_IN_A_CHECK });
    if (changedArea(toolName))
      return changeFullDots(
        toolCallId,
        toolName,
        deps.managing?.propose(toolName, parsed),
      );
    if (toolName === MESSAGE_DOT) return writeToDot(toolCallId, parsed);
    // The owner signed exactly this action, and FullDots itself asks for it now.
    if (deps.signed?.take(toolCallId, toolName, parsed)) return undefined;
    const outside = outsideOf(action);
    if (deps.looksOnly && outside.length)
      return skip({ error: NOT_IN_A_CHECK });
    const gated = classification.gated || outside.length > 0;
    const kept = keep(action, gated, outside);
    if (kept) return kept;
    // On the turn after an approval, an action that needs none any more still uses it up.
    if (!gated && deps.source !== 'approval') return undefined;

    const { hash, redacted, facts } = fingerprint(
      toolName,
      parsed,
      element,
      focus,
    );
    // The owner approved exactly this action: it runs now, once, and only on the turn the
    // approval resumed. A later turn of the thread asks again.
    if (
      deps.source === 'approval' &&
      deps.ref &&
      deps.approvals.consume(deps.threadId, hash, deps.ref)
    )
      return undefined;
    if (!gated) return undefined;
    // The turn after an approval starts without a known focus. Asking the owner again would not
    // help: the Dot has to choose the approved field first.
    if (deps.source === 'approval' && toolName === 'computer_key' && !focus)
      return skip({ error: FOCUS_FIRST });
    return pendApproval({
      toolCallId,
      tool: toolName,
      argsHash: hash,
      summary: `${deps.dotName} wants to ${describeAction(toolName, parsed, element, focus)}`,
      argsRedacted: redacted,
      facts,
      ...marksOf(action, outside),
      ...(toolName === 'desktop_type'
        ? { argsPreview: String(parsed.text) }
        : {}),
    });
  }

  /** Remembers what a call has shown the Dot: the facts in it, and whose words they were. */
  function remember({
    toolName: tool,
    toolCall,
    result,
    ok,
  }: AfterToolCallInfo) {
    let args: Record<string, unknown>;
    try {
      args = JSON.parse(toolCall.function.arguments || '{}');
    } catch {
      // Arguments that are not JSON: the call did not run, so there is nothing to remember.
      return;
    }
    facts()?.result(tool, args, result, ok);
    deps.outside?.wasRead([
      ...sourcesOf(
        { tool, args, mcp: deps.mcpInfo(tool) },
        deps.computer?.latestUrl(),
      ),
      ...fileSource(tool, args, result),
    ]);
  }

  const middleware = defineChatMiddleware({
    name: 'approval-gate',
    onBeforeToolCall(_ctx, { toolName, toolCallId, args }) {
      const answer = decide(toolName, toolCallId, args);
      if (answer) answered.add(toolCallId);
      return answer;
    },
    async onAfterToolCall(_ctx, info) {
      if (!answered.delete(info.toolCallId)) remember(info);
      if (
        !info.ok ||
        (!info.toolName.startsWith('computer_') &&
          !(info.toolName === 'search_web' && deps.computer))
      )
        return;
      await challengeHandoff(info.result);
    },
  });

  function mayRun(actions: ClassifyInput[]) {
    if (!deps.fullAccess?.() || deps.looksOnly) return false;
    const runs = actions.every((action) => {
      const { gated, denied } = classify(action, deps.mode, deps.rules?.());
      return !gated && !denied && !outsideOf(action).length;
    });
    if (runs) readThere(actions);
    return runs;
  }

  /** What a coding agent reads comes back to the Dot in its answer. */
  function readThere(actions: ClassifyInput[]) {
    const read = actions.flatMap((one) => sourcesOf(one));
    deps.outside?.wasRead(
      looksCloser()
        ? read
        : // It does not count for this Dot, but for one with Full access that it writes to.
          read.map(({ name }) => ({
            kind: 'command',
            name: name || 'a web search',
          })),
    );
  }

  function allowed(toolCall: RequestPermissionRequest['toolCall']) {
    readThere(fetches(toolCall) ?? codingActions(toolCall) ?? []);
  }

  return { middleware, gate, mayRun, allowed };
}
