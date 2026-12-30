// Checks: scheduled runs that only look, and tell the owner only when there is something.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { approvalGate, gateParse } from '../src/server/approval-gate.js';
import { onlyLooks } from '../src/server/checks/tools.js';
import type { McpToolMeta } from '../src/server/approvals.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { createBackgroundRunner } from '../src/server/task-executor.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { ScheduleEditor } from '../src/client/schedule/ScheduleEditor';
import { taskSchedule } from '../src/client/TaskPresentation';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const reads: McpToolMeta = { readOnly: true, destructive: false };

describe('what a check may use', () => {
  it.each([
    'search_web',
    'read_public_page',
    'read_space_page',
    'read_space_file',
    'ask_space_file',
    'search_past_chats',
    'list_reminders',
    'computer_navigate',
    'computer_read',
    'computer_files_read',
    'composio__GMAIL_FETCH_EMAILS',
  ])('%s', (tool) => expect(onlyLooks(tool)).toBe(true));

  it.each([
    'create_space_page',
    'edit_space_page',
    'save_space_file',
    'update_space_file',
    'copy_computer_file_to_space',
    'computer_exec',
    'computer_click',
    'computer_type',
    'computer_select',
    'computer_key',
    'computer_files_write',
    'desktop_click',
    'desktop_screenshot',
    'delegate_to_dot',
    'message_dot',
    'delegate_to_coding_agent',
    'hand_to_dot',
    'start_team_run',
    'set_reminder',
    'cancel_reminder',
    'remember_preference',
    'request_approval',
    'request_handoff',
    'ask_owner',
    'docker_setup',
    'mark_goal_done',
    'composio__GMAIL_SEND_EMAIL',
    'mcp__crm__list',
    'a_tool_of_next_year',
  ])('not %s', (tool) => expect(onlyLooks(tool)).toBe(false));

  it('takes a connector tool only when it is known to read and the owner has no rule for it', () => {
    expect(onlyLooks('mcp__crm__list', reads)).toBe(true);
    expect(onlyLooks('mcp__crm__list', { ...reads, readOnly: false })).toBe(
      false,
    );
    expect(onlyLooks('mcp__crm__list', { ...reads, destructive: true })).toBe(
      false,
    );
    expect(onlyLooks('mcp__crm__list', { ...reads, override: 'ask' })).toBe(
      false,
    );
  });
});

type Reply = string | [tool: string, args: Record<string, unknown>][];
const LOOK: Reply = [['list_space_pages', {}]];
const NOTHING: Reply = [
  ['nothing_to_tell', { note: 'Nothing new. 3 pages, none changed.' }],
];

interface ModelRequest {
  tools?: { function: { name: string } }[];
  messages: { role: string; content: unknown }[];
}

/** An install with one check, whose model gives the listed answers one after the other. */
async function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const told: { title: string; text: string }[] = [];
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
  const inbox = platform.inbox as unknown as {
    deps: { notify: (event: { title: string; text: string }) => void };
  };
  inbox.deps.notify = (event) => void told.push(event);
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const dot = workspace.dots()[0]!;
  workspace.bindThread('chat', dot.id, 'Watch');

  const answers: Reply[] = [];
  const asked: ModelRequest[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    asked.push(JSON.parse(String(init?.body)) as ModelRequest);
    const answer = answers.shift() ?? 'Done.';
    if (typeof answer === 'string')
      return completion({ role: 'assistant', content: answer });
    return completion(
      {
        role: 'assistant',
        tool_calls: answer.map(([name, args], index) => ({
          index,
          id: `call_${asked.length}_${index}`,
          type: 'function',
          function: { name, arguments: JSON.stringify(args) },
        })),
      },
      'tool_calls',
    );
  });
  const request = async (path: string, body: unknown, method = 'POST') => {
    const response = await app.request(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  const schedule = (kind: string, more: object = {}) =>
    request('/tasks', {
      prompt: 'Look at our pages.',
      threadId: 'chat',
      kind,
      intervalSeconds: 3600,
      ...more,
    });
  const runner = createBackgroundRunner(platform, config);
  /** Runs a task now, with these answers of the model. */
  const run = async (taskId: string, ...replies: Reply[]) => {
    answers.splice(0, answers.length, ...replies);
    asked.length = 0;
    const { runCount, failures } = store.task(taskId)!;
    store.action(taskId, 'run');
    await runner.tick();
    await vi.waitFor(() => {
      const task = store.task(taskId)!;
      expect(task.runCount + task.failures).not.toBe(runCount + failures);
    });
    return store.detail(taskId)!;
  };
  const results = () => workspace.inbox.list('result');
  return {
    store,
    workspace,
    platform,
    dot,
    told,
    asked,
    request,
    schedule,
    run,
    results,
  };
}

describe('a check', () => {
  it('stays quiet when there is nothing to tell, without asking the model once more', async () => {
    const t = await install();
    const { id } = (await t.schedule('check')).body;
    const { task, runs, events } = await t.run(id, LOOK, NOTHING);
    expect(t.asked).toHaveLength(2);
    expect(t.results()).toEqual([]);
    expect(t.told).toEqual([]);
    // The owner can still see that it ran, and what it looked at.
    expect(task).toMatchObject({ kind: 'check', runCount: 1, failures: 0 });
    expect(runs[0]!.result!.text).toBe('Nothing new. 3 pages, none changed.');
    expect(events.map(({ text }) => text)).toContain(
      'Nothing new. 3 pages, none changed.',
    );
    expect(await t.platform.history('chat')).toContain('none changed');
  });

  it('tells the news, in the Inbox and as a notification', async () => {
    const t = await install();
    const { id } = (await t.schedule('check')).body;
    await t.run(id, LOOK, 'The host is down since 09:10.');
    const news = {
      title: 'Dot has something to tell you',
      text: 'The host is down since 09:10.',
    };
    expect(t.results()).toMatchObject([news]);
    expect(t.told).toMatchObject([news]);
    // A plain scheduled task does not notify.
    const other = (await t.schedule('repeat')).body;
    await t.run(other.id, 'Looked.');
    expect(t.results()).toHaveLength(2);
    expect(t.told).toHaveLength(1);
  });

  it('is not quiet when it said so too early', async () => {
    const t = await install();
    const { id } = (await t.schedule('check')).body;
    await t.run(id, [...LOOK, ...NOTHING], 'A page is gone.');
    expect(t.results()).toMatchObject([{ text: 'A page is gone.' }]);
    await t.run(id, NOTHING);
    expect(t.results()).toHaveLength(1);
  });

  it('cannot run a tool that changes something', async () => {
    const t = await install();
    t.workspace.updateDot(t.dot.id, { ...t.dot, approvalMode: 'off' });
    const { id } = (await t.schedule('check')).body;
    const before = t.workspace.pages.list(t.dot.spaceId).length;
    await t.run(
      id,
      [
        ['create_space_page', { title: 'Mine', content: 'x' }],
        ['set_reminder', { text: 'x', in_minutes: 5 }],
        ['ask_owner', { question: 'May I?' }],
      ],
      'I could not write a page.',
    );
    expect(t.workspace.pages.list(t.dot.spaceId)).toHaveLength(before);
    expect(t.workspace.inbox.list('question')).toEqual([]);
    const offered = t.asked[0]!.tools!.map((tool) => tool.function.name);
    expect(offered).toContain('nothing_to_tell');
    expect(offered).toContain('read_space_page');
    expect(
      offered.filter((name) => name !== 'nothing_to_tell' && !onlyLooks(name)),
    ).toEqual([]);
    // The same Dot has all its tools in a chat, and no way to end one quietly.
    t.asked.length = 0;
    await t.platform.turn('chat', 'Hello', new AbortController().signal);
    const inChat = t.asked[0]!.tools!.map((tool) => tool.function.name);
    expect(inChat).toContain('create_space_page');
    expect(inChat).not.toContain('nothing_to_tell');
  });

  it('reports a run that failed', async () => {
    const t = await install();
    const { id } = (await t.schedule('check')).body;
    vi.mocked(globalThis.fetch).mockImplementation(
      async () => new Response('{"error":{"message":"no"}}', { status: 400 }),
    );
    await t.run(id);
    expect(t.results()).toMatchObject([{ title: 'Dot could not run a check' }]);
    expect(t.told).toHaveLength(1);
  });

  it('needs a schedule, and a Dot that works in FullDots', async () => {
    const t = await install();
    expect(
      await t.schedule('check', { intervalSeconds: undefined }),
    ).toMatchObject({
      status: 400,
      body: { error: 'Choose how often the Dot looks.' },
    });
    expect(() => t.store.createTask('Look', { kind: 'check' })).toThrow(
      'A check needs an interval',
    );
    const { id } = (await t.schedule('check')).body;
    t.workspace.setAgentEndpoint(
      t.dot.id,
      'https://agent.example.test/agui',
      null,
    );
    expect((await t.schedule('check')).body.error).toContain(
      'Choose another Dot',
    );
    await t.run(id);
    expect(t.asked).toEqual([]);
    expect(t.results()[0]!.text).toContain('Choose another Dot');
  });
});

describe('the gate of a check', () => {
  /** What the gate says to a call, and whether anybody was asked to take over. */
  async function gateSays(looksOnly: boolean, override?: 'ask') {
    const start = vi.fn(async () => ({ id: 'h1' }));
    const request = vi.fn(() => ({ id: 'a1', summary: '', argsRedacted: '' }));
    const { middleware } = approvalGate({
      dotId: 'dot',
      dotName: 'Scout',
      threadId: 'chat',
      source: 'task',
      mode: 'off',
      budget: {},
      approvals: { request, consume: () => false } as never,
      handoffs: { start } as never,
      mcpInfo: () => ({ ...reads, ...(override ? { override } : {}) }),
      parse: gateParse,
      looksOnly,
    });
    const call = {
      toolName: override ? 'mcp__crm__list' : 'computer_navigate',
      toolCallId: 'c1',
      args: override ? {} : { url: 'https://a.example' },
    };
    const answer = await middleware.onBeforeToolCall!(
      {} as never,
      call as never,
    );
    if (!answer)
      await middleware.onAfterToolCall!(
        {} as never,
        {
          ...call,
          toolCall: { function: { arguments: '{}' } },
          ok: true,
          result: { challenge: { kind: 'captcha', reason: 'A human check' } },
        } as never,
      );
    return {
      answer,
      started: start.mock.calls.length,
      asked: request.mock.calls.length,
    };
  }

  it('neither asks for approval nor for a takeover', async () => {
    expect(await gateSays(true, 'ask')).toMatchObject({
      answer: {
        type: 'skip',
        result: { error: expect.stringContaining('does not wait') },
      },
      asked: 0,
    });
    expect((await gateSays(false, 'ask')).asked).toBe(1);
    expect((await gateSays(true)).started).toBe(0);
    expect((await gateSays(false)).started).toBe(1);
  });
});

describe('in the task list', () => {
  it('says that it looks, and always keeps a schedule', async () => {
    const t = await install();
    const { body: task } = await t.schedule('check');
    expect(taskSchedule(task)).toBe('Check · looks every 1 hr');
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(
        <ScheduleEditor
          task={task}
          onSave={async () => true}
          onClose={() => {}}
        />,
      );
    });
    cleanups.push(() => {
      act(() => view.unmount());
    });
    const text = JSON.stringify(view.toJSON());
    expect(text).toContain('Look again after each run');
    expect(text).not.toContain('Does not repeat');
  });
});
