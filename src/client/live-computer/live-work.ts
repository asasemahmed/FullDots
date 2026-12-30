// When a chat shows the small live window: only for steps that happen on the screen of a computer.
import type { Message } from '@ag-ui/core';
import type { LaneProgress } from '../../shared/lanes';
import { COMPUTER_STEP_LABELS } from '../../shared/step-label';
import { isComputerTool, toolResults } from '../chat-turns';
import {
  computerActionName,
  describeComputerSteps,
  parseResult,
} from '../ComputerToolCard';

/** Files and commands have nothing to show on a screen; the chat's steps tell about them. */
const NO_SCREEN = new Set(['files_list', 'files_read', 'files_write', 'exec']);

export interface LiveWork {
  /** The turn or hand-off it belongs to: closing the window counts for this one only. */
  key: string;
  dotId: string;
  /** The teammate's own chat, for work that was handed on. */
  threadId?: string;
  /** What it is doing: "Clicking in browser", and on what. */
  label: string;
  detail: string;
  /** The page it was last seen on. */
  url: string;
}

/** The screen work of the latest turn, or undefined when that turn used no screen. */
export function screenWork(
  messages: Message[],
  dotId: string,
): LiveWork | undefined {
  const start = messages.findLastIndex((message) => message.role === 'user');
  const calls = messages
    .slice(start + 1)
    .flatMap((message) =>
      message.role === 'assistant' ? (message.toolCalls ?? []) : [],
    )
    .filter(
      (call) =>
        isComputerTool(call.function.name) &&
        !NO_SCREEN.has(computerActionName(call.function.name)),
    );
  if (!calls.length) return undefined;
  const results = toolResults(messages);
  const step = describeComputerSteps(
    calls.map((call) => ({
      id: call.id,
      name: call.function.name,
      arguments: call.function.arguments,
    })),
    results,
    true,
  ).at(-1)!;
  let url = '';
  for (const call of calls) {
    const result = results.get(call.id);
    const at = result === undefined ? undefined : parseResult(result).url;
    if (typeof at === 'string' && /^https?:/.test(at)) url = at;
  }
  return {
    key: messages[start]?.id ?? 'turn',
    dotId,
    label: step.label,
    detail: step.detail,
    url,
  };
}

/** The words a hand-off's step has while its screen is used. "Searching the web" needs no computer. */
const SCREEN_STEPS = new Set(
  Object.entries(COMPUTER_STEP_LABELS)
    .filter(([action]) => !NO_SCREEN.has(action) && action !== 'search')
    .map(([, label]) => label),
);

/**
 * The first teammate at its screen. `current` is the hand-off already shown: it stays until it is
 * finished, also while its Dot thinks between two steps.
 */
export function laneWork(
  lanes: readonly LaneProgress[],
  current?: string,
): LiveWork | undefined {
  const lane = lanes.find(
    (item) =>
      item.finishedAt === null &&
      (item.id === current ||
        item.wait?.kind === 'handoff' ||
        SCREEN_STEPS.has(item.step ?? '')),
  );
  return (
    lane && {
      key: lane.id,
      dotId: lane.childDotId,
      threadId: lane.childThreadId,
      label: lane.step ?? 'Working',
      detail: '',
      url: '',
    }
  );
}
