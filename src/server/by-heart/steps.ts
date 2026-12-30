// What a repeated job does the same way each time, worked out from runs in which the model chose every
// call itself.
//
// One value of a call can have several explanations: it never changes, it holds a date that moves with
// the day, or it was copied from an earlier result. All explanations that fit the runs are kept, and a
// step is done by heart only while they give the same value. Where they part, the model decides.

export type Path = readonly (string | number)[];

/** A value in the result of an earlier call of the same run. */
export interface Origin {
  call: number;
  path: Path;
}

/** One call of a run, with the earlier results each of its values could have been copied from. */
export interface SeenCall {
  tool: string;
  args: unknown;
  copies: Record<string, Origin[]>;
}

/** The reading calls a run began with. */
export interface Trace {
  at: number;
  calls: SeenCall[];
}

interface Explanations {
  /** The same in every run. */
  same: boolean;
  /**
   * The text with its dates as days from the day of the run: "since 2026-12-23" is "since {-1}".
   * One for each time zone that fits, because the day of the run depends on where the owner lives.
   */
  dated: { zone: number; text: string }[];
  copies: Origin[];
}

export interface Step {
  tool: string;
  /** The input of the latest run. Each value in it has its explanations, by path. */
  args: unknown;
  values: Record<string, Explanations>;
}

/** Runs of the model that must agree before a step is known. */
export const RUNS_TO_LEARN = 3;
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;
/** Hours from UTC. Zones in between, such as 5:30, lie between two that must agree. */
const ZONES = Array.from({ length: 27 }, (_, index) => index - 12);
const ISO_DATE = /\b\d{4}-\d{2}-\d{2}\b/g;
/** A long result is searched for copied values up to here. */
const MAX_VALUES = 5000;
const MAX_ORIGINS = 20;
/** Shorter texts and small numbers turn up everywhere, so finding one says nothing. */
const MIN_COPIED_TEXT = 4;
const MIN_COPIED_NUMBER = 1000;

const isBranch = (value: unknown): value is object =>
  !!value && typeof value === 'object' && Object.keys(value).length > 0;
const key = (path: Path) => JSON.stringify(path);
const alike = (values: readonly unknown[]) =>
  new Set(values.map((value) => JSON.stringify(value))).size === 1;

/** A copy of a JSON value in which `change` replaced every value that holds no others. */
function mapValues(
  value: unknown,
  change: (value: unknown, path: Path) => unknown,
  path: Path = [],
): unknown {
  if (!isBranch(value)) return change(value, path);
  if (Array.isArray(value))
    return value.map((item, index) =>
      mapValues(item, change, [...path, index]),
    );
  return Object.fromEntries(
    Object.entries(value).map(([name, item]) => [
      name,
      mapValues(item, change, [...path, name]),
    ]),
  );
}

function valuesOf(value: unknown): Map<string, unknown> {
  const found = new Map<string, unknown>();
  mapValues(value, (item, path) => found.set(key(path), item));
  return found;
}

/** Connectors often return JSON inside a text. */
function opened(value: unknown): unknown {
  if (typeof value !== 'string' || !/^\s*[[{]/.test(value)) return value;
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return value;
  }
}

function valueAt(result: unknown, path: Path): unknown {
  let value = opened(result);
  for (const step of path) {
    if (!isBranch(value) || !Object.hasOwn(value, step)) return undefined;
    value = opened((value as Record<string | number, unknown>)[step]);
  }
  return value;
}

/** Every place in a result that holds a value worth copying, by that value. */
function* copyable(
  result: unknown,
  path: Path = [],
): Generator<[value: string | number, path: Path]> {
  const value = opened(result);
  if (isBranch(value))
    for (const [name, item] of Object.entries(value))
      yield* copyable(item, [
        ...path,
        Array.isArray(value) ? Number(name) : name,
      ]);
  else if (
    typeof value === 'string'
      ? value.length >= MIN_COPIED_TEXT
      : typeof value === 'number' && Math.abs(value) >= MIN_COPIED_NUMBER
  )
    yield [value as string | number, path];
}

/** Notes a call, looking for its values in the results that were there when it was made. */
export function seenCall(
  tool: string,
  args: unknown,
  earlier: readonly { call: number; result: unknown }[],
): SeenCall {
  const wanted = new Map<unknown, string[]>();
  for (const [path, value] of valuesOf(args))
    wanted.set(value, [...(wanted.get(value) ?? []), path]);
  const copies: SeenCall['copies'] = {};
  for (const { call, result } of earlier) {
    let looked = 0;
    for (const [value, path] of copyable(result)) {
      if (++looked > MAX_VALUES) break;
      for (const target of wanted.get(value) ?? []) {
        const origins = (copies[target] ??= []);
        if (origins.length < MAX_ORIGINS) origins.push({ call, path });
      }
    }
  }
  return { tool, args, copies };
}

const dayOf = (at: number, zone: number) =>
  Math.floor((at + zone * HOUR_MS) / DAY_MS);

const withoutDates = (text: string, at: number, zone: number) =>
  text.replace(ISO_DATE, (date) => {
    const days = Date.parse(date) / DAY_MS - dayOf(at, zone);
    return Number.isInteger(days) ? `{${days}}` : date;
  });

const withDates = (text: string, at: number, zone: number) =>
  text.replace(/\{(-?\d+)\}/g, (_match, days: string) =>
    new Date((dayOf(at, zone) + Number(days)) * DAY_MS)
      .toISOString()
      .slice(0, 10),
  );

/** What the same call of several runs has in common; undefined when a value has no explanation. */
function explain(
  runs: readonly { at: number; call: SeenCall }[],
): Step | undefined {
  const latest = runs.at(-1)!.call;
  const inputs = runs.map((run) => valuesOf(run.call.args));
  if (
    !alike(runs.map((run) => run.call.tool)) ||
    !alike(inputs.map((input) => [...input.keys()].sort()))
  )
    return undefined;
  const values: Step['values'] = {};
  for (const path of inputs[0]!.keys()) {
    const seen = inputs.map((input) => input.get(path));
    const dated = ZONES.flatMap((zone) => {
      const texts = seen.map((value, run) =>
        typeof value === 'string'
          ? withoutDates(value, runs[run]!.at, zone)
          : value,
      );
      const [text] = texts;
      return typeof text === 'string' && text !== seen[0] && alike(texts)
        ? [{ zone, text }]
        : [];
    });
    const [first, ...others] = runs.map((run) => run.call.copies[path] ?? []);
    const found: Explanations = {
      same: alike(seen),
      dated,
      copies: first!.filter((origin) =>
        others.every((origins) =>
          origins.some((other) => alike([origin, other])),
        ),
      ),
    };
    if (!found.same && !dated.length && !found.copies.length) return undefined;
    values[path] = found;
  }
  return { tool: latest.tool, args: latest.args, values };
}

/** The steps every run began with. */
export function learn(traces: readonly Trace[]): Step[] {
  const steps: Step[] = [];
  if (traces.length < RUNS_TO_LEARN) return steps;
  const length = Math.min(...traces.map((trace) => trace.calls.length));
  while (steps.length < length) {
    const step = explain(
      traces.map(({ at, calls }) => ({ at, call: calls[steps.length]! })),
    );
    if (!step) break;
    steps.push(step);
  }
  return steps;
}

/** The latest earlier call this step may copy from; -1 when it needs none. */
export const waitsFor = (step: Step): number =>
  Math.max(
    -1,
    ...Object.values(step.values).flatMap((value) =>
      value.copies.map((origin) => origin.call),
    ),
  );

/** The input of a step for this run; undefined when its explanations do not agree. */
export function inputFor(
  step: Step,
  results: readonly unknown[],
  now: number,
): { args: unknown } | undefined {
  let agreed = true;
  const args = mapValues(step.args, (value, path) => {
    const { same, dated, copies } = step.values[key(path)]!;
    const answers = [
      ...(same ? [value] : []),
      ...dated.map(({ zone, text }) => withDates(text, now, zone)),
      ...copies.map((origin) => valueAt(results[origin.call], origin.path)),
    ];
    if (answers.includes(undefined) || !alike(answers)) agreed = false;
    return answers[0];
  });
  return agreed ? { args } : undefined;
}

/** The input of a step in a few words, for the owner. */
export function describeInput(
  step: Step,
  nameOf: (id: string) => string | undefined = () => undefined,
): string {
  const words: string[] = [];
  mapValues(step.args, (value, path) => {
    const { same, copies } = step.values[key(path)]!;
    words.push(
      same
        ? (nameOf(String(value)) ?? String(value))
        : copies.length
          ? `from step ${copies[0]!.call + 1}`
          : `${String(value)} (moves with the date)`,
    );
  });
  return words.join(', ');
}

/** The largest unit that changed between two moments: 1 the day, 2 the month, 3 the year. */
function turned(from: number, to: number): number {
  const [a, b] = [from, to].map((at) => new Date(at).toISOString());
  return a!.slice(0, 4) !== b!.slice(0, 4)
    ? 3
    : a!.slice(0, 7) !== b!.slice(0, 7)
      ? 2
      : a!.slice(0, 10) !== b!.slice(0, 10)
        ? 1
        : 0;
}

/**
 * Whether the runs show what happens when time moves on this far. Three runs in December cannot tell
 * whether "prices December" is always asked for, so the first run in January is the model's again.
 */
export function coversTime(traces: readonly Trace[], now: number): boolean {
  const seen = traces
    .slice(1)
    .map((trace, index) => turned(traces[index]!.at, trace.at));
  return turned(traces.at(-1)!.at, now) <= Math.max(0, ...seen);
}
