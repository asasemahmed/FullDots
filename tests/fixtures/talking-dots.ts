// Dots that write to each other, each with a model that is told what to say. The background work and the
// answers run as they do in the server.
import { afterEach, expect, vi } from 'vitest';
import { createApp } from '../../src/server/app.js';
import { wakeOnWork } from '../../src/server/live-wiring.js';
import { Platform } from '../../src/server/platform.js';
import type { PlatformConfig } from '../../src/server/platform-config.js';
import { Store } from '../../src/server/store.js';
import { createBackgroundRunner } from '../../src/server/task-executor.js';
import { WorkspaceStore } from '../../src/server/workspace.js';
import type { ManageArea } from '../../src/shared/managing.js';
import { fakeTransport, type FakeComputer } from './fake-computer.js';
import { completion } from './model-stream.js';

/** Run after each test, the last one first. */
export const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
});

export type Args = Record<string, unknown>;
type Call = [tool: string, args: Args];
/** What a model answers: a text, one call, several calls, a text with calls, or what a function makes of the request. */
export type Reply =
  | string
  | Call
  | Call[]
  | { text: string; calls: Call[] }
  | ((request: ModelRequest) => Reply | Promise<Reply>);
export interface ModelRequest {
  /** The Dot whose model is asked. */
  dot: string;
  system: string;
  tools: string[];
  /** What it reads, without the system prompt. */
  messages: { role: string; content: string }[];
}

const isCall = (reply: Call | Call[]): reply is Call =>
  typeof reply[0] === 'string';

export function talkingDots({
  others = ['Writer'],
  manages,
  file = ':memory:',
  config = {},
  computer,
  work = true,
}: {
  others?: string[];
  manages?: ManageArea[];
  file?: string;
  config?: Partial<PlatformConfig>;
  /** Sets up computers on this install; all Dots share this one. */
  computer?: FakeComputer;
  /** False leaves the background work and the answers lying. */
  work?: boolean;
} = {}) {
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
      teamResultBatchMs: 0,
      ...(computer
        ? {
            computerSupervisorUrl: 'http://127.0.0.1:4312',
            computerSupervisorToken: 'supervisor-secret',
            computerToken: 'master-secret',
          }
        : {}),
      ...config,
    },
    file,
  );
  const mode = { mode: 'live' as const, baseUrl: 'https://unused.invalid' };
  const runner = createBackgroundRunner(platform, mode);
  const app = createApp({ store, runner, config: mode, platform });
  cleanups.push(async () => {
    runner.stop();
    platform.resumes.stop();
    for (const { dotId } of platform.turns.running())
      platform.turns.stop(dotId);
    // A turn that is still ending reads the database.
    await vi.waitFor(() => expect(platform.turns.running()).toEqual([]));
    await new Promise((resolve) => setTimeout(resolve, 20));
    await platform.stop();
    store.close();
    workspace.close();
  });
  const space = workspace.spaces()[0]!.id;
  const [first] = workspace.dots();
  const lead = workspace.updateDot(first!.id, { ...first!, name: 'Lead' })!;
  if (manages) workspace.setManages(lead.id, manages);
  for (const name of others)
    if (!workspace.dots().some((dot) => dot.name === name))
      workspace.createDot(space, name, `You are the ${name}.`, true, true);
  if (!workspace.conversations().some(({ id }) => id === 'chat'))
    workspace.bindThread('chat', lead.id, 'Launch');

  const scripts = new Map<string, Reply[]>();
  const requests: ModelRequest[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    if (computer && !String(url).startsWith('https://unused.invalid'))
      return fakeTransport(computer, ...workspace.dots().map(({ id }) => id))(
        url,
        init,
      );
    const { tools = [], messages } = JSON.parse(String(init?.body)) as {
      tools?: { function: { name: string } }[];
      messages: { role: string; content: unknown }[];
    };
    const system = String(messages[0]!.content);
    const request: ModelRequest = {
      dot: /^You are (.+?), a specialist Dot/.exec(system)?.[1] ?? '',
      system,
      tools: tools.map((tool) => tool.function.name),
      messages: messages.slice(1).map(({ role, content }) => ({
        role,
        content:
          typeof content === 'string' ? content : JSON.stringify(content),
      })),
    };
    requests.push(request);
    let reply: Reply = scripts.get(request.dot)?.shift() ?? 'Done.';
    while (typeof reply === 'function') reply = await reply(request);
    if (typeof reply === 'string')
      return completion({ role: 'assistant', content: reply });
    const { text, calls } = Array.isArray(reply)
      ? { text: undefined, calls: isCall(reply) ? [reply] : (reply as Call[]) }
      : reply;
    return completion(
      {
        role: 'assistant',
        ...(text ? { content: text } : {}),
        tool_calls: calls.map(([name, args], index) => ({
          index,
          id: `call_${requests.length}_${index}`,
          type: 'function',
          function: { name, arguments: JSON.stringify(args) },
        })),
      },
      'tool_calls',
    );
  });
  const start = () => {
    cleanups.push(wakeOnWork(platform.events, platform.turns, runner));
    runner.start();
    platform.resumes.start();
  };
  if (work) start();

  const dot = (name: string) =>
    workspace.dots().find((item) => item.name === name)!;
  const rows = (threadId = 'chat') => workspace.team.forParent(threadId);
  return {
    store,
    workspace,
    platform,
    runner,
    app,
    requests,
    start,
    dot,
    rows,
    /** The next answers of the model of a Dot. */
    says: (name: string, ...replies: Reply[]) => {
      scripts.set(name, [...(scripts.get(name) ?? []), ...replies]);
    },
    /** What the model of a Dot was asked, the oldest first. */
    asked: (name: string) => requests.filter((item) => item.dot === name),
    /** The owner writes to Lead, or something else starts a turn. */
    say: (text: string, metadata: Args = {}, threadId = 'chat') =>
      platform.turn(
        threadId,
        text,
        new AbortController().signal,
        metadata as never,
      ),
    waiting: () => workspace.approvals.list({ status: 'pending' }),
    /** The results of a tool in a chat, the oldest first. */
    results: (tool: string, threadId = 'chat'): Args[] => {
      const messages = platform.runner.getThreadMessages(threadId);
      const calls = messages.flatMap((message) =>
        message.role === 'assistant' ? (message.toolCalls ?? []) : [],
      );
      return messages.flatMap((message) =>
        message.role === 'tool' &&
        calls.some(
          ({ id, function: { name } }) =>
            id === message.toolCallId && name === tool,
        )
          ? [JSON.parse(String(message.content)) as Args]
          : [],
      );
    },
    /** The texts of a chat, as "role: text". */
    texts: (threadId = 'chat') =>
      platform.runner
        .getThreadMessages(threadId)
        .flatMap(({ role, content }) =>
          typeof content === 'string' && content && role !== 'tool'
            ? [`${role}: ${content}`]
            : [],
        ),
    /** Waits until nothing runs and nothing is about to. */
    quiet: () =>
      vi.waitFor(
        () => {
          expect(platform.turns.running()).toEqual([]);
          expect(workspace.resumes.all()).toEqual([]);
          expect(
            store
              .tasks()
              .filter(
                ({ status }) => status === 'queued' || status === 'running',
              ),
          ).toEqual([]);
        },
        { timeout: 8000, interval: 10 },
      ),
    request: async (path: string, method = 'GET', body?: unknown) => {
      const response = await app.request(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      });
      return {
        status: response.status,
        body: (await response.json()) as never,
      };
    },
  };
}
