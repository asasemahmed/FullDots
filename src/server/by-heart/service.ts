// Jobs a Dot knows by heart. A repeating task that began the same way in its last runs has those first
// reading steps done without the model; see steps.ts for what is learned and turn.ts for how it runs.
//
// Only calls that read are ever learned. Everything that changes something is decided by the model in
// every run, with fresh results in front of it.
import { SEARCH_IMAGES } from '../../shared/pictures.js';
import type { DatabaseSync } from 'node:sqlite';
import type { ByHeartStatus } from '../../shared/types.js';
import type { McpToolMeta } from '../approvals.js';
import { redactForStorage } from '../redaction.js';
import { READ_SKILL } from '../skills/tools.js';
import {
  coversTime,
  describeInput,
  learn,
  RUNS_TO_LEARN,
  type SeenCall,
  type Step,
  type Trace,
} from './steps.js';
import { HeartTurn, type TurnReport } from './turn.js';

/** After this many runs by heart, the model does one on its own again. */
export const FRESH_AFTER = 9;
/** Runs by heart that end in an error, one after the other, before it is switched off. */
export const STRIKES = 3;
const RUNS_KEPT = 12;

const READING_TOOLS = new Set([
  'search_web',
  SEARCH_IMAGES,
  'read_public_page',
  'list_authorized_spaces',
  'list_space_pages',
  'read_space_page',
  'list_space_files',
  'read_space_file',
  'past_job_times',
  READ_SKILL,
]);

/** Fails closed: a tool that is not known to only read is left to the model. */
export function onlyReads(tool: string, mcp?: McpToolMeta): boolean {
  if (!tool.startsWith('mcp__')) return READING_TOOLS.has(tool);
  return (
    !!mcp?.readOnly &&
    !mcp.destructive &&
    // "Treat as" and "Ask" are the owner's word that this tool is more than a look.
    !mcp.category &&
    (mcp.override === undefined || mcp.override === 'allow')
  );
}

type Run = Pick<TurnReport, 'ms' | 'modelCalls' | 'byHeart'>;

interface Memory {
  on: boolean;
  /** What the job was made of when it was learned: its text, the Dot's instructions, mode and rules. */
  job: string;
  /** Runs in which the model chose every call. */
  traces: Trace[];
  steps: Step[];
  /** The latest runs of either kind, oldest first. */
  runs: Run[];
  /** The next run is the model's: something did not go as learned. */
  fresh: boolean;
  strikes: number;
}

const blank = (job = ''): Memory => ({
  on: true,
  job,
  traces: [],
  steps: [],
  runs: [],
  fresh: false,
  strikes: 0,
});

/** One row per repeating task. Rows go with the task's conversation (deleteThread). */
export class ByHeartStore {
  constructor(private db: DatabaseSync) {
    db.exec(
      'CREATE TABLE IF NOT EXISTS by_heart(taskId TEXT PRIMARY KEY, memory TEXT NOT NULL)',
    );
  }

  get(taskId: string): Memory {
    const row = this.db
      .prepare('SELECT memory FROM by_heart WHERE taskId=?')
      .get(taskId);
    return row ? (JSON.parse(String(row.memory)) as Memory) : blank();
  }

  save(taskId: string, memory: Memory) {
    this.db
      .prepare(
        'INSERT INTO by_heart VALUES (?, ?) ON CONFLICT(taskId) DO UPDATE SET memory=excluded.memory',
      )
      .run(taskId, JSON.stringify(memory));
  }

  /** The tasks with steps that are done by heart. */
  known(): Set<string> {
    return new Set(
      this.db
        .prepare(
          "SELECT taskId FROM by_heart WHERE json_extract(memory, '$.on') AND json_array_length(memory, '$.steps') > 0",
        )
        .all()
        .map((row) => String(row.taskId)),
    );
  }
}

export interface ByHeartDeps {
  store: ByHeartStore;
  /** True for a task that runs again and again with the same text. */
  repeats: (taskId: string) => boolean;
  /** Writes a line in the task's activity. */
  event?: (taskId: string, text: string) => void;
  /** The name of a page, file or Space, to show in place of its id. */
  nameOf?: (id: string) => string | undefined;
  now?: () => number;
}

export interface HeartJob {
  taskId: string;
  /** Changes whenever the job, its Dot's instructions or the rules do. */
  job: string;
  reads: (tool: string) => boolean;
  /** AGENT_MAX_STEPS. */
  maxSteps: number;
}

export class ByHeart {
  private readonly now: () => number;

  constructor(private deps: ByHeartDeps) {
    this.now = deps.now ?? Date.now;
  }

  /** Follows one run of a repeating task, and does its known steps when they are due. */
  forTurn({ taskId, job, reads, maxSteps }: HeartJob): HeartTurn | undefined {
    if (!this.deps.repeats(taskId)) return undefined;
    let memory = this.deps.store.get(taskId);
    if (!memory.on) return undefined;
    if (memory.job !== job) {
      memory = blank(job);
      this.deps.store.save(taskId, memory);
    }
    return new HeartTurn({
      steps: this.due(memory) ? memory.steps : [],
      reads,
      // One step for the model to answer, and the one a turn keeps for its summary.
      maxRounds: maxSteps - 2,
      now: this.now,
      ended: (report, worked) => this.ended(taskId, job, report, worked),
    });
  }

  private due({ steps, traces, runs, fresh }: Memory): boolean {
    const latest = runs.slice(-FRESH_AFTER);
    return (
      steps.length > 0 &&
      !fresh &&
      !(latest.length === FRESH_AFTER && latest.every((run) => run.byHeart)) &&
      coversTime(traces, this.now())
    );
  }

  private ended(
    taskId: string,
    job: string,
    report: TurnReport,
    worked: boolean,
  ) {
    const memory = this.deps.store.get(taskId);
    // The owner switched it off, or changed the job, while it ran.
    if (!memory.on || memory.job !== job) return;
    const { startedAt, calls, missed, ms, modelCalls, byHeart } = report;
    if (byHeart) {
      memory.strikes = worked ? 0 : memory.strikes + 1;
      memory.fresh = missed || !worked;
      if (memory.strikes >= STRIKES) {
        memory.on = false;
        this.deps.event?.(
          taskId,
          `Doing steps by heart is switched off: ${STRIKES} runs in a row ended with an error. The model does every step again.`,
        );
      }
    } else if (worked) {
      // Also after a miss: what the model did instead is what counts from now on.
      memory.fresh = false;
      memory.traces = [
        ...memory.traces,
        { at: startedAt, calls: storable(calls) },
      ].slice(-RUNS_TO_LEARN);
      const before = memory.steps.length;
      memory.steps = learn(memory.traces);
      if (!before && memory.steps.length)
        this.deps.event?.(
          taskId,
          `Learned by heart: the first ${memory.steps.length === 1 ? 'step' : `${memory.steps.length} steps`} of this job no longer ${memory.steps.length === 1 ? 'needs' : 'need'} the model.`,
        );
    }
    if (worked)
      memory.runs = [...memory.runs, { ms, modelCalls, byHeart }].slice(
        -RUNS_KEPT,
      );
    this.deps.store.save(taskId, memory);
  }

  /** What the owner sees; null for a task that does not repeat. */
  status(taskId: string): ByHeartStatus | null {
    if (!this.deps.repeats(taskId)) return null;
    const { on, steps, traces, runs } = this.deps.store.get(taskId);
    const mean = (list: Run[], value: (run: Run) => number) =>
      list.reduce((total, run) => total + value(run), 0) / list.length;
    const own = runs.filter((run) => !run.byHeart);
    const known = runs.filter((run) => run.byHeart);
    return {
      on,
      steps: steps.map((step) => ({
        tool: step.tool,
        input: describeInput(step, this.deps.nameOf),
      })),
      watched: traces.length,
      needed: RUNS_TO_LEARN,
      saving:
        own.length && known.length
          ? {
              modelCalls: {
                before: mean(own, (run) => run.modelCalls),
                now: mean(known, (run) => run.modelCalls),
              },
              ms: {
                before: mean(own, (run) => run.ms),
                now: mean(known, (run) => run.ms),
              },
            }
          : null,
    };
  }

  known(): Set<string> {
    return this.deps.store.known();
  }

  /** Switching it on again, or forgetting, starts with nothing learned. */
  set(taskId: string, on: boolean) {
    this.deps.store.save(taskId, { ...blank(), on });
  }
}

/** The calls up to the first with something in it that looks like a secret. */
function storable(calls: SeenCall[]): SeenCall[] {
  const secret = calls.findIndex(({ args }) => {
    const text = JSON.stringify(args);
    return redactForStorage(text) !== text;
  });
  return secret < 0 ? calls : calls.slice(0, secret);
}
