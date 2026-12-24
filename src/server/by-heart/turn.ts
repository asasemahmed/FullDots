// One run of a repeated job. Known steps are asked for in place of the model, as ordinary tool calls of
// the chat loop, so that the approval gate, the rules, the activity log and the stored chat treat them
// like any other call. The model then goes on with the results in front of it.
import {
  defineChatMiddleware,
  type AdapterYieldChunk,
  type AnyTextAdapter,
} from '@tanstack/ai';
import { EventType } from '@ag-ui/core';
import { randomUUID } from 'node:crypto';
import {
  inputFor,
  seenCall,
  waitsFor,
  type SeenCall,
  type Step,
} from './steps.js';

interface Call {
  tool: string;
  /** The model step it belongs to. Calls of one step cannot know each other's results. */
  round: number;
  /** Set once it ran. */
  done?: { args: unknown; result: unknown; ok: boolean };
}

export interface TurnReport {
  startedAt: number;
  ms: number;
  modelCalls: number;
  /** Calls done by heart. */
  byHeart: number;
  /** A known step failed, or its input could not be told. */
  missed: boolean;
  /** The reading calls the run began with. */
  calls: SeenCall[];
}

export interface HeartTurnOptions {
  steps: readonly Step[];
  /** True for a tool that only reads. */
  reads: (tool: string) => boolean;
  /** Model steps the known steps may use up. */
  maxRounds: number;
  /** Called once, when the run is over. */
  ended?: (report: TurnReport, worked: boolean) => void;
  now?: () => number;
}

type ChatOptions = Parameters<AnyTextAdapter['chatStream']>[0];

const parsed = (text: string): unknown => {
  try {
    return JSON.parse(text || '{}') as unknown;
  } catch {
    return undefined;
  }
};

export class HeartTurn {
  /** In the order they were asked for. */
  private calls: Call[] = [];
  /** The latest call with an id. Some providers count from `call_0` again in every reply. */
  private latest = new Map<string, Call>();
  private round = 0;
  private modelCalls = 0;
  /** Known steps asked for so far. They are always the first calls of the run. */
  private asked = 0;
  private missed = false;
  private readonly now: () => number;
  private readonly startedAt: number;

  constructor(private options: HeartTurnOptions) {
    this.now = options.now ?? Date.now;
    this.startedAt = this.now();
  }

  /** Watches what the calls of this run get and give. */
  readonly middleware = defineChatMiddleware({
    name: 'by-heart',
    onAfterToolCall: (_ctx, info) => {
      const call = this.latest.get(info.toolCallId);
      if (call)
        call.done = {
          args: parsed(info.toolCall.function.arguments),
          result: info.result,
          ok: info.ok,
        };
    },
  });

  /** The Dot's model, which is asked only for what is not known. */
  adapter<Adapter extends AnyTextAdapter>(model: Adapter): Adapter {
    const chatStream = (options: ChatOptions) => this.answer(model, options);
    return Object.assign(Object.create(model) as Adapter, { chatStream });
  }

  private async *answer(
    model: AnyTextAdapter,
    options: ChatOptions,
  ): AsyncGenerator<AdapterYieldChunk> {
    this.round++;
    const next = this.next(new Set(options.tools?.map((tool) => tool.name)));
    if (next.length) {
      this.asked += next.length;
      yield* this.watch(askFor(next, options));
      return;
    }
    this.modelCalls++;
    yield* this.watch(model.chatStream(options));
  }

  private async *watch(
    chunks: AsyncIterable<AdapterYieldChunk> | Iterable<AdapterYieldChunk>,
  ): AsyncGenerator<AdapterYieldChunk> {
    for await (const chunk of chunks) {
      if (chunk.type === EventType.TOOL_CALL_START) {
        const call = { tool: chunk.toolCallName, round: this.round };
        this.calls.push(call);
        this.latest.set(chunk.toolCallId, call);
      }
      yield chunk;
    }
  }

  /** The known steps that can be done now, side by side. */
  private next(
    offered: ReadonlySet<string>,
  ): { tool: string; args: unknown }[] {
    const { steps, maxRounds } = this.options;
    if (this.missed || this.modelCalls || this.asked === steps.length)
      return [];
    const done = this.calls;
    // Without tools the turn is wrapping up: it ran out of time, or it waits for the owner.
    if (this.round > maxRounds || !offered.size) return [];
    if (!done.every((call) => worked(call))) return this.miss();
    const results = done.map((call) => call.done!.result);
    const ready: { tool: string; args: unknown }[] = [];
    for (const step of steps.slice(this.asked)) {
      if (waitsFor(step) >= done.length) break;
      // A search may use the Dot's own browser, which does one thing at a time.
      if (
        step.tool === 'search_web' &&
        ready.some((other) => other.tool === step.tool)
      )
        break;
      const input = inputFor(step, results, this.now());
      if (!input || !offered.has(step.tool) || !this.options.reads(step.tool)) {
        if (!ready.length) return this.miss();
        break;
      }
      ready.push({ tool: step.tool, args: input.args });
    }
    return ready;
  }

  private miss(): [] {
    this.missed = true;
    return [];
  }

  /** The run is over. A run that was stopped or cut short says nothing about the job: leave it out. */
  end(worked: boolean) {
    this.options.ended?.(this.report(), worked);
  }

  report(): TurnReport {
    const all = this.calls;
    const calls: SeenCall[] = [];
    for (const call of all) {
      if (!this.options.reads(call.tool) || !worked(call)) break;
      const earlier = all
        .slice(0, calls.length)
        .flatMap((other, index) =>
          other.round < call.round
            ? [{ call: index, result: other.done!.result }]
            : [],
        );
      calls.push(seenCall(call.tool, call.done!.args, earlier));
    }
    return {
      startedAt: this.startedAt,
      ms: this.now() - this.startedAt,
      modelCalls: this.modelCalls,
      byHeart: this.asked,
      missed: this.missed || !all.slice(0, this.asked).every(worked),
      calls,
    };
  }
}

/** Tools report some failures as an answer with an `error`. */
function worked({ done }: Call): boolean {
  if (!done?.ok || done.args === undefined) return false;
  const result =
    typeof done.result === 'string' ? parsed(done.result) : done.result;
  return !(result && typeof result === 'object' && 'error' in result);
}

/** What a model sends when it asks for these calls. */
function* askFor(
  calls: readonly { tool: string; args: unknown }[],
  { model, runId = randomUUID(), threadId = randomUUID() }: ChatOptions,
): Generator<AdapterYieldChunk> {
  const about = () => ({ model, timestamp: Date.now() });
  const parentMessageId = randomUUID();
  yield { type: EventType.RUN_STARTED, runId, threadId, ...about() };
  for (const [index, { tool, args }] of calls.entries()) {
    const toolCallId = `call_${randomUUID().replaceAll('-', '')}`;
    const text = JSON.stringify(args);
    yield {
      type: EventType.TOOL_CALL_START,
      toolCallId,
      toolCallName: tool,
      parentMessageId,
      index,
      ...about(),
    };
    yield {
      type: EventType.TOOL_CALL_ARGS,
      toolCallId,
      delta: text,
      ...about(),
    };
    yield {
      type: EventType.TOOL_CALL_END,
      toolCallId,
      toolCallName: tool,
      args: text,
      input: args,
      ...about(),
    };
  }
  yield {
    type: EventType.RUN_FINISHED,
    runId,
    threadId,
    finishReason: 'tool_calls',
    ...about(),
  };
}
