// Jobs with what the owner expected and what they took. Most work takes longer than people think, and
// the best guess for the next job is how long the last ones took.

/** Below this many finished jobs of a type, a comparison would say more than it knows. */
export const WORK_TIMES_NEEDED = 3;
/** The newest finished jobs of a type that a comparison looks at. */
export const WORK_TIMES_COMPARED = 10;
export const WORK_TYPE_MAX = 60;
export const WORK_NAME_MAX = 120;
/** About three years of full weeks. */
export const WORK_MINUTES_MAX = 360_000;

export interface WorkTime {
  id: string;
  spaceId: string;
  /** What kind of job: jobs of one type are compared. */
  type: string;
  /** Which one it was; may be empty. */
  name: string;
  expectedMinutes: number;
  /** Null while the job is open. */
  tookMinutes: number | null;
  createdAt: number;
  finishedAt: number | null;
}

export interface WorkRange {
  from: number;
  to: number;
}
export interface WorkComparison {
  type: string;
  /** Finished jobs of this type. */
  finished: number;
  /** The newest of them, which the ranges come from. */
  jobs: WorkTime[];
  /** Only with enough jobs to say something. */
  took?: WorkRange;
  expected?: WorkRange;
}

/** "Landing page" and "landing  page" are one type. */
export const typeKey = (type: string) =>
  type.trim().replace(/\s+/g, ' ').toLocaleLowerCase();

/**
 * Minutes in what somebody types for a time: "6", "1.5" and "1,5" are hours, "1:30", "1h 30m",
 * "2 hours" and "45 min" say it themselves.
 */
export function parseDuration(value: string): number | undefined {
  const text = value.trim().toLowerCase();
  const clock = /^(\d{1,4}):([0-5]\d)$/.exec(text);
  const parts =
    /^(?:(\d{1,4}(?:[.,]\d{1,2})?)\s*(?:h|hr|hrs|hour|hours)?)?(?:(?:^|(?<=[a-z])\s*|\s+)(\d{1,6})\s*(?:m|min|mins|minute|minutes))?$/.exec(
      text,
    );
  const minutes = clock
    ? Number(clock[1]) * 60 + Number(clock[2])
    : parts && text
      ? Math.round(
          Number((parts[1] ?? '0').replace(',', '.')) * 60 +
            Number(parts[2] ?? 0),
        )
      : 0;
  return minutes >= 1 && minutes <= WORK_MINUTES_MAX ? minutes : undefined;
}

export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  return [hours && `${hours} h`, rest && `${rest} min`]
    .filter(Boolean)
    .join(' ');
}

export const formatRange = ({ from, to }: WorkRange) =>
  from === to
    ? formatDuration(from)
    : `${formatDuration(from)} to ${formatDuration(to)}`;

const range = (values: number[]): WorkRange => ({
  from: Math.min(...values),
  to: Math.max(...values),
});

/** What the finished jobs of one type say. */
export function compareWork(
  jobs: readonly WorkTime[],
  type: string,
): WorkComparison {
  const key = typeKey(type);
  const finished = jobs
    .filter((job) => job.tookMinutes !== null && typeKey(job.type) === key)
    .sort((a, b) => b.finishedAt! - a.finishedAt!);
  const newest = finished.slice(0, WORK_TIMES_COMPARED);
  return {
    type: newest[0]?.type ?? type.trim(),
    finished: finished.length,
    jobs: newest,
    ...(finished.length >= WORK_TIMES_NEEDED
      ? {
          took: range(newest.map((job) => job.tookMinutes!)),
          expected: range(newest.map((job) => job.expectedMinutes)),
        }
      : {}),
  };
}

/** The types in a list, the one used last first. */
export function workTypes(jobs: readonly WorkTime[]): string[] {
  const types = new Map<string, string>();
  for (const job of [...jobs].sort((a, b) => b.createdAt - a.createdAt))
    if (!types.has(typeKey(job.type))) types.set(typeKey(job.type), job.type);
  return [...types.values()];
}

/** One CSV field. A leading = + - @ would make a spreadsheet run the text as a formula. */
const field = (value: string | number) => {
  const text =
    typeof value === 'string' && /^[=+\-@\t\r]/.test(value)
      ? `'${value}`
      : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};
const hours = (minutes: number) => Math.round((minutes / 60) * 100) / 100;
const day = (at: number) => new Date(at).toISOString().slice(0, 10);

export function workTimesCsv(jobs: readonly WorkTime[]): string {
  return [
    ['Type', 'Job', 'Expected hours', 'Took hours', 'Started', 'Finished'],
    ...jobs.map((job) => [
      job.type,
      job.name,
      hours(job.expectedMinutes),
      job.tookMinutes === null ? '' : hours(job.tookMinutes),
      day(job.createdAt),
      job.finishedAt === null ? '' : day(job.finishedAt),
    ]),
  ]
    .map((row) => `${row.map(field).join(',')}\r\n`)
    .join('');
}
