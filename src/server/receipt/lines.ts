// What a tool call did, in words for the owner. The words come from the call and its result, never from
// what the model says about it.
import { SEARCH_IMAGES } from '../../shared/pictures.js';
import { MESSAGE_DOT } from '../../shared/writing.js';
import { ASK_SPACE_FILE } from '../../shared/file-reader.js';
import { ASK_FOR_TRY } from '../../shared/first-try.js';
import { PROPOSE_SCHEDULE } from '../../shared/schedule-proposal.js';
import type { ReceiptLine } from '../../shared/receipt.js';
import {
  FIND_CONNECTOR,
  LIST_TOOLS,
  changedArea,
} from '../../shared/managing.js';
import { mcpToolName } from '../../shared/step-label.js';
import { NOTHING_TO_TELL } from '../checks/tools.js';
import { TAKE_BACK_TOOLS } from '../../shared/take-back.js';
import { SENSITIVE_ACTION, type McpToolMeta } from '../approvals.js';
import {
  composioParts,
  composioSlug,
  isComposioRead,
  isComposioTool,
} from '../composio-approval.js';
import { redactForStorage } from '../redaction.js';
import { READ_SKILL } from '../skills/tools.js';

export interface FinishedCall {
  tool: string;
  args: Record<string, unknown>;
  result: unknown;
  ok: boolean;
  mcp?: McpToolMeta;
  /** For an action on a web page: the button or field, and the site. */
  target?: { name?: string; site?: string };
}

/** Lines a receipt shows at most; a long turn says how many more there are. */
export const MAX_LINES = 12;
const MAX_NAME = 80;

/** Tools that change nothing, or show the owner a card of their own. */
const SILENT = new Set([
  'search_web',
  SEARCH_IMAGES,
  'read_public_page',
  'list_authorized_spaces',
  'list_space_pages',
  'read_space_page',
  'review_space_page',
  'list_space_files',
  'read_space_file',
  // It has a line of its own (see local-reader/receipt.ts).
  ASK_SPACE_FILE,
  'past_job_times',
  'search_past_chats',
  READ_SKILL,
  'list_assumptions',
  ASK_FOR_TRY,
  PROPOSE_SCHEDULE,
  'remember_preference',
  'list_reminders',
  ...LIST_TOOLS,
  FIND_CONNECTOR,
  'check_delegation',
  NOTHING_TO_TELL,
  'request_approval',
  'request_handoff',
  'ask_owner',
  'docker_status',
  'computer_navigate',
  'computer_search',
  'computer_snapshot',
  'computer_read',
  'computer_screenshot',
  'computer_scroll',
  'computer_files_read',
  'computer_files_list',
  'desktop_screenshot',
  'desktop_scroll',
]);
const PAGE_ACTION = /^(computer_(click|type|select|key)|desktop_.+)$/;

/** False for a call that can only read or ask. */
export function mayChange(tool: string, mcp?: McpToolMeta): boolean {
  if (SILENT.has(tool)) return false;
  if (isComposioTool(tool)) return !isComposioRead(composioSlug(tool));
  return !(mcp?.readOnly && !mcp.destructive);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function named(value: unknown, fallback: string): string {
  if (typeof value !== 'string' || !value.trim()) return fallback;
  const chars = Array.from(value.replace(/\s+/g, ' ').trim());
  const text =
    chars.length > MAX_NAME
      ? `${chars.slice(0, MAX_NAME - 1).join('')}…`
      : chars.join('');
  return `“${redactForStorage(text)}”`;
}

/** What a tool of FullDots does: "Created", "create", "the page “Prices”". */
function ownAction(
  tool: string,
  args: Record<string, unknown>,
  result: Record<string, unknown>,
): [past: string, verb: string, object: string] | undefined {
  const file = isRecord(result.file) ? result.file : {};
  switch (tool) {
    case 'create_space_page':
      return [
        'Created',
        'create',
        `the page ${named(result.title ?? args.title, '')}`,
      ];
    case 'edit_space_page':
      return [
        'Edited',
        'edit',
        `the page ${named(result.title ?? args.title, '')}`,
      ];
    case 'save_space_file':
    case 'copy_computer_file_to_space':
      return [
        'Saved',
        'save',
        `the file ${named(file.name ?? args.name ?? args.path, '')}`,
      ];
    case 'update_space_file':
      return [
        'Changed',
        'change',
        `the file ${named(file.name ?? args.name, '')}`,
      ];
    case 'computer_files_write':
      return ['Saved', 'save', `${named(args.path, 'a file')} on its computer`];
    case 'mark_goal_done':
      return ['Marked', 'mark', 'the goal as reached'];
    case 'set_reminder':
      return [
        'Set',
        'set',
        `the reminder ${named(args.text, '')}${typeof result.when === 'string' ? ` for ${result.when}` : ''}`,
      ];
    case 'cancel_reminder':
      return ['Cancelled', 'cancel', `the reminder ${named(result.text, '')}`];
    case 'delegate_to_dot':
      return ['Handed', 'hand', `work to ${named(args.dot, 'a teammate')}`];
    case MESSAGE_DOT:
      return [
        'Wrote',
        'write',
        `to ${named(result.to ?? args.dot, 'another Dot')}`,
      ];
    case 'hand_to_dot':
      return [
        'Passed',
        'pass',
        `the chat to ${named(args.dot, 'another Dot')}`,
      ];
    case 'start_team_run':
      return ['Started', 'start', 'a team run'];
    default:
      return undefined;
  }
}

/** What a tool outside FullDots was asked for: "“send email” in Gmail". */
function outsideAction({ tool, args, mcp, target }: FinishedCall): string {
  if (isComposioTool(tool)) {
    const { app, action } = composioParts(composioSlug(tool));
    return `“${action}” in ${app}`;
  }
  const connector = mcpToolName(tool);
  if (connector)
    return `“${mcp?.name ?? connector.tool}” in ${connector.connector}`;
  if (PAGE_ACTION.test(tool)) {
    const where = target?.site
      ? `on ${target.site}`
      : tool.startsWith('desktop_')
        ? 'on its desktop'
        : 'in its browser';
    return target?.name && SENSITIVE_ACTION.test(target.name)
      ? `${named(target.name, 'a button')} ${where}`
      : `clicks and typing ${where}`;
  }
  switch (tool) {
    case 'computer_exec':
      return `${named(args.command, 'a command')} on its computer`;
    case 'delegate_to_coding_agent':
      return 'a coding worker on its computer';
    case 'docker_setup':
      return `the Docker step ${named(args.step, 'it was asked for')}`;
    default:
      return named(tool, 'a tool');
  }
}

/** The line of one finished call; undefined when there is nothing to tell. */
export function lineOf(call: FinishedCall): ReceiptLine | undefined {
  if (!mayChange(call.tool, call.mcp)) return undefined;
  const result = isRecord(call.result) ? call.result : {};
  // It waits for the owner, who sees that on a card of its own.
  if (
    result.paused ||
    /^(pending_approval|handoff)$/.test(String(result.status))
  )
    return undefined;
  const failed = !call.ok || !!result.error || result.isError === true;
  if (changedArea(call.tool))
    return failed
      ? { state: 'failed', text: 'Could not make a change in FullDots' }
      : { state: 'done', text: String(result.done), inFullDots: true };
  const own = ownAction(call.tool, call.args, result);
  if (own) {
    const [past, verb, object] = own;
    return failed
      ? { state: 'failed', text: `Could not ${verb} ${object.trim()}` }
      : {
          state: 'done',
          text: `${past} ${object.trim()}`,
          ...(TAKE_BACK_TOOLS.has(call.tool) ? { inSpace: true as const } : {}),
        };
  }
  const action = outsideAction(call);
  const { exitCode } = result;
  if (call.tool === 'computer_exec' && !failed && !!exitCode)
    return {
      state: 'failed',
      text: `Ran ${action}, which ended with an error (${String(exitCode)})`,
    };
  const verb = PAGE_ACTION.test(call.tool)
    ? action.startsWith('“')
      ? 'Used'
      : 'Did'
    : call.tool === 'computer_exec'
      ? 'Ran'
      : 'Called';
  return failed
    ? { state: 'failed', text: `${verb} ${action}, which failed` }
    : { state: 'called', text: `${verb} ${action}` };
}

/** What makes two calls the same attempt: a page or file by name, anything else by its whole input. */
const attempt = ({ tool, args }: FinishedCall) =>
  `${tool}:${String(args.id ?? args.path ?? args.name ?? args.title ?? JSON.stringify(args))}`;

/** The lines for actions that wait for the owner's signature. */
export function waitingLines(summaries: readonly string[]): ReceiptLine[] {
  return [...new Set(summaries)].map((summary) => {
    const times = summaries.filter((other) => other === summary).length;
    return {
      state: 'waiting',
      text: `Waits for your signature: ${summary}${times > 1 ? ` (${times} times)` : ''}`,
    };
  });
}

/** The lines of a turn: the same thing once, and no failure that a later try made good. */
export function linesOf(calls: readonly FinishedCall[]): ReceiptLine[] {
  const counted = new Map<string, { line: ReceiptLine; times: number }>();
  calls.forEach((call, index) => {
    const line = lineOf(call);
    if (!line) return;
    if (
      line.state === 'failed' &&
      calls.slice(index + 1).some((later) => {
        const next = attempt(later) === attempt(call) && lineOf(later);
        return next && next.state !== 'failed';
      })
    )
      return;
    const same = counted.get(line.text);
    if (same) same.times++;
    else counted.set(line.text, { line, times: 1 });
  });
  const lines = [...counted.values()].map(({ line, times }) => ({
    ...line,
    // Saving a page twice leaves one page; two calls to send are two messages.
    text:
      times > 1 && line.state !== 'done'
        ? `${line.text} (${times} times)`
        : line.text,
  }));
  if (lines.length <= MAX_LINES) return lines;
  const more = lines.length - MAX_LINES + 1;
  return [
    ...lines.slice(0, MAX_LINES - 1),
    {
      state: lines.slice(MAX_LINES - 1).some(({ state }) => state === 'failed')
        ? 'failed'
        : 'called',
      text: `And ${more} more, which the chat shows above`,
    },
  ];
}
