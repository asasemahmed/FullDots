import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  agent,
  methods,
  PROTOCOL_VERSION,
  type AnyMessage,
  type ContentBlock,
  type StopReason,
} from '@agentclientprotocol/sdk';
import type { RunProgram } from '../../src/server/opencode-program/run.js';

interface Settings {
  model?: string;
  permissions: { action: string; effect: string }[];
  agents: Record<string, { system?: string; disabled?: boolean }>;
  mcp?: {
    servers: Record<string, { url: string; headers: Record<string, string> }>;
  };
}

/** What the model in the program can do with a message. */
export interface Turn {
  prompt: ContentBlock[];
  text: string;
  settings: Settings;
  say: (text: string) => Promise<void>;
  think: (text: string) => Promise<void>;
  /** Calls a tool of the server in the settings, as the program would. */
  call: (name: string, args: object) => Promise<string>;
}

export interface FakeOpencodeOptions {
  version?: string;
  /** The agent it works as, whatever the settings say. */
  mode?: string;
  models?: string[];
  onPrompt?: (turn: Turn) => Promise<StopReason | void> | StopReason | void;
}

/** One request to the tool server, the way MCP over HTTP sends it. */
export async function askToolServer(
  { url, headers }: { url: string; headers: Record<string, string> },
  method: string,
  params: object = {},
) {
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      ...headers,
      'content-type': 'application/json',
      accept: 'application/json, text/event-stream',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const text = await response.text();
  return {
    status: response.status,
    body: (text ? JSON.parse(text) : {}) as {
      result?: { content?: unknown; tools?: unknown };
      error?: unknown;
    },
  };
}

/** Stands in for OpenCode's program, up to the protocol it speaks. */
export function fakeOpencode(options: FakeOpencodeOptions = {}) {
  const starts: {
    file: string;
    cwd: string;
    env: NodeJS.ProcessEnv;
    settings: Settings;
    deleted: boolean;
    closed: boolean;
    /** The program stops, saying this. */
    die: (said: string) => void;
  }[] = [];
  const run: RunProgram = (file, { cwd, env }) => {
    const settings = JSON.parse(
      readFileSync(
        join(env.XDG_CONFIG_HOME!, 'opencode', 'opencode.json'),
        'utf8',
      ),
    ) as Settings;
    const toProgram = new TransformStream<AnyMessage, AnyMessage>();
    const fromProgram = new TransformStream<AnyMessage, AnyMessage>();
    let die!: (said: string) => void;
    const stopped = new Promise<string>((resolve) => {
      die = resolve;
    });
    const start = {
      file,
      cwd,
      env,
      settings,
      deleted: false,
      closed: false,
      die,
    };
    starts.push(start);
    const sessionId = `session-${starts.length}`;
    const models = options.models ?? ['deepseek-v9-free', 'flint-free'];
    const wanted = settings.model?.replace(/^opencode\//, '');
    agent({ name: 'fake-opencode' })
      .onRequest(methods.agent.initialize, () => ({
        protocolVersion: PROTOCOL_VERSION,
        agentCapabilities: {},
        agentInfo: { name: 'OpenCode', version: options.version ?? '2.6.3' },
      }))
      .onRequest(methods.agent.session.new, () => ({
        sessionId,
        configOptions: [
          {
            id: 'model',
            name: 'Model',
            type: 'select' as const,
            currentValue: `opencode/${wanted && models.includes(wanted) ? wanted : models[0]}`,
            options: [
              ...models.map((id) => ({
                value: `opencode/${id}`,
                name: `OpenCode / ${id.toUpperCase()}`,
              })),
              { value: 'other/paid', name: 'Other / Paid' },
            ],
          },
          {
            id: 'mode',
            name: 'Mode',
            type: 'select' as const,
            currentValue: options.mode ?? 'dot',
            options: [{ value: 'dot', name: 'dot' }],
          },
        ],
      }))
      .onRequest(methods.agent.session.delete, () => {
        start.deleted = true;
        return {};
      })
      .onRequest(methods.agent.session.prompt, async ({ params, client }) => {
        const chunk =
          (sessionUpdate: 'agent_message_chunk' | 'agent_thought_chunk') =>
          (text: string) =>
            client.notify(methods.client.session.update, {
              sessionId,
              update: { sessionUpdate, content: { type: 'text', text } },
            });
        const reason = await options.onPrompt?.({
          prompt: params.prompt,
          text: params.prompt
            .map((block) => (block.type === 'text' ? block.text : ''))
            .join(''),
          settings,
          say: chunk('agent_message_chunk'),
          think: chunk('agent_thought_chunk'),
          call: async (name, args) => {
            const { body } = await askToolServer(
              settings.mcp!.servers.dot!,
              'tools/call',
              { name, arguments: args },
            );
            return JSON.stringify(body.result?.content ?? body.error);
          },
        });
        return {
          stopReason: reason ?? 'end_turn',
          usage: { inputTokens: 30, outputTokens: 7, totalTokens: 37 },
        };
      })
      .connect({
        readable: toProgram.readable,
        writable: fromProgram.writable,
      });
    return {
      stream: { readable: fromProgram.readable, writable: toProgram.writable },
      stopped,
      close: () => {
        start.closed = true;
        die('');
      },
    };
  };
  return { run, starts };
}
