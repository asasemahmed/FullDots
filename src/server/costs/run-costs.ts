// What the runs of a task cost and how long they take: the estimate before the next one, and its limit.
import {
  limitText,
  type ModelIdentity,
  type ModelTokens,
  type RunCost,
  type RunForecast,
  type RunLimit,
  type TaskCosts,
} from '../../shared/costs.js';
import type { Store } from '../store.js';
import type { Costs } from './costs.js';
import type { RunUsageStore } from './run-usage-store.js';

/** The estimate follows a task that changes, so older runs do not count. */
const RUNS_MAX = 20;

export interface RunCostsDeps {
  tasks: Pick<Store, 'task' | 'finishedRuns' | 'setRunLimit'>;
  usage: RunUsageStore;
  costs: Pick<Costs, 'priced'>;
  /** The model a task runs on now. */
  modelOf: (taskId: string) => ModelIdentity | undefined;
}

/** The value that this share of the runs stays within. */
const within = (share: number, values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.ceil(share * values.length) - 1]!;

function forecastOf(
  runs: (RunCost & { unpriced: string[] })[],
): RunForecast | null {
  // A run from before FullDots kept this says nothing about tokens, so newer ones go first.
  const known = runs.filter(({ tokens }) => tokens !== null);
  const from = known.length ? known : runs;
  if (!from.length) return null;
  const unpriced = [...new Set(from.flatMap((run) => run.unpriced))];
  const at = (share: number): RunCost => ({
    ms: within(
      share,
      from.map(({ ms }) => ms),
    ),
    tokens: known.length
      ? within(
          share,
          known.map(({ tokens }) => tokens!),
        )
      : null,
    dollars:
      known.length && !unpriced.length
        ? within(
            share,
            known.map(({ dollars }) => dollars!),
          )
        : null,
  });
  return { runs: from.length, usual: at(0.5), high: at(0.9), unpriced };
}

export class RunCosts {
  constructor(private deps: RunCostsDeps) {}

  /** Keeps what the run of a task that is under way has used. */
  record(taskId: string, used: readonly ModelTokens[]) {
    const runId = this.deps.tasks.task(taskId)?.lease;
    if (runId) this.deps.usage.record(taskId, runId, used);
  }

  of(taskId: string): TaskCosts | undefined {
    const task = this.deps.tasks.task(taskId);
    if (!task) return undefined;
    const runs = this.deps.tasks
      .finishedRuns(taskId, RUNS_MAX)
      .map(({ id, ms }) => {
        const used = this.deps.usage.ofRun(taskId, id);
        const { amount, unpriced } = this.deps.costs.priced(used);
        return {
          ms,
          tokens: used.length
            ? used.reduce((sum, one) => sum + one.input + one.output, 0)
            : null,
          dollars: used.length && !unpriced.length ? amount : null,
          unpriced,
        };
      });
    const [last] = runs;
    return {
      forecast: forecastOf(runs),
      last: last
        ? { ms: last.ms, tokens: last.tokens, dollars: last.dollars }
        : null,
      limit: task.runLimit,
    };
  }

  /** Returns why the limit cannot work, when it cannot. */
  setLimit(taskId: string, limit: RunLimit | null): string | undefined {
    if (limit?.unit === 'dollars') {
      const model = this.deps.modelOf(taskId);
      const none = { input: 0, cachedInput: 0, output: 0 };
      if (model && this.deps.costs.priced([{ ...model, ...none }]).unpriced[0])
        return `${model.model} has no price yet, so ${limitText(limit)} cannot be checked. Set the limit in tokens, or enter a price under Model prices, which lists a model after its first use.`;
    }
    this.deps.tasks.setRunLimit(taskId, limit);
    return undefined;
  }
}
