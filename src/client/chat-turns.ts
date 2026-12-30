// Pure helpers that turn the AG-UI message list into what the chat renders.
//
// The runtime streams a whole agent run into ONE assistant message: every text
// segment is appended to `content` and every tool call is pushed onto
// `toolCalls`, with the tool results arriving as separate `role: "tool"`
// messages. The relative order of text and tool calls inside that message is
// therefore not recoverable, so actions are shown first and the reply after
// them. Transcripts that do split a turn across several assistant messages are
// laid out chronologically instead, and their computer calls are merged into a
// single activity block.
import type { AssistantMessage, Message, ToolCall } from '@ag-ui/core';
import {
  startedWith,
  type CallReceipt,
  type HandoffResult,
  type PausedResult,
  type PendingApprovalResult,
  type TurnSource,
} from '../shared/types';
import { isLaneTool } from '../shared/lanes';
import { MESSAGE_DOT } from '../shared/writing';
import {
  httpsConnectUrl,
  isToolkitSlug,
  parseConnectFields,
} from '../shared/composio';
import type { FileKind } from '../shared/space-files';
import type { Receipt } from '../shared/receipt';
import { callRef, connectChoice } from '../shared/connect';
import { ASK_FOR_TRY } from '../shared/first-try';
import {
  ADD_CONNECTOR,
  addedConnector,
  SET_UP,
  setUpStart,
  type SetUpStart,
} from '../shared/managing';
import { pageReviewTool } from '../shared/page-review';
import {
  PICTURE_ID,
  SEARCH_IMAGES,
  type FoundPicture,
} from '../shared/pictures';
import {
  parseProposal,
  PROPOSE_SCHEDULE,
  type ScheduleProposal,
} from '../shared/schedule-proposal';

export function isComputerTool(name: string): boolean {
  return name.startsWith('computer_');
}

/** Tools whose calls fold into the compact activity block: the computer and connector tools. */
export function isActivityTool(name: string): boolean {
  return isComputerTool(name) || name.startsWith('mcp__');
}

export type ApprovalToolResult = PendingApprovalResult | HandoffResult;

const FILE_TOOLS: readonly string[] = [
  'save_space_file',
  'copy_computer_file_to_space',
  'update_space_file',
];
const PAGE_TOOLS: readonly string[] = ['create_space_page', 'edit_space_page'];

/** Tools whose result is a card, so a message holding only such a call is still shown. */
export function hasResultCard(name: string): boolean {
  return (
    FILE_TOOLS.includes(name) ||
    PAGE_TOOLS.includes(name) ||
    name === 'list_assumptions' ||
    name === ASK_FOR_TRY ||
    name === PROPOSE_SCHEDULE ||
    name === ADD_CONNECTOR ||
    name === SET_UP
  );
}

/** The guesses in a `list_assumptions` result, or undefined (including for an error). */
export function parseAssumptions(
  toolName: string,
  raw: string | undefined,
): { id: string; guess: string; reason: string }[] | undefined {
  if (toolName !== 'list_assumptions' || !raw) return undefined;
  try {
    const { assumptions } = JSON.parse(raw) as { assumptions?: unknown };
    if (!Array.isArray(assumptions)) return undefined;
    const items = (assumptions as Record<string, unknown>[])
      .filter(
        (item) =>
          typeof item?.id === 'string' &&
          typeof item.guess === 'string' &&
          typeof item.reason === 'string',
      )
      .map(({ id, guess, reason }) => ({
        id: id as string,
        guess: guess as string,
        reason: reason as string,
      }));
    return items.length ? items : undefined;
  } catch {
    return undefined;
  }
}

/** Calls that are no step in the list: they have a block, a card or a form of their own. */
const isStep = (name: string) =>
  !isActivityTool(name) &&
  !isLaneTool(name) &&
  !['request_approval', 'request_handoff', pageReviewTool.name].includes(name);

/** The pictures in a `search_images` result, or undefined (including for an error). */
export function parsePictures(
  raw: string | undefined,
): FoundPicture[] | undefined {
  try {
    const { pictures } = JSON.parse(raw ?? '') as { pictures?: unknown };
    if (!Array.isArray(pictures)) return undefined;
    return (pictures as Record<string, unknown>[]).flatMap(
      ({ id, title, url }) =>
        typeof id === 'string' &&
        PICTURE_ID.test(id) &&
        typeof title === 'string' &&
        typeof url === 'string' &&
        /^https?:\/\//.test(url)
          ? [{ id, title, url }]
          : [],
    );
  } catch {
    return undefined;
  }
}

/** What a Dot asks the owner to try first, or undefined (including for an error). */
export function parseFirstTry(
  toolName: string,
  raw: string | undefined,
): string | undefined {
  if (toolName !== ASK_FOR_TRY || !raw) return undefined;
  try {
    const { status, topic } = JSON.parse(raw) as Record<string, unknown>;
    return status === 'asked' && typeof topic === 'string' ? topic : undefined;
  } catch {
    return undefined;
  }
}

/** A page a Dot created or edited, as the tool result reports it. */
export interface SavedPage {
  id: string;
  spaceId: string;
  title: string;
  /** True when the Dot edited an existing page. */
  updated: boolean;
  space: string;
}

/** What the owner opened from a card, shown in the side pane. */
export interface PaneItem {
  type: 'file' | 'page';
  spaceId: string;
  id: string;
}

/** The page in a `create_space_page` or `edit_space_page` result, or undefined (including for an error). */
export function parseSavedPage(
  toolName: string,
  raw: string | undefined,
): SavedPage | undefined {
  if (!PAGE_TOOLS.includes(toolName) || !raw) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return undefined;
  const { id, spaceId, title, space } = data as Record<string, unknown>;
  if (
    typeof id !== 'string' ||
    typeof spaceId !== 'string' ||
    typeof title !== 'string'
  )
    return undefined;
  return {
    id,
    spaceId,
    title,
    updated: toolName === 'edit_space_page',
    space: typeof space === 'string' ? space : '',
  };
}

/** A file a Dot saved in a Space, as its tool result reports it. Never holds the file's contents. */
export interface SavedFile {
  id: string;
  spaceId: string;
  name: string;
  kind: FileKind;
  size: number;
  /** True when the Dot changed a file that was already there. */
  updated: boolean;
  /** The Space's name, for the card. */
  space: string;
}

const FILE_KINDS: readonly string[] = [
  'markdown',
  'html',
  'csv',
  'text',
  'json',
  'image',
  'pdf',
  'word',
  'sheet',
  'download',
];

/** The saved file in a `save_space_file` or `copy_computer_file_to_space` result, or undefined. */
export function parseSavedFile(raw: string | undefined): SavedFile | undefined {
  if (!raw || !raw.includes('"saved"')) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return undefined;
  const { saved, file, space, updated } = data as Record<string, unknown>;
  if (saved !== true || !file || typeof file !== 'object') return undefined;
  const { id, spaceId, name, kind, size } = file as Record<string, unknown>;
  if (
    typeof id !== 'string' ||
    typeof spaceId !== 'string' ||
    typeof name !== 'string' ||
    typeof kind !== 'string' ||
    !FILE_KINDS.includes(kind) ||
    typeof size !== 'number'
  )
    return undefined;
  return {
    id,
    spaceId,
    name,
    kind: kind as FileKind,
    size,
    updated: updated === true,
    space: typeof space === 'string' ? space : '',
  };
}

/** A tool result that asks the owner for something (an approval, a handoff), or undefined. */
export function parseApprovalResult(
  raw: string | undefined,
): ApprovalToolResult | undefined {
  if (!raw || !raw.includes('"status"')) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!data || typeof data !== 'object' || Array.isArray(data))
    return undefined;
  const record: Record<string, unknown> = Object.fromEntries(
    Object.entries(data),
  );
  const str = (key: string) =>
    typeof record[key] === 'string' ? record[key] : '';
  if (record.status === 'pending_approval')
    return {
      status: 'pending_approval',
      approvalId: str('approvalId'),
      summary: str('summary'),
      exact: str('exact'),
      ...(record.partial === true ? { partial: true as const } : {}),
      ...(record.advisory === true ? { advisory: true as const } : {}),
    };
  if (record.status === 'handoff') {
    const kinds = ['credential', 'two_factor', 'captcha', 'other'] as const;
    const url = httpsConnectUrl(record.url);
    const fields = parseConnectFields(record.fields);
    const toolkit = isToolkitSlug(record.toolkit) ? record.toolkit : undefined;
    const keyForm = fields && toolkit ? { fields, toolkit } : undefined;
    return {
      status: 'handoff',
      handoffId: str('handoffId'),
      kind: kinds.find((kind) => kind === record.kind) ?? 'other',
      reason: str('reason'),
      ...(keyForm ? keyForm : {}),
      ...(url && !keyForm ? { url } : {}),
    };
  }
  return undefined;
}

/** The tools that give something to another Dot. */
const GIVES: readonly string[] = [MESSAGE_DOT, 'delegate_to_dot'];

/** Not run, because an earlier call of the same reply waits for the owner. The Dot makes it again after that. */
function heldBack(raw: string | undefined): boolean {
  if (!raw?.includes('"paused"')) return false;
  try {
    return typeof (JSON.parse(raw) as PausedResult).paused === 'string';
  } catch {
    return false;
  }
}

/**
 * The server-side reason a user message started its turn (a scheduled task, an
 * approval resume, ...), or undefined for a message the owner typed.
 */
export function turnSource(message: Message): TurnSource | undefined {
  if (message.role !== 'user') return undefined;
  const metadata: unknown = message.metadata;
  if (!metadata || typeof metadata !== 'object' || !('source' in metadata))
    return undefined;
  return startedWith(metadata.source);
}

/** Cards that stand under the whole turn. */
const BELOW: ReadonlySet<TranscriptItem['kind']> = new Set([
  'assumptions',
  'schedule',
  'connect',
  'choose',
  'set-up',
]);

export type TurnStep = { id: string; thought: string } | { call: ToolCall };

export type TranscriptItem =
  | {
      kind: 'bubble';
      key: string;
      messageId: string;
      role: string;
      content: string;
      /** Group chat: the Dot an owner message was addressed to (@Name). */
      to?: string;
      /** The same owner message again, addressed to the next mentioned Dot. */
      repeat?: boolean;
    }
  | {
      kind: 'event';
      key: string;
      source: TurnSource;
      content: string;
      /** What started the turn: the delegation whose result it delivers, the approval, ... */
      ref?: string;
    }
  /** How a turn was worked out, in one block where it began: thoughts and tool calls in order. */
  | { kind: 'steps'; key: string; steps: TurnStep[] }
  /** Pictures a Dot found on the web; undefined while it searches, and when it failed. */
  | { kind: 'pictures'; key: string; pictures?: FoundPicture[]; done: boolean }
  | { kind: 'activity'; key: string; calls: ToolCall[] }
  | { kind: 'tools'; key: string; message: AssistantMessage }
  /** What a turn gave to other Dots (delegate_to_dot, message_dot, check_delegation): the work band. */
  | { kind: 'band'; key: string; calls: ToolCall[] }
  | {
      kind: 'approval';
      key: string;
      toolCallId: string;
      result: ApprovalToolResult;
    }
  | { kind: 'receipt'; key: string; call: CallReceipt }
  /** A file a Dot saved in a Space: a card that opens the viewer. */
  | { kind: 'file'; key: string; file: SavedFile }
  /** A page a Dot created or edited: a card that opens it beside the chat. */
  | { kind: 'page'; key: string; page: SavedPage }
  /** What the turn really did, under its reply. */
  | { kind: 'done'; key: string; receipt: Receipt }
  /** What the Dot had to guess: a list under the reply. */
  | {
      kind: 'assumptions';
      key: string;
      assumptions: { id: string; guess: string; reason: string }[];
    }
  /** A schedule the Dot filled in, for the owner to turn on. */
  | { kind: 'schedule'; key: string; proposal: ScheduleProposal }
  /** A connector the Dot added, which the owner may still have to sign in to. */
  | { kind: 'connect'; key: string; connector: { id: string; name: string } }
  /** The owner chooses what to connect. Folded once they wrote something else. */
  | {
      kind: 'choose';
      key: string;
      card: string;
      service: string;
      old?: boolean;
    }
  /** The team or the Dots that were set up: a card that opens them. */
  | { kind: 'set-up'; key: string; start: SetUpStart }
  /** Room for the owner's own try, under the question of the Dot. */
  | { kind: 'try'; key: string; topic: string };

/** Indexes of the last assistant message of every turn (a turn ends at the next user message). */
function finalAssistantIndexes(messages: Message[]): Set<number> {
  const final = new Set<number>();
  let seenAssistant = false;
  for (let index = messages.length - 1; index >= 0; index--) {
    const role = messages[index].role;
    if (role === 'user') seenAssistant = false;
    else if (role === 'assistant') {
      if (!seenAssistant) final.add(index);
      seenAssistant = true;
    }
  }
  return final;
}

function assistantItems(
  message: AssistantMessage,
  final: boolean,
  results: ReadonlyMap<string, string>,
): TranscriptItem[] {
  const actions: TranscriptItem[] = [];
  for (const call of message.toolCalls ?? []) {
    const last = actions.at(-1);
    if (
      GIVES.includes(call.function.name) &&
      (parseApprovalResult(results.get(call.id)) ||
        heldBack(results.get(call.id)))
    ) {
      // Nothing is on its way yet: the card of the owner says it all.
    } else if (isLaneTool(call.function.name)) {
      if (last?.kind === 'band') last.calls.push(call);
      else
        actions.push({ kind: 'band', key: `band:${call.id}`, calls: [call] });
    } else if (isActivityTool(call.function.name)) {
      if (last?.kind === 'activity') last.calls.push(call);
      else
        actions.push({
          kind: 'activity',
          key: `activity:${call.id}`,
          calls: [call],
        });
    } else if (isStep(call.function.name)) {
      actions.push({
        kind: 'steps',
        key: `steps:${call.id}`,
        steps: [{ call }],
      });
    } else if (last?.kind === 'tools') {
      last.message.toolCalls?.push(call);
    } else {
      actions.push({
        kind: 'tools',
        key: `tools:${call.id}`,
        message: { ...message, toolCalls: [call] },
      });
    }
    // The owner's card goes after the action it belongs to (a folded browser
    // step still gets its own card below the activity block).
    const asked = parseApprovalResult(results.get(call.id));
    if (asked)
      actions.push({
        kind: 'approval',
        key: `approval:${call.id}`,
        toolCallId: call.id,
        result: asked,
      });
    const file = parseSavedFile(results.get(call.id));
    if (file) actions.push({ kind: 'file', key: `file:${call.id}`, file });
    if (call.function.name === SEARCH_IMAGES)
      actions.push({
        kind: 'pictures',
        key: `pictures:${call.id}`,
        pictures: parsePictures(results.get(call.id)),
        done: results.has(call.id),
      });
    const page = parseSavedPage(call.function.name, results.get(call.id));
    if (page) actions.push({ kind: 'page', key: `page:${call.id}`, page });
    const assumptions = parseAssumptions(
      call.function.name,
      results.get(call.id),
    );
    if (assumptions)
      actions.push({
        kind: 'assumptions',
        key: `assumptions:${call.id}`,
        assumptions,
      });
    const proposal = parseProposal(call.function.name, results.get(call.id));
    if (proposal)
      actions.push({ kind: 'schedule', key: `schedule:${call.id}`, proposal });
    const connector = addedConnector(call.function.name, results.get(call.id));
    if (connector)
      actions.push({ kind: 'connect', key: `connect:${call.id}`, connector });
    const choice = connectChoice(call.function.name, results.get(call.id));
    if (choice) {
      const card = callRef(call.id, choice.card);
      actions.push({
        kind: 'choose',
        key: card,
        card,
        service: choice.service,
      });
    }
    const start = setUpStart(call.function.name, results.get(call.id));
    if (start)
      actions.push({ kind: 'set-up', key: `set-up:${call.id}`, start });
    const topic = parseFirstTry(call.function.name, results.get(call.id));
    if (topic) actions.push({ kind: 'try', key: `try:${call.id}`, topic });
  }
  const content = typeof message.content === 'string' ? message.content : '';
  if (!content.trim()) return actions;
  const bubble: TranscriptItem = {
    kind: 'bubble',
    key: `${message.id}:text`,
    messageId: message.id,
    role: 'assistant',
    content,
  };
  // An intermediate message's text is what the assistant said before acting.
  if (!final) return [bubble, ...actions];
  // The last message of a turn: actions first, then the reply, then every file and page it saved.
  // Other tools' own UI (for example a page review waiting for the user) and the work band of its
  // hand-offs stay last.
  const saved = (item: TranscriptItem) =>
    item.kind === 'file' || item.kind === 'page';
  const rest = actions.filter((item) => !saved(item));
  let end = rest.length;
  while (
    end > 0 &&
    (rest[end - 1].kind === 'tools' || rest[end - 1].kind === 'band')
  )
    end--;
  return [
    ...rest.slice(0, end),
    bubble,
    ...actions.filter(saved),
    ...rest.slice(end),
  ];
}

/** The Dot an owner message was addressed to in a group chat (metadata `to`). */
export function addressedTo(message: Message): string | undefined {
  const metadata: unknown = message.metadata;
  return metadata &&
    typeof metadata === 'object' &&
    'to' in metadata &&
    typeof metadata.to === 'string'
    ? metadata.to
    : undefined;
}

/** The reply that an owner message answers by a click on it (metadata `pressed`). */
export function pressedOn(message: Message): string | undefined {
  const metadata: unknown = message.metadata;
  return message.role === 'user' &&
    metadata &&
    typeof metadata === 'object' &&
    'pressed' in metadata &&
    typeof metadata.pressed === 'string'
    ? metadata.pressed
    : undefined;
}

/** The id a server-started turn carries in its metadata (`ref`), if any. */
export function turnRef(message: Message): string | undefined {
  const metadata: unknown = message.metadata;
  return metadata &&
    typeof metadata === 'object' &&
    'ref' in metadata &&
    typeof metadata.ref === 'string'
    ? metadata.ref
    : undefined;
}

/** A text message: the owner's bubble, or an event line when the server started the turn. */
function textItem(message: Message, content: string): TranscriptItem {
  const source = turnSource(message);
  const to = message.role === 'user' ? addressedTo(message) : undefined;
  const ref = source ? turnRef(message) : undefined;
  return source
    ? {
        kind: 'event',
        key: `${message.id}:text`,
        source,
        content,
        ...(ref ? { ref } : {}),
      }
    : {
        kind: 'bubble',
        key: `${message.id}:text`,
        messageId: message.id,
        role: message.role,
        content,
        ...(to ? { to } : {}),
      };
}

export function buildTranscriptItems(
  messages: Message[],
  receipts: CallReceipt[],
  results: ReadonlyMap<string, string> = toolResults(messages),
  done: ReadonlyMap<string, Receipt> = new Map(),
): TranscriptItem[] {
  const ids = new Set(messages.map((message) => message.id));
  const items: TranscriptItem[] = receipts
    .filter((call) => !call.anchorMessageId || !ids.has(call.anchorMessageId))
    .map((call) => ({ kind: 'receipt', key: `receipt:${call.id}`, call }));
  const final = finalAssistantIndexes(messages);
  // What a Dot had to guess, and the schedules it proposes, stand under everything its turn made, the
  // final reply included.
  const below: TranscriptItem[] = [];
  let openTry: TranscriptItem | undefined;
  let steps: Extract<TranscriptItem, { kind: 'steps' }> | undefined;
  messages.forEach((message, index) => {
    if (message.role === 'user') {
      steps = undefined;
      items.push(...below.splice(0));
      // Whatever the owner wrote is the answer.
      openTry = undefined;
      if (!turnSource(message))
        for (const item of items) if (item.kind === 'choose') item.old = true;
    }
    const incoming: TranscriptItem[] =
      message.role === 'assistant'
        ? assistantItems(message, final.has(index), results)
        : typeof message.content === 'string' && message.content.trim()
          ? [
              message.role === 'reasoning'
                ? {
                    kind: 'steps',
                    key: `steps:${message.id}`,
                    steps: [{ id: message.id, thought: message.content }],
                  }
                : textItem(message, message.content),
            ]
          : [];
    for (const item of incoming) {
      if (BELOW.has(item.kind)) {
        below.push(item);
        continue;
      }
      if (item.kind === 'try') {
        openTry = item;
        continue;
      }
      // One block a turn, so thinking between actions does not split the activity block.
      if (item.kind === 'steps') {
        if (steps) steps.steps.push(...item.steps);
        else items.push((steps = item));
        continue;
      }
      const last = items.at(-1);
      if (item.kind === 'activity' && last?.kind === 'activity')
        last.calls.push(...item.calls);
      else if (item.kind === 'band' && last?.kind === 'band')
        last.calls.push(...item.calls);
      else {
        // One message to several Dots is stored once per Dot; show it once.
        if (item.kind === 'bubble' && item.to) {
          const previous = items.findLast(
            (entry) => entry.kind === 'bubble' && entry.role === 'user',
          );
          if (
            previous?.kind === 'bubble' &&
            previous.to &&
            previous.to !== item.to &&
            previous.content === item.content
          )
            item.repeat = true;
        }
        items.push(item);
      }
    }
    const receipt = done.get(message.id);
    if (receipt)
      items.push({ kind: 'done', key: `done:${message.id}`, receipt });
    for (const call of receipts)
      if (call.anchorMessageId === message.id)
        items.push({ kind: 'receipt', key: `receipt:${call.id}`, call });
  });
  return [...items, ...below, ...(openTry ? [openTry] : [])];
}

/** Tool results by tool call id, from `role: "tool"` messages. */
export function toolResults(messages: Message[]): Map<string, string> {
  const results = new Map<string, string>();
  for (const message of messages)
    if (message.role === 'tool' && typeof message.content === 'string')
      results.set(message.toolCallId, message.content);
  return results;
}

/**
 * Steps in the order they happened. One message can hold every tool call of a turn, so a call counts from
 * its result; one without a result is still running.
 */
export function inOrder(
  steps: readonly TurnStep[],
  messages: readonly Message[],
): TurnStep[] {
  const places = new Map(
    messages.map((message, index) => [
      message.role === 'tool' ? message.toolCallId : message.id,
      index,
    ]),
  );
  const place = (step: TurnStep) =>
    places.get('call' in step ? step.call.id : step.id) ?? messages.length;
  return [...steps].sort((a, b) => place(a) - place(b));
}

/** Approval ids of every `pending_approval` tool result, in conversation order. */
export function approvalIds(results: ReadonlyMap<string, string>): string[] {
  const ids: string[] = [];
  for (const raw of results.values()) {
    const asked = parseApprovalResult(raw);
    if (asked?.status === 'pending_approval' && asked.approvalId)
      ids.push(asked.approvalId);
  }
  return ids;
}

/** Handoff ids of every `handoff` tool result, in conversation order. */
export function handoffIds(results: ReadonlyMap<string, string>): string[] {
  const ids: string[] = [];
  for (const raw of results.values()) {
    const asked = parseApprovalResult(raw);
    if (asked?.status === 'handoff' && asked.handoffId)
      ids.push(asked.handoffId);
  }
  return ids;
}
