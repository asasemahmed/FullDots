// A Dot fills in a schedule when the owner asks for something that repeats. Only the owner turns it on.
import type { Message } from '@ag-ui/core';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import {
  proposeScheduleInput,
  proposeScheduleTool,
} from '../src/server/schedules/propose.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  PROPOSE_SCHEDULE,
  type ScheduleProposal,
} from '../src/shared/schedule-proposal.js';
import type { TurnSource } from '../src/shared/types.js';
import { flowHash } from '../src/client/app-hash';
import { ChatTranscript } from '../src/client/ChatTranscript';
import {
  SchedulesContext,
  type ChatSchedules,
} from '../src/client/schedule/ScheduleProposalCard';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const TASK = 'Look at the status page. Tell me about outages.';
const propose = async (input: Record<string, unknown>) => {
  const tool = proposeScheduleTool({
    timeZone: () => 'Europe/Berlin',
    check: () => {},
  });
  const parsed = proposeScheduleInput.parse({
    kind: 'check',
    task: TASK,
    ...input,
  });
  return (await tool.execute!(parsed)) as {
    status: string;
    proposal: ScheduleProposal;
  };
};

describe('what a Dot can propose', () => {
  it('fills in a time of day on the clock of the owner', async () => {
    const { status, proposal } = await propose({
      time: '08:00',
      days: [5, 1, 1],
    });
    expect(status).toBe('proposed');
    expect(proposal).toEqual({
      kind: 'check',
      prompt: TASK,
      clock: { time: '08:00', days: [1, 5], timeZone: 'Europe/Berlin' },
      intervalSeconds: null,
    });
    const daily = await propose({ time: '21:30' });
    expect(daily.proposal.clock!.days).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });

  it('fills in an interval', async () => {
    const { proposal } = await propose({ every: { amount: 30, unit: 'days' } });
    expect(proposal).toMatchObject({ clock: null, intervalSeconds: 2_592_000 });
  });

  it('refuses what the form would refuse', () => {
    const problem = (input: Record<string, unknown>) =>
      proposeScheduleInput.safeParse({ kind: 'check', task: TASK, ...input })
        .error?.issues[0]?.message;
    expect(problem({})).toContain('either');
    expect(
      problem({ time: '08:00', every: { amount: 1, unit: 'days' } }),
    ).toContain('either');
    expect(problem({ time: '8 am' })).toContain('HH:MM');
    expect(
      problem({ days: [1], every: { amount: 1, unit: 'days' } }),
    ).toContain('needs a');
    expect(problem({ every: { amount: 53, unit: 'weeks' } })).toContain(
      'one year',
    );
    expect(problem({ time: '08:00' })).toBeUndefined();
  });
});

function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'fixture',
    model: 'custom-model',
    baseUrl: 'https://unused.invalid/v1',
    voiceName: 'marin',
  });
  const config = { mode: 'live' as const, baseUrl: 'https://unused.invalid' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const offered: string[][] = [];
  const calls: Record<string, unknown>[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const { tools = [] } = JSON.parse(String(init?.body)) as {
      tools?: { function: { name: string } }[];
    };
    offered.push(tools.map((tool) => tool.function.name));
    const args = calls.shift();
    if (!args) return completion({ role: 'assistant', content: 'See below.' });
    return completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: 'call_1',
            type: 'function',
            function: {
              name: PROPOSE_SCHEDULE,
              arguments: JSON.stringify(args),
            },
          },
        ],
      },
      'tool_calls',
    );
  });
  const dot = workspace.dots()[0]!;
  // A Dot that may change its routines makes one instead of proposing it.
  workspace.setManages(dot.id, []);
  workspace.bindThread('chat', dot.id, 'Our host');
  const say = (source?: TurnSource) =>
    platform.turn('chat', 'Watch our host', new AbortController().signal, {
      ...(source ? { source, ref: 'x' } : {}),
    });
  return { store, workspace, platform, app, offered, calls, dot, say };
}

describe('a proposal in a chat', () => {
  it('stores nothing, and what it holds can be turned on as it is', async () => {
    const t = install();
    t.calls.push({ kind: 'check', task: TASK, time: '08:00', days: [1] });
    expect(await t.say()).toBe('See below.');
    expect(t.store.tasks()).toEqual([]);

    const result = t.platform.runner
      .getThreadMessages('chat')
      .find((message) => message.role === 'tool');
    const { proposal } = JSON.parse(String(result!.content)) as {
      proposal: ScheduleProposal;
    };
    const { kind, prompt, clock } = proposal;
    const response = await t.app.request('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, prompt, clock, threadId: 'chat' }),
    });
    expect(response.status).toBe(201);
    // The words are the Dot's until the owner has read them, and theirs when they wrote others.
    expect(t.store.tasks()).toMatchObject([
      { kind: 'check', prompt: TASK, createdBy: t.dot.id, wroteAfter: [] },
    ]);
    await t.app.request('/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ kind, prompt: 'Mine.', clock, threadId: 'chat' }),
    });
    expect(
      t.store.tasks().find(({ prompt: text }) => text === 'Mine.'),
    ).toMatchObject({ createdBy: null, wroteAfter: null });
  });

  it('is only possible where the owner can answer it', async () => {
    const t = install();
    await t.say();
    expect(t.offered.at(-1)).toContain(PROPOSE_SCHEDULE);
    for (const source of ['task', 'trigger', 'channel', 'approval'] as const) {
      await t.say(source);
      expect(t.offered.at(-1)).not.toContain(PROPOSE_SCHEDULE);
    }
    const guest = t.workspace.createDot(
      t.dot.spaceId,
      'Scout',
      'Finds things.',
      true,
      true,
    );
    t.workspace.participants.add('chat', guest.id);
    await t.say();
    expect(t.offered.at(-1)).not.toContain(PROPOSE_SCHEDULE);
  });
});

describe('the card', () => {
  const proposal: ScheduleProposal = {
    kind: 'check',
    prompt: TASK,
    clock: { time: '08:00', days: [1, 2, 3, 4, 5], timeZone: 'Asia/Tokyo' },
    intervalSeconds: null,
  };
  const messages = [
    { id: 'u1', role: 'user', content: 'Watch our host' },
    {
      id: 'a1',
      role: 'assistant',
      content: 'See below.',
      toolCalls: [
        {
          id: 'c1',
          type: 'function',
          function: { name: PROPOSE_SCHEDULE, arguments: '{}' },
        },
      ],
    },
    {
      id: 't1',
      role: 'tool',
      toolCallId: 'c1',
      content: JSON.stringify({ status: 'proposed', proposal }),
    },
    { id: 'u2', role: 'user', content: 'Thanks' },
  ] as Message[];
  const show = async (tasks: object[] = []) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const chat = {
      tasks: tasks as ChatSchedules['tasks'],
      turnOn: vi.fn(async () => {}),
      change: vi.fn(),
    };
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(
        <SchedulesContext.Provider value={chat}>
          <ChatTranscript
            messages={messages.filter(({ role }) => role !== 'tool')}
            allMessages={messages}
            calls={[]}
          />
        </SchedulesContext.Provider>,
      );
    });
    cleanups.push(() => act(async () => view.unmount()));
    const card = view.root.findByProps({ className: 'sched-card' });
    return { ...chat, card, all: JSON.stringify(view.toJSON()) };
  };
  const button = (
    card: Awaited<ReturnType<typeof show>>['card'],
    text: string,
  ) =>
    card.findAllByType('button').find(({ children }) => children[0] === text)!;

  it('says what and when, and turns it on or opens the form', async () => {
    const { card, all, turnOn, change } = await show();
    expect(all).toContain('weekdays at 08:00 (Asia/Tokyo)');
    // Under the reply it belongs to, above what came next.
    expect(all.indexOf('See below.')).toBeLessThan(all.indexOf(TASK));
    expect(all.indexOf(TASK)).toBeLessThan(all.indexOf('Thanks'));
    act(() => button(card, 'Change').props.onClick());
    expect(change).toHaveBeenCalledExactlyOnceWith(proposal);
    expect(turnOn).not.toHaveBeenCalled();
    await act(async () => button(card, 'Turn on').props.onClick());
    expect(turnOn).toHaveBeenCalledExactlyOnceWith(proposal);
  });

  it('shows what became of it', async () => {
    const task = {
      ...proposal,
      id: 'task-1',
      status: 'completed',
      nextRunAt: 5,
    };
    const state = async (patch: object) => {
      const { card, all } = await show([{ ...task, ...patch }]);
      expect(card.findAllByType('button')).toEqual([]);
      expect(card.findByType('a').props.href).toBe(flowHash('task-1'));
      return /"(On|Paused|Stopped)"/.exec(all)?.[1];
    };
    expect(await state({})).toBe('On');
    expect(await state({ status: 'paused' })).toBe('Paused');
    expect(await state({ status: 'failed', nextRunAt: null })).toBe('Stopped');
    // Another task, or one that was cancelled, is not this one.
    for (const patch of [{ prompt: 'Else' }, { status: 'cancelled' }]) {
      const { card } = await show([{ ...task, ...patch }]);
      expect(button(card, 'Turn on')).toBeDefined();
    }
  });

  it('says why it could not be turned on', async () => {
    const { card, turnOn } = await show();
    turnOn.mockRejectedValueOnce(new Error('Research is disabled.'));
    await act(async () => button(card, 'Turn on').props.onClick());
    expect(card.findByProps({ role: 'alert' }).children).toEqual([
      'Research is disabled.',
    ]);
  });
});
