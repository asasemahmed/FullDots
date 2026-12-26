// OpenCode's free models. OpenCode answers them only inside its own program, so FullDots runs that program,
// the one the owner has installed, and speaks to it as an editor would (the Agent Client Protocol). Here it
// looks like any other provider: Chat Completions go in and come out. The tools, the approvals and the limits
// of a Dot stay with FullDots. https://opencode.ai/docs/cli/acp/ and /docs/zen/ (read on 2026-12-26)
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { modelPreset } from '../../shared/model-presets.js';
import type { ChatRequest } from '../responses-api/request.js';
import { findOpencode } from './find.js';
import { promptOf, resultsOf, systemOf, toolsOf } from './prompt.js';
import { toChunks, toCompletion } from './reply.js';
import { runProgram, type RunProgram } from './run.js';
import { ProgramError, ProgramSession, type ReplyEvent } from './session.js';

type Fetch = typeof fetch;

/**
 * How long a session waits for the results of its tools. After that the program is closed, and the next
 * request begins a new session with the whole conversation: slower, and nothing is lost.
 */
export const HOLD_MS = 4 * 60_000;
const DETAILS_TIMEOUT_MS = 5000;

interface Held {
  session: ProgramSession;
  /** The model, instructions and tools it was started with. */
  setup: string;
  timer: ReturnType<typeof setTimeout>;
}

export interface OpencodeProgramOptions {
  /** Where the program keeps its own files. Without one, in a temporary folder. */
  folder?: string;
  env?: NodeJS.ProcessEnv;
  fetch?: Fetch;
  find?: () => string | undefined;
  run?: RunProgram;
  holdMs?: number;
}

export class OpencodeProgram {
  private readonly sessions = new Set<ProgramSession>();
  /** Sessions that wait for results, by the id of each call. */
  private readonly held = new Map<string, Held>();
  private readonly secret = randomBytes(16).toString('hex');
  private profile: Promise<string> | undefined;
  private stopped = false;

  constructor(private readonly options: OpencodeProgramOptions) {}

  private readonly find = () =>
    this.options.find
      ? this.options.find()
      : findOpencode(this.options.env ?? process.env);

  installed = () => this.find() !== undefined;

  /** The fetch behind the provider. `conversation` is the chat a request belongs to. */
  fetchFor(conversation: string = randomUUID()): Fetch {
    // Not a secret of the model, but of everybody who could write into what it reads.
    const mark = createHash('sha256')
      .update(`${this.secret} ${conversation}`)
      .digest('hex')
      .slice(0, 8);
    return async (input, init) => {
      const signal = init?.signal ?? undefined;
      try {
        return new URL(String(input)).pathname.endsWith('/models')
          ? Response.json({ data: await this.list(signal) })
          : await this.chat(
              JSON.parse(String(init?.body)) as ChatRequest,
              mark,
              signal,
            );
      } catch (error) {
        if (signal?.aborted || !(error instanceof ProgramError)) throw error;
        return Response.json(
          { error: { type: 'opencode_program', message: error.message } },
          // The program has already tried again where that helps.
          { status: error.status, headers: { 'x-should-retry': 'false' } },
        );
      }
    };
  }

  private async start(
    setup: Pick<
      Parameters<typeof ProgramSession.start>[0],
      'model' | 'system' | 'tools'
    >,
    signal?: AbortSignal,
  ) {
    const file = this.find();
    if (!file)
      throw new ProgramError(
        `OpenCode is not installed on the computer that FullDots runs on. Get it at ${modelPreset('opencode-free')!.program!.installUrl}, then try again.`,
        503,
      );
    const { env = process.env, run = runProgram } = this.options;
    this.profile ??= this.prepare();
    const session = await ProgramSession.start(
      { ...setup, file, profile: await this.profile, env, run },
      signal,
    );
    this.sessions.add(session);
    if (this.stopped) {
      await this.end(session);
      throw new ProgramError('FullDots is stopping.', 503);
    }
    return session;
  }

  /** The program's own folder, without what a crash has left of earlier conversations. */
  private async prepare(): Promise<string> {
    const { folder } = this.options;
    if (!folder) return mkdtemp(join(tmpdir(), 'fulldots-opencode-'));
    // The program runs in another folder: a relative path would lead elsewhere.
    const profile = resolve(folder);
    await rm(join(profile, 'data'), { recursive: true, force: true }).catch(
      () => undefined,
    );
    return profile;
  }

  private end(session: ProgramSession) {
    this.sessions.delete(session);
    for (const [id, held] of this.held)
      if (held.session === session) {
        clearTimeout(held.timer);
        this.held.delete(id);
      }
    return session.close();
  }

  /** What the program offers, with what OpenCode's public list knows about it. */
  private async list(signal?: AbortSignal) {
    const session = await this.start({}, signal);
    void this.end(session);
    const known = await this.details();
    return (
      session.models
        // Until its first start is over, the program lists what it was built with.
        .filter(({ id }) => !known.size || known.has(id))
        .map((model) => ({ ...known.get(model.id), ...model }))
    );
  }

  private async details(): Promise<Map<string, object>> {
    try {
      const { baseUrl } = modelPreset('opencode-free')!;
      const response = await (this.options.fetch ?? fetch)(
        `${baseUrl}/models`,
        {
          signal: AbortSignal.timeout(DETAILS_TIMEOUT_MS),
        },
      );
      const { data } = (await response.json()) as { data: { id: string }[] };
      return new Map(data.map((item) => [item.id, item]));
    } catch {
      // Then the list has names only.
      return new Map();
    }
  }

  private async chat(
    chat: ChatRequest,
    mark: string,
    signal?: AbortSignal,
  ): Promise<Response> {
    const model = `opencode/${chat.model}`;
    const system = systemOf(chat);
    const tools = toolsOf(chat);
    const setup = JSON.stringify([model, system, tools]);
    let session = this.goOn(chat, setup);
    if (!session) {
      session = await this.start({ model, system, tools }, signal);
      session.ask(promptOf(chat, mark));
    }
    const current = session;
    // Also between two requests: a turn that was stopped does not come back.
    signal?.addEventListener('abort', () => void this.end(current), {
      once: true,
    });
    const reply = this.follow(current, setup);
    // Until the model has begun, a problem is an answer with a status, and another model can take over.
    const first = await reply.next();
    const events = (async function* () {
      if (!first.done) yield first.value;
      yield* reply;
    })();
    if (!chat.stream)
      return Response.json(await toCompletion(events, chat.model));
    const chunks = toChunks(events, chat.model);
    const encoder = new TextEncoder();
    return new Response(
      new ReadableStream<Uint8Array>({
        pull: async (out) => {
          const { value, done } = await chunks.next();
          out.enqueue(
            encoder.encode(
              done ? 'data: [DONE]\n\n' : `data: ${JSON.stringify(value)}\n\n`,
            ),
          );
          if (done) out.close();
        },
        cancel: () => void this.end(current),
      }),
      { headers: { 'content-type': 'text/event-stream' } },
    );
  }

  /** The session that waits for the results in this request. */
  private goOn(chat: ChatRequest, setup: string): ProgramSession | undefined {
    const results = resultsOf(chat.messages);
    const held = [...(results?.keys() ?? [])]
      .map((id) => this.held.get(id))
      .find(Boolean);
    if (!results || !held) return undefined;
    const { session } = held;
    // Other tools or instructions, as at the end of a turn's budget, need a new one.
    if (held.setup !== setup || !session.waitsFor(results)) {
      void this.end(session);
      return undefined;
    }
    clearTimeout(held.timer);
    for (const [id, { session: other }] of this.held)
      if (other === session) this.held.delete(id);
    session.giveResults(results);
    return session;
  }

  /** One reply. After it, the session waits for results or is over. */
  private async *follow(
    session: ProgramSession,
    setup: string,
  ): AsyncGenerator<ReplyEvent, void> {
    let waits = false;
    try {
      for await (const event of session.reply()) {
        if (event.type === 'calls') {
          waits = true;
          const timer = setTimeout(
            () => void this.end(session),
            this.options.holdMs ?? HOLD_MS,
          );
          timer.unref();
          for (const { id } of event.calls)
            this.held.set(id, { session, setup, timer });
        }
        yield event;
      }
    } finally {
      if (!waits) void this.end(session);
    }
  }

  /** Ends every conversation. The program takes no new ones after it. */
  async stop() {
    this.stopped = true;
    await Promise.all([...this.sessions].map((session) => this.end(session)));
    if (!this.options.folder && this.profile)
      await rm(await this.profile, { recursive: true, force: true });
  }
}
