// A Dot that repeats the same call with the same answer is told once, then the turn ends with a summary.
import { EventType, type BaseEvent, type RunAgentInput } from '@ag-ui/core';
import type { AfterToolCallInfo } from '@tanstack/ai';
import { lastValueFrom, toArray } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DotAgent } from '../src/server/dot-agent.js';
import { defaultLimits } from '../src/server/limits.js';
import { loopGuard, STOP_AT, TELL_AT } from '../src/server/loop-guard.js';
import { Store } from '../src/server/store.js';
import type { TurnBudget } from '../src/server/turn-budget.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { completion } from './fixtures/model-stream.js';

const closers: { close(): void }[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  closers.splice(0).forEach((closer) => closer.close());
});

function guard(watched = false) {
  const budget: TurnBudget = {};
  const middleware = loopGuard(budget, watched);
  /** One finished tool call. */
  const call = (
    toolName: string,
    args: unknown,
    outcome: Partial<AfterToolCallInfo> = {},
  ) =>
    middleware.onAfterToolCall!(
      {} as never,
      {
        toolName,
        toolCall: { function: { arguments: JSON.stringify(args) } },
        ok: true,
        duration: 5,
        ...outcome,
      } as AfterToolCallInfo,
    );
  /** What the next model step is told, if anything. */
  const step = () =>
    (
      middleware.onConfig!(
        { phase: 'beforeModel' } as never,
        { systemPrompts: ['Base.'] } as never,
      ) as { systemPrompts: string[] } | undefined
    )?.systemPrompts.slice(1);
  return { budget, call, step };
}
const read = { path: 'a.txt' };
const same = { result: { text: 'Nothing new.' } };

describe('the guard', () => {
  it('tells the Dot once, then ends the turn', () => {
    const { budget, call, step } = guard();
    for (let n = 1; n < TELL_AT; n++) {
      call('read_space_file', read, same);
      expect(step()).toBeUndefined();
    }
    call('read_space_file', read, same);
    expect(step()).toEqual([
      expect.stringContaining('You have called read_space_file 3 times'),
    ]);
    expect(step()).toBeUndefined();
    call('read_space_file', read, same);
    expect(budget.wrapUp).toBeUndefined();
    call('read_space_file', read, same);
    expect(budget.wrapUp).toBe('circles');
  });

  it('ends the turn also in a chat when calls do not fit into a reply', () => {
    const { budget, call } = guard(true);
    const cut = {
      ok: false,
      error: Object.assign(new Error('Cut.'), { code: 'max_tokens' }),
    };
    call('write_space_file', { text: 'a' }, cut);
    call('write_space_file', { text: 'b' }, cut);
    call('read_space_file', read, same);
    call('write_space_file', { text: 'c' }, cut);
    call('write_space_file', { text: 'd' }, cut);
    expect(budget.wrapUp).toBeUndefined();
    call('write_space_file', { text: 'e' }, cut);
    expect(budget.wrapUp).toBe('circles');
  });

  it('tells the Dot again in a chat, where only the owner ends the turn', () => {
    const { budget, call, step } = guard(true);
    let told = 0;
    for (let n = 0; n < 30; n++) {
      call('read_space_file', read, same);
      told += step()?.length ?? 0;
    }
    expect(told).toBe(10);
    expect(budget.wrapUp).toBeUndefined();
  });

  it('counts a call between others, so going back and forth is noticed too', () => {
    const { budget, call, step } = guard();
    for (let n = 0; n < STOP_AT; n++) {
      call('read_space_file', { path: 'a.txt' }, same);
      call('read_space_file', { path: 'b.txt' }, same);
      step();
    }
    expect(budget.wrapUp).toBe('circles');
  });

  it('never ends a turn before the Dot was told', () => {
    const { budget, call, step } = guard();
    // One reply with many equal calls: they all finish before the next model step.
    for (let n = 0; n < 8; n++) call('read_space_file', read, same);
    expect(budget.wrapUp).toBeUndefined();
    expect(step()).toHaveLength(1);
    call('read_space_file', read, same);
    expect(budget.wrapUp).toBe('circles');
  });

  it('sees through the order of the input and values that differ every time', () => {
    const { call, step } = guard();
    for (let n = 0; n < TELL_AT; n++)
      call(
        'computer_click',
        n % 2 ? { ref: 'e1', snapshotId: n } : { snapshotId: n, ref: 'e1' },
        { result: { page: { snapshotId: n + 1, title: 'Loading' } } },
      );
    expect(step()).toHaveLength(1);
  });

  it('counts a call that fails the same way each time', () => {
    const { call, step } = guard();
    for (let n = 0; n < TELL_AT; n++)
      call(
        'computer_navigate',
        { url: 'https://example.com' },
        {
          ok: false,
          duration: 30_000,
          error: new Error('The page did not load.'),
        },
      );
    expect(step()).toHaveLength(1);
  });

  it.each([
    [
      'another answer each time',
      'read_space_file',
      (n: number) => ({ result: n }),
    ],
    ['a key press', 'computer_key', () => same],
    ['a click on the desktop', 'desktop_click', () => same],
    ['asking how far the setup is', 'docker_status', () => same],
    [
      'a command that waits',
      'computer_exec',
      () => ({ ...same, duration: 30_000 }),
    ],
  ])('leaves %s alone', (_name, tool, outcome) => {
    const { budget, call, step } = guard();
    for (let n = 0; n < 12; n++) {
      call(tool, read, outcome(n));
      expect(step()).toBeUndefined();
    }
    expect(budget.wrapUp).toBeUndefined();
  });

  it('keeps out of a turn that is ending for another reason', () => {
    const { budget, call, step } = guard();
    budget.wrapUp = 'approval';
    for (let n = 0; n < 12; n++) call('read_space_file', read, same);
    expect(step()).toBeUndefined();
    expect(budget.wrapUp).toBe('approval');
  });
});

it('ends a real turn that nobody watches with a summary, long before the steps run out', async () => {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  closers.push(store, workspace);
  const dot = workspace.dots()[0]!;
  workspace.bindThread('thread', dot.id, 'Spaces');
  const agent = new DotAgent(
    store,
    workspace,
    {
      apiKey: 'fixture',
      model: 'custom-model',
      baseUrl: 'https://unused.invalid/v1',
      voiceName: 'marin',
      limits: { ...defaultLimits, agentMaxSteps: 30 },
    },
    dot.id,
  );
  const requests: { messages: { role: string }[]; tools?: unknown[] }[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    const body = JSON.parse(String(init?.body)) as (typeof requests)[0];
    requests.push(body);
    if (!body.tools?.length)
      return completion({ role: 'assistant', content: 'I went in circles.' });
    return completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call-${requests.length}`,
            type: 'function',
            function: { name: 'list_authorized_spaces', arguments: '{}' },
          },
        ],
      },
      'tool_calls',
    );
  });
  const input: RunAgentInput = {
    threadId: 'thread',
    runId: 'run',
    state: {},
    context: [],
    messages: [
      {
        id: 'u',
        role: 'user',
        content: 'Which Spaces are there?',
        metadata: { source: 'task' },
      } as never,
    ],
    tools: [],
    forwardedProps: {},
  };
  const events: BaseEvent[] = await lastValueFrom(
    agent.run(input).pipe(toArray()),
  );
  const system = (index: number) =>
    JSON.stringify(
      requests[index]!.messages.filter((message) => message.role === 'system'),
    );
  // Five calls and the summary.
  expect(requests).toHaveLength(STOP_AT + 1);
  expect(system(TELL_AT - 1)).not.toContain('with the same input');
  expect(system(TELL_AT)).toContain('with the same input');
  expect(system(STOP_AT)).toContain('you were going in circles');
  expect(events.at(-1)?.type).toBe(EventType.RUN_FINISHED);
  expect(JSON.stringify(events)).toContain('I went in circles.');
});
