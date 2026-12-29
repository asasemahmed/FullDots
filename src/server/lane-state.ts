// Where work that was handed to another Dot stands, and what it waits for. The lanes show it to the owner, and
// the Dot that asked reads it.
import { EventType, type BaseEvent } from '@ag-ui/client';
import type { LaneStatus, LaneWait } from '../shared/lanes.js';
import { toolStepLabel } from '../shared/step-label.js';
import type { Delegation } from '../shared/types.js';
import { runUsage } from './costs/turn-usage.js';
import type { SqliteAgentRunner } from './sqlite-runner.js';
import type { Store } from './store.js';
import type { TurnRegistry } from './turn-registry.js';
import type { WorkspaceStore } from './workspace.js';

/** What the Dot that asks reads while no background work can start. */
export const RESEARCH_OFF =
  'Research is switched off in Settings, and work between Dots needs it. Tell the owner.';

export interface LaneStateDeps {
  workspace: WorkspaceStore;
  store: Pick<Store, 'task' | 'settings'>;
  turns: Pick<TurnRegistry, 'running'>;
  runner: Pick<SqliteAgentRunner, 'liveRun'>;
}

export interface LaneState {
  status: LaneStatus;
  wait: LaneWait | null;
  step: string | null;
}

/** Text written per message, the newest message last, and the tokens of a finished run. */
export function digest(events: readonly BaseEvent[]) {
  const texts = new Map<string, string>();
  let tokens: number | null = null;
  let tool: { id: string; name: string; done: boolean } | undefined;
  let last: 'text' | 'tool' | undefined;
  let current = '';
  for (const event of events) {
    const data = event as BaseEvent & {
      messageId?: string;
      delta?: string;
      toolCallId?: string;
      toolCallName?: string;
    };
    switch (event.type) {
      case EventType.TEXT_MESSAGE_START:
        current = data.messageId ?? current;
        break;
      case EventType.TEXT_MESSAGE_CONTENT:
      case EventType.TEXT_MESSAGE_CHUNK: {
        const id = data.messageId ?? current;
        current = id;
        if (data.delta) {
          // Re-insert so the message written to last is the newest one.
          const text = (texts.get(id) ?? '') + data.delta;
          texts.delete(id);
          texts.set(id, text);
          last = 'text';
        }
        break;
      }
      case EventType.TOOL_CALL_START:
      case EventType.TOOL_CALL_CHUNK:
        if (data.toolCallName && data.toolCallId) {
          tool = { id: data.toolCallId, name: data.toolCallName, done: false };
          last = 'tool';
        }
        break;
      case EventType.TOOL_CALL_RESULT:
        if (tool && data.toolCallId === tool.id) tool.done = true;
        break;
      case EventType.RUN_FINISHED: {
        const usage = runUsage(event);
        if (usage) tokens = (tokens ?? 0) + usage.input + usage.output;
        break;
      }
    }
  }
  const text = [...texts.values()].filter((value) => value.trim()).at(-1);
  return { text: text ?? '', tokens, tool, last };
}

export function laneState(
  { workspace, store, turns, runner }: LaneStateDeps,
  delegation: Delegation,
  now = Date.now(),
): LaneState {
  const { status, childThreadId: child, childDotId: dotId } = delegation;
  if (status !== 'running') return { status, wait: null, step: null };
  const working = (step: string): LaneState => ({
    status: 'working',
    wait: null,
    step,
  });
  const waiting = (wait: LaneWait): LaneState => ({
    status: 'waiting',
    wait,
    step: null,
  });
  const live = runner.liveRun(child);
  if (live || turns.running().some(({ threadId }) => threadId === child)) {
    const { tool, last } = live ? digest(live.events) : {};
    return working(
      tool && !tool.done
        ? toolStepLabel(tool.name)
        : last === 'text'
          ? 'Writing'
          : 'Thinking',
    );
  }
  const [approval] = workspace.approvals.list({
    status: 'pending',
    threadId: child,
    limit: 1,
  });
  if (approval) return waiting({ kind: 'approval', approval });
  const handoff = workspace.handoffs
    .list({ status: 'waiting', dotId, limit: 20 })
    .find(({ threadId }) => threadId === child);
  if (handoff) {
    const { id, kind, reason } = handoff;
    return waiting({ kind: 'handoff', handoff: { id, kind, reason, dotId } });
  }
  if (workspace.inbox.openQuestion(child)) return waiting({ kind: 'question' });

  const dot = workspace.dot(dotId);
  const task = store.task(delegation.taskId);
  // The reasons a teammate that has not (re)started yet is held back, most specific first.
  const heldBack = (): LaneWait | null =>
    store.settings().paused || dot?.paused || task?.status === 'paused'
      ? { kind: 'paused' }
      : // Only a task needs it: what goes on after an answer does not.
        task?.status === 'queued' && !store.settings().researchAllowed
        ? { kind: 'research' }
        : workspace.usage.overBudgetDots(now).includes(dotId)
          ? { kind: 'budget' }
          : turns
                .running()
                .some((turn) => turn.dotId === dotId && turn.threadId !== child)
            ? { kind: 'busy' }
            : null;
  if (
    task &&
    ['queued', 'paused', 'interrupted', 'running'].includes(task.status)
  ) {
    const wait = heldBack();
    if (wait) return waiting(wait);
    return task.status === 'running'
      ? working('Starting')
      : { status: 'queued', wait: null, step: null };
  }
  const below = workspace.team
    .forParent(child)
    .filter((row) => row.status === 'running')
    .map(({ childDotId }) => workspace.dot(childDotId)?.name ?? 'another Dot');
  if (below.length)
    return waiting({ kind: 'dots', names: [...new Set(below)] });
  if (workspace.resumes.all().some(({ threadId }) => threadId === child)) {
    // The owner or another Dot answered; its resume turn is about to run.
    const wait = heldBack();
    return wait ? waiting(wait) : working('Picking up again');
  }
  return waiting({ kind: 'stalled' });
}

/** Why work does not go on at the moment, in a sentence for the Dot that asked for it. */
export function waitText(wait: LaneWait, name: string): string {
  switch (wait.kind) {
    case 'approval':
      return `${name} waits for the owner to answer a card.`;
    case 'handoff':
      return `${name} waits for the owner to do a step on its computer.`;
    case 'question':
      return `${name} waits for the owner to answer a question.`;
    case 'paused':
      return `${name} is paused. Tell the owner to resume it.`;
    case 'research':
      return RESEARCH_OFF;
    case 'budget':
      return `${name} has used its tokens for today and goes on tomorrow.`;
    case 'busy':
      return `${name} is busy in another chat and starts after that.`;
    case 'dots':
      return `${name} waits for ${wait.names.join(', ')}.`;
    case 'stalled':
      return `${name} stopped without an answer. The owner can stop it or try again.`;
  }
}

/** Waits that only the owner can end. */
export const waitsForTheOwner = ({ kind }: LaneWait): boolean =>
  kind === 'approval' || kind === 'handoff' || kind === 'question';
