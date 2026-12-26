// One conversation with OpenCode's program, from its start to its end: one turn of a Dot. When the model calls
// a tool, the call is held here until FullDots has carried it out.
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  client,
  methods,
  PROTOCOL_VERSION,
  type ContentBlock,
  type SessionNotification,
  type StopReason,
} from '@agentclientprotocol/sdk';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { TOOL_SERVER, type ProgramTool } from './prompt.js';
import { programEnv, type RunningProgram, type RunProgram } from './run.js';
import { startToolServer, type ToolServer } from './tool-server.js';

/** Its first start on a computer takes the longest. */
export const START_MS = 60_000;
/** Calls that the model made together arrive together. */
const TOGETHER_MS = 100;
/** How long a program that stopped has to say why. */
const REASON_MS = 500;
/** How long it may take to clean up after itself. */
const GOODBYE_MS = 2000;
/** The settings below are those of version 2. An older one would ignore them, and keep its own tools. */
const OLDEST_VERSION = 2;
const AGENT = 'dot';

/** The tokens of a whole session. The protocol's library does not know them yet. */
export interface ProgramUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedReadTokens?: number | null;
  thoughtTokens?: number | null;
}
export interface ProgramCall {
  id: string;
  name: string;
  args: unknown;
}
export type ReplyEvent =
  | { type: 'text' | 'thought'; text: string }
  /** The reply ends here. The session goes on with `giveResults`. */
  | { type: 'calls'; calls: ProgramCall[] }
  | { type: 'end'; reason: StopReason; usage?: ProgramUsage };

/** What went wrong, for the owner to read. */
export class ProgramError extends Error {
  constructor(
    message: string,
    readonly status = 502,
  ) {
    super(message);
    this.name = 'ProgramError';
  }
}

export interface SessionOptions {
  file: string;
  /** The folder that stays between sessions. */
  profile: string;
  env: NodeJS.ProcessEnv;
  run: RunProgram;
  model?: string;
  system?: string;
  tools?: ProgramTool[];
}

const wait = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms).unref());

/** The program's settings: only the Dot's own tools, and nothing that asks a model on the side. */
const settings = ({ model, system }: SessionOptions, server?: ToolServer) => {
  const permissions = [
    { action: '*', resource: '*', effect: 'deny' },
    { action: `${TOOL_SERVER}_*`, resource: '*', effect: 'allow' },
  ];
  const off = { disabled: true };
  return {
    ...(model ? { model } : {}),
    default_agent: AGENT,
    update: 'disable',
    share: 'disabled',
    snapshots: false,
    compaction: { auto: false },
    // FullDots has already shortened what is too long.
    tool_output: { max_lines: 1_000_000, max_bytes: 10_000_000 },
    permissions,
    agents: {
      [AGENT]: {
        description: 'A Dot',
        mode: 'primary',
        // Without one, OpenCode takes its own: those of a coding agent.
        system: system || 'You are a helpful assistant.',
        permissions,
      },
      build: off,
      plan: off,
      title: off,
      summary: off,
      compaction: off,
    },
    ...(server
      ? {
          mcp: {
            servers: {
              [TOOL_SERVER]: {
                type: 'remote',
                url: server.url,
                headers: server.headers,
                oauth: false,
                codemode: false,
                protocol: 'legacy',
              },
            },
          },
        }
      : {}),
  };
};

/** "1 h 13 min", for a wait. */
const duration = (ms: number) => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  const hours = Math.floor(minutes / 60);
  return [hours && `${hours} h`, minutes % 60 && `${minutes % 60} min`]
    .filter(Boolean)
    .join(' ');
};

/** What the program answered instead of a reply. */
function errorFrom(error: unknown): ProgramError {
  if (error instanceof ProgramError) return error;
  const { message, data } = (error ?? {}) as {
    message?: unknown;
    data?: { errorName?: unknown; status?: unknown; retryAfterMs?: unknown };
  };
  if (data?.errorName === 'provider.free-limit') {
    const { retryAfterMs } = data;
    const back =
      typeof retryAfterMs === 'number'
        ? ` OpenCode says to try again in about ${duration(retryAfterMs)}.`
        : '';
    return new ProgramError(
      `The free limit of OpenCode is reached.${back} Until then, choose a model of another provider. OpenCode Go has higher limits.`,
      429,
    );
  }
  const said =
    typeof message === 'string'
      ? message.replace(/^Internal error:?\s*/i, '')
      : '';
  return new ProgramError(
    `OpenCode did not answer: ${said || 'it gave no reason.'}`,
    typeof data?.status === 'number' && data.status >= 400
      ? data.status
      : undefined,
  );
}

export class ProgramSession {
  private readonly events: (ReplyEvent | ProgramError)[] = [];
  private wake: (() => void) | undefined;
  /** Calls without a result, by their id. */
  private readonly open = new Map<string, (result: CallToolResult) => void>();
  /** The calls that FullDots has been told of. */
  private readonly told = new Set<string>();
  private together: ProgramCall[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private closing: Promise<void> | undefined;
  private begun: Promise<void> | undefined;
  private folder = '';
  private server: ToolServer | undefined;
  private program: RunningProgram | undefined;
  /** Rejects with the reason once the program has stopped. */
  private died: Promise<never> | undefined;
  private id = '';
  /** The free models the program offers: their ids and names. */
  models: { id: string; name: string }[] = [];

  private readonly connection = client({ name: 'fulldots' })
    // It may use nothing that has to be asked for. Its tools ask the owner in FullDots.
    .onRequest(methods.client.session.requestPermission, async () => ({
      outcome: { outcome: 'cancelled' as const },
    }))
    .onNotification(methods.client.session.update, ({ params }) =>
      this.hear(params),
    );
  private agent: ReturnType<typeof this.connection.connect> | undefined;

  private constructor(private readonly options: SessionOptions) {}

  static async start(
    options: SessionOptions,
    signal?: AbortSignal,
  ): Promise<ProgramSession> {
    const session = new ProgramSession(options);
    const stopped = new Promise<never>((_resolve, reject) => {
      const stop = () => reject(signal?.reason);
      if (signal?.aborted) stop();
      signal?.addEventListener('abort', stop, { once: true });
    });
    const late = wait(START_MS).then(() => {
      throw new ProgramError('OpenCode took too long to start. Try again.');
    });
    try {
      session.begun = session.begin();
      await Promise.race([session.begun, stopped, late]);
      return session;
    } catch (error) {
      void session.close();
      throw signal?.aborted ? signal.reason : errorFrom(error);
    }
  }

  private async begin() {
    const { file, profile, env, run, model, tools = [] } = this.options;
    this.folder = await mkdtemp(join(tmpdir(), 'fulldots-'));
    if (tools.length)
      this.server = await startToolServer(tools, ({ name }, args) =>
        this.hold(name, args),
      );
    const config = join(this.folder, 'config');
    const cwd = join(this.folder, 'work');
    await mkdir(join(config, 'opencode'), { recursive: true });
    await mkdir(cwd);
    await mkdir(profile, { recursive: true, mode: 0o700 });
    // It holds what the Dot was told and the way to its tools: only for this user.
    await writeFile(
      join(config, 'opencode', 'opencode.json'),
      JSON.stringify(settings(this.options, this.server)),
      { mode: 0o600 },
    );
    if (this.closing) return;
    this.program = run(file, { cwd, env: programEnv(env, profile, config) });
    this.died = this.program.stopped.then((said) => {
      throw new ProgramError(
        `OpenCode's program stopped${said ? `: ${said.slice(-300)}` : ' without saying why.'}`,
      );
    });
    this.died.catch((error: ProgramError) => this.push(error));
    this.agent = this.connection.connect(this.program.stream);
    const { agent } = this.agent;
    const hello = await this.answer(
      agent.request(methods.agent.initialize, {
        protocolVersion: PROTOCOL_VERSION,
        clientCapabilities: {
          fs: { readTextFile: false, writeTextFile: false },
          terminal: false,
        },
        clientInfo: { name: 'FullDots', version: '2.0.0' },
      }),
    );
    const version = hello.agentInfo?.version ?? '';
    if (!(parseInt(version, 10) >= OLDEST_VERSION))
      throw new ProgramError(
        `OpenCode ${version || 'on this computer'} is too old for FullDots. Run “opencode upgrade”, then try again.`,
      );
    const session = await this.answer(
      agent.request(methods.agent.session.new, { cwd, mcpServers: [] }),
    );
    this.id = session.sessionId;
    const option = (id: string) => {
      const found = session.configOptions?.find((item) => item.id === id);
      return found?.type === 'select' ? found : undefined;
    };
    if (option('mode')?.currentValue !== AGENT)
      throw new ProgramError(
        'OpenCode did not take the settings of FullDots, so it was stopped. A setting for this whole computer may forbid them.',
      );
    const offered = option('model');
    this.models = (offered?.options ?? []).flatMap((item) =>
      'value' in item && item.value.startsWith('opencode/')
        ? [
            {
              id: item.value.slice('opencode/'.length),
              name: item.name.replace(/^OpenCode \/ /, ''),
            },
          ]
        : [],
    );
    if (model && offered?.currentValue !== model)
      throw new ProgramError(
        `OpenCode does not offer “${model.replace(/^opencode\//, '')}” for free any more. Choose another model.`,
        404,
      );
  }

  /** The answer to a request. A program that stops closes its connection, and then says why. */
  private async answer<T>(request: Promise<T>): Promise<T> {
    try {
      return await Promise.race([request, this.died!]);
    } catch (error) {
      const refused = typeof (error as { code?: unknown }).code === 'number';
      if (!refused) await Promise.race([this.died, wait(REASON_MS)]);
      throw error;
    }
  }

  private push(event: ReplyEvent | ProgramError) {
    this.events.push(event);
    this.wake?.();
  }

  private hear({ update }: SessionNotification) {
    if (
      update.sessionUpdate !== 'agent_message_chunk' &&
      update.sessionUpdate !== 'agent_thought_chunk'
    )
      return;
    if (update.content.type !== 'text' || !update.content.text) return;
    this.push({
      type: update.sessionUpdate === 'agent_message_chunk' ? 'text' : 'thought',
      text: update.content.text,
    });
  }

  /** A tool the model called. What this resolves with is what the model reads. */
  private hold(name: string, args: unknown): Promise<CallToolResult> {
    const id = `call_${randomUUID().replaceAll('-', '').slice(0, 24)}`;
    this.together.push({ id, name, args });
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const calls = this.together;
      this.together = [];
      this.push({ type: 'calls', calls });
    }, TOGETHER_MS);
    return new Promise((resolve) => this.open.set(id, resolve));
  }

  ask(prompt: ContentBlock[]) {
    const asked = this.agent!.agent.request(methods.agent.session.prompt, {
      sessionId: this.id,
      prompt,
    });
    this.answer(asked).then(
      (response) => {
        const { usage } = response as { usage?: ProgramUsage };
        this.push({ type: 'end', reason: response.stopReason, usage });
      },
      (error: unknown) => this.push(errorFrom(error)),
    );
  }

  /** The model's reply, until it calls tools or is done. */
  async *reply(): AsyncGenerator<ReplyEvent, void> {
    for (;;) {
      const event = this.events.shift();
      if (event instanceof ProgramError) throw event;
      if (event) {
        if (event.type === 'calls')
          for (const { id } of event.calls) this.told.add(id);
        yield event;
        if (event.type === 'calls' || event.type === 'end') return;
      } else
        await new Promise<void>((resolve) => {
          this.wake = resolve;
        });
    }
  }

  /** Whether these are the results that the last reply waits for. */
  waitsFor = (results: Map<string, unknown>) =>
    this.told.size > 0 && [...this.told].every((id) => results.has(id));

  giveResults(results: Map<string, CallToolResult>) {
    for (const id of this.told) {
      this.open.get(id)?.(results.get(id)!);
      this.open.delete(id);
    }
    this.told.clear();
  }

  /** Ends it, also in the middle of a reply, and leaves nothing of it behind. */
  close(): Promise<void> {
    this.closing ??= this.leave();
    return this.closing;
  }

  private async leave() {
    clearTimeout(this.timer);
    this.push(new ProgramError('The conversation with OpenCode was stopped.'));
    const { id: sessionId, agent } = this;
    if (agent && sessionId)
      await Promise.race([
        agent.agent
          .request(methods.agent.session.delete, { sessionId })
          .catch(() => undefined),
        this.program?.stopped,
        wait(GOODBYE_MS),
      ]);
    agent?.close();
    this.program?.close();
    this.server?.close();
    // It ends too, now that its program is closed.
    await this.begun?.catch(() => undefined);
    await this.program?.stopped;
    this.server?.close();
    if (this.folder)
      await rm(this.folder, { recursive: true, force: true }).catch(
        () => undefined,
      );
  }
}
