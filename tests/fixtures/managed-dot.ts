// A Dot that asks to change something in FullDots, with a model that is told what to say.
import { afterEach, vi } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { Platform } from '../../src/server/platform.js';
import { Runner } from '../../src/server/runner.js';
import { Store } from '../../src/server/store.js';
import { WorkspaceStore } from '../../src/server/workspace.js';
import type { ManageArea } from '../../src/shared/managing.js';
import type { Approval, ApprovalMode } from '../../src/shared/types.js';
import { fakeTransport, type FakeComputer } from './fake-computer.js';
import { completion } from './model-stream.js';

/** Run after each test, the last one first. */
export const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

export type Args = Record<string, unknown>;
export type Reply = string | [tool: string, args: Args];
export const ROUTINE_TEXT = 'Look at the status page. Tell me about outages.';

/** A Dot that may change parts of FullDots, whose model gives the listed answers one after the other. */
export function managedDot({
  areas,
  mode = 'sensitive',
  file = ':memory:',
  computer,
}: {
  areas: ManageArea[];
  mode?: ApprovalMode;
  file?: string;
  /** Sets up computers on this install; the Dot gets this one. */
  computer?: FakeComputer;
}) {
  const store = new Store(file);
  const workspace = new WorkspaceStore(file, 'owner');
  const platform = new Platform(
    store,
    workspace,
    {
      apiKey: 'fixture',
      model: 'custom-model',
      baseUrl: 'https://unused.invalid/v1',
      voiceName: 'marin',
      ...(computer
        ? {
            computerSupervisorUrl: 'http://127.0.0.1:4312',
            computerSupervisorToken: 'supervisor-secret',
            computerToken: 'master-secret',
          }
        : {}),
    },
    file,
  );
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
  const requests: {
    tools: string[];
    /** How long the definition of each tool is, as the model gets it. */
    sizes: Record<string, number>;
    system: string;
    last: string;
  }[] = [];
  /** A function runs when the model is asked, in the middle of the turn. */
  const replies: (Reply | (() => Reply | Promise<Reply>))[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (computer && !String(url).startsWith('https://unused.invalid'))
      return fakeTransport(computer, workspace.dots()[0]!.id)(url, init);
    const { tools = [], messages } = JSON.parse(String(init?.body)) as {
      tools?: { function: { name: string } }[];
      messages: { role: string; content: unknown }[];
    };
    requests.push({
      tools: tools.map((tool) => tool.function.name),
      sizes: Object.fromEntries(
        tools.map((tool) => [tool.function.name, JSON.stringify(tool).length]),
      ),
      system: String(messages[0]!.content),
      last: `${messages.at(-1)!.role}: ${JSON.stringify(messages.at(-1)!.content)}`,
    });
    const next = replies.shift() ?? 'Done.';
    const reply = typeof next === 'function' ? await next() : next;
    if (typeof reply === 'string')
      return completion({ role: 'assistant', content: reply });
    return completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call_${requests.length}`,
            type: 'function',
            function: { name: reply[0], arguments: JSON.stringify(reply[1]) },
          },
        ],
      },
      'tool_calls',
    );
  });
  const dot = workspace.dots()[0]!;
  workspace.setManages(dot.id, areas);
  workspace.updateDot(dot.id, { ...dot, approvalMode: mode });
  // With a file, this can be the second start on the same data.
  if (!workspace.conversations().some(({ id }) => id === 'chat'))
    workspace.bindThread('chat', dot.id, 'Our host');
  const say = (metadata: Args = {}, text = 'Watch our host') =>
    platform.turn('chat', text, new AbortController().signal, metadata);
  const waiting = () => workspace.approvals.list({ status: 'pending' });
  /** The owner answers, and the Dot goes on in the same chat. */
  const answer = async (decision: 'approve' | 'deny' = 'approve') => {
    const [approval] = waiting();
    workspace.approvals.decide(approval!.id, decision);
    await say({ source: 'approval', ref: approval!.id }, 'Decided.');
    return workspace.approvals.get(approval!.id)!;
  };
  const request = async (path: string, method = 'GET', body?: unknown) => {
    const response = await app.request(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: (await response.json()) as never };
  };
  const routine = (
    input: Partial<Parameters<Store['createTask']>[1] & object> = {},
  ) => {
    const task = store.createTask(ROUTINE_TEXT, {
      intervalSeconds: 3600,
      ...input,
    });
    workspace.bindTask(task.id, 'chat');
    return task;
  };
  const changes = () => platform.managing.list();
  return {
    store,
    workspace,
    platform,
    app,
    dot,
    requests,
    replies,
    say,
    waiting,
    answer,
    request,
    routine,
    changes,
  };
}
/** One line of what an approval would change. */
export const changeRow = (approval: Approval, label: string) =>
  approval.change!.rows.find((item) => item.label === label);
