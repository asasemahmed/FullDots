// The routines of a Dot as something the Dot itself may change: the work it does by itself in its own chats.
import { defineTool } from '@copilotkit/runtime/v2';
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  CHANGE_ROUTINE,
  LIST_ROUTINES,
  type ChangeRow,
} from '../../shared/managing.js';
import {
  ROUTINE_KIND_TEXT,
  intervalText,
  isRoutineKind,
  repeatText,
} from '../../shared/routine.js';
import { dayAndTime, nextClockRun } from '../../shared/clock-schedule.js';
import type { Task } from '../../shared/types.js';
import { checkProblem } from '../checks/checks.js';
import {
  GONE,
  UndoError,
  clip,
  readBefore,
  type Area,
  type Author,
  type Made,
  type Plan,
} from '../managing/area.js';
import {
  KINDS_TEXT,
  clockOf,
  scheduleFields,
  scheduleOf,
} from '../schedules/propose.js';
import { setupOf, type Store, type TaskSetup } from '../store.js';
import type { WorkspaceStore } from '../workspace.js';
import { zodText } from '../zod-text.js';

/** Routines that a Dot made and that are on or paused, for each Dot. */
export const MADE_MAX = 20;
const LISTED_MAX = 50;
const NAME_MAX = 60;
const LISTED_TEXT_MAX = 300;
const PROBLEM_MAX = 200;

const changeRoutineInput = z
  .object({
    action: z
      .enum(['create', 'change', 'pause', 'resume', 'run', 'delete'])
      .describe(
        'resume: a paused routine goes on at its next time. run: one run now, once this turn is over.',
      ),
    id: z
      .string()
      .min(1)
      .max(100)
      .optional()
      .describe('From list_routines. Not for create.'),
    kind: z
      .enum(['check', 'repeat', 'goal'])
      .optional()
      .describe(`${KINDS_TEXT} goal: you work on it until it is reached.`),
    ...scheduleFields,
    task: scheduleFields.task.optional(),
    maxRuns: z
      .number()
      .int()
      .min(1)
      // It counts all runs, and a routine can have done thousands.
      .max(100_000)
      .nullable()
      .optional()
      .describe('Stop after this many runs in all; null for no end.'),
  })
  .strict()
  .refine(({ time, every }) => !time || !every, {
    message: 'Give either `time` or `every`.',
  })
  .refine(({ every, days }) => !every || !days, {
    message: '`days` needs a `time`, not `every`.',
  });
type ChangeInput = z.infer<typeof changeRoutineInput>;

/** A routine for a Dot that is made in the same step. The long words about it are in the other tools. */
export const newRoutineInput = z
  .object({
    kind: z.enum(['check', 'repeat']).describe(KINDS_TEXT),
    task: scheduleFields.task,
    time: scheduleFields.time,
    days: scheduleFields.days.describe(
      'With `time`: 1 is Monday, 7 is Sunday.',
    ),
    every: scheduleFields.every.describe('Instead of `time`.'),
  })
  .strict();
export interface NewRoutine {
  rows: ChangeRow[];
  /** In a chat of its own. Returns the id of the routine. */
  make: (dotId: string) => string;
}

/** What the owner reads about a routine before it changes. */
type Shown = Pick<
  Task,
  'prompt' | 'kind' | 'maxRuns' | 'clock' | 'intervalSeconds'
> &
  Partial<Pick<Task, 'runCount'>>;
/** A routine as it was: what Undo puts back. */
type Before = TaskSetup & { threadId: string };

const RESEARCH_OFF =
  'Research is switched off in Settings, and routines need it. Tell the owner.';

const nameOf = (prompt: string) => `“${clip(prompt, NAME_MAX)}”`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
/** When a new routine runs that does its work once, at a time of day; undefined for all others. */
const onlyRun = (
  { clock, maxRuns }: Pick<Task, 'clock' | 'maxRuns'>,
  now: number,
) => (clock && maxRuns === 1 ? nextClockRun(clock, now) : undefined);

export interface RoutinesDeps {
  store: Store;
  workspace: WorkspaceStore;
  timeZone: () => string;
  /** The planned work of this Dot in this chat waits for an answer, an approval or a takeover. */
  waitsForOwner: (threadId: string, dotId: string) => boolean;
}

/** Removes a task and what was kept about it. The messages of its runs stay in the chat. */
export function deleteTask(
  {
    store,
    workspace,
  }: Pick<RoutinesDeps, 'store'> & {
    workspace?: Pick<WorkspaceStore, 'forgetTask'>;
  },
  id: string,
): boolean {
  if (!store.deleteTask(id)) return false;
  workspace?.forgetTask(id);
  return true;
}

export class Routines implements Area {
  readonly id = 'routines';
  readonly prompt = `your own routines, which are the work you do by yourself at set times (${LIST_ROUTINES}, ${CHANGE_ROUTINE})`;
  readonly changeTools = [
    {
      name: CHANGE_ROUTINE,
      description:
        'Create, change, pause, resume, run or delete one of your routines: work you do by yourself every day, each Monday, or until a goal is reached. The owner sees the change and decides. When they name a day but no time, use 08:00. For a change give only what becomes different. For work done once at a later time within a week, use repeat with `time`, its day in `days` (without one it can run today) and `maxRuns` 1. For a single reminder use set_reminder instead.',
      parameters: changeRoutineInput,
    },
  ];

  constructor(private deps: RoutinesDeps) {}

  readTools({ dotId, threadId }: Author, check: () => void) {
    return [
      defineTool({
        name: LIST_ROUTINES,
        description:
          'Your routines, with their ids: what each one does, when, whether it is on, its last run, and what went wrong or holds it up. A long text is cut; give the id to get all of it.',
        parameters: z
          .object({ id: z.string().min(1).max(100).optional() })
          .strict(),
        execute: async ({ id }) => {
          check();
          const now = Date.now();
          const { workspace, timeZone, waitsForOwner } = this.deps;
          const own = this.ownedBy(dotId).filter(
            (task) => !id || task.id === id,
          );
          const listed = own.slice(0, LISTED_MAX);
          // A problem can hold what was read in the chat of that routine.
          workspace.outsideText.wasRead(
            threadId,
            listed.flatMap((task) =>
              task.error
                ? workspace.outsideText.all(workspace.taskThread(task.id)!)
                : [],
            ),
          );
          return {
            routines: listed.map((task) => {
              const setup = setupOf(task);
              const chat = workspace.taskThread(task.id)!;
              return {
                id: task.id,
                task: id ? task.prompt : clip(task.prompt, LISTED_TEXT_MAX),
                kind: task.kind,
                when: this.when(task) || 'once',
                state: setup.state,
                ...(task.nextRunAt
                  ? { nextRun: dayAndTime(task.nextRunAt, timeZone(), now) }
                  : {}),
                ...(setup.state === 'on' && waitsForOwner(chat, dotId)
                  ? {
                      waitsFor:
                        'the owner, in the Inbox: an approval, an answer or a turn on the computer',
                    }
                  : {}),
                ...(task.lastRunAt
                  ? { lastRun: dayAndTime(task.lastRunAt, timeZone(), now) }
                  : {}),
                ...(task.error
                  ? { lastProblem: clip(task.error, PROBLEM_MAX) }
                  : {}),
                runs: task.runCount,
                ...(task.maxRuns ? { maxRuns: task.maxRuns } : {}),
                ...(task.failures ? { failedRunsInARow: task.failures } : {}),
                madeBy:
                  task.createdBy === dotId
                    ? 'you'
                    : task.createdBy
                      ? 'another Dot'
                      : 'the owner',
                chat: chat === threadId ? 'this one' : this.chatOf(task.id),
              };
            }),
            ...(own.length > LISTED_MAX
              ? { more: own.length - LISTED_MAX }
              : {}),
          };
        },
      }),
    ];
  }

  plan(
    _tool: string,
    args: Record<string, unknown>,
    by: Author,
  ): Plan | { error: string } {
    const parsed = changeRoutineInput.safeParse(args);
    if (!parsed.success) return { error: zodText(parsed.error) };
    const input = parsed.data;
    if (input.action === 'create') return this.create(input, by);
    const task = this.ownedBy(by.dotId).find(({ id }) => id === input.id);
    if (!task)
      return {
        error: input.id
          ? `None of your routines has this id. Look with ${LIST_ROUTINES}.`
          : `Give the id of the routine, from ${LIST_ROUTINES}.`,
      };
    return input.action === 'change'
      ? this.change(task, input, by)
      : this.act(task, { ...input, action: input.action }, by);
  }

  private create(input: ChangeInput, by: Author): Plan | { error: string } {
    const { store, workspace } = this.deps;
    const { kind, task: prompt, maxRuns = null } = input;
    if (!kind || !prompt || !(input.time || input.every))
      return {
        error: 'A new routine needs `kind`, `task`, and `time` or `every`.',
      };
    const problem = this.problem(kind, by);
    if (problem) return { error: problem };
    const made = this.ownedBy(by.dotId).filter(
      (task) =>
        task.createdBy === by.dotId &&
        ['on', 'paused'].includes(setupOf(task).state),
    );
    if (made.length >= MADE_MAX)
      return {
        error: `You already made ${MADE_MAX} routines that are not finished. Change or delete one of them, or ask the owner which one can go.`,
      };
    const setup = {
      prompt,
      kind,
      maxRuns,
      ...scheduleOf(input, this.deps.timeZone()),
    };
    const now = Date.now();
    const once = onlyRun(setup, now);
    return {
      change: {
        what: `create the routine ${nameOf(prompt)}`,
        rows: [
          ...this.rows(undefined, setup, undefined, now),
          // Otherwise "When" says it already.
          ...(setup.clock && !once ? [this.nextRow(setup, now)] : []),
        ],
        undo: true,
      },
      input,
      // A yes that comes after that moment is asked for again, with the next date.
      from: once ? String(once) : 'nothing',
      make: () => {
        const { id } = store.createTask(prompt, {
          ...setup,
          createdBy: by.dotId,
          wroteAfter: readBefore(workspace, by),
        });
        workspace.bindTask(id, by.threadId);
        store.event(
          id,
          null,
          `Created by ${this.dotName(by)}. You approved it.`,
        );
        return {
          targetId: id,
          text: `Created the routine ${nameOf(prompt)}`,
          before: null,
        };
      },
    };
  }

  /** Works out a routine for a Dot that is not there yet. */
  forNewDot(
    input: z.infer<typeof newRoutineInput>,
    by: Author,
  ): NewRoutine | { error: string } {
    const { store, workspace } = this.deps;
    const { task: prompt, kind, time, every, days } = input;
    if (!time === !every) return { error: 'Give either `time` or `every`.' };
    if (days && !time) return { error: '`days` needs a `time`.' };
    if (!store.settings().researchAllowed) return { error: RESEARCH_OFF };
    const setup = {
      prompt,
      kind,
      maxRuns: null,
      ...scheduleOf(input, this.deps.timeZone()),
    };
    return {
      rows: this.rows(undefined, setup),
      make: (dotId) => {
        const { id } = store.createTask(prompt, {
          ...setup,
          createdBy: by.dotId,
          wroteAfter: readBefore(workspace, by),
        });
        try {
          const chat = workspace.bindThread(
            randomUUID(),
            dotId,
            clip(prompt, NAME_MAX),
          );
          workspace.bindTask(id, chat.id);
          store.event(
            id,
            null,
            `Created by ${this.dotName(by)}. You approved it.`,
          );
        } catch (error) {
          // Without its chat it would run for the first Dot in the list.
          this.delete(id);
          throw error;
        }
        return id;
      },
    };
  }

  delete = (id: string) => deleteTask(this.deps, id);

  private change(
    task: Task,
    input: ChangeInput,
    by: Author,
  ): Plan | { error: string } {
    const now = setupOf(task);
    const { time, days, every, task: prompt = task.prompt } = input;
    if (days && !time && !task.clock)
      return { error: '`days` needs a `time`.' };
    const timed = !!(time || days || every);
    const schedule = !timed
      ? { clock: task.clock, intervalSeconds: task.intervalSeconds }
      : every
        ? scheduleOf({ every }, this.deps.timeZone())
        : {
            clock: clockOf(
              time ?? task.clock!.time,
              days ?? task.clock?.days,
              // Other days for the same time of day stay on the clock they were on.
              time ? this.deps.timeZone() : task.clock!.timeZone,
            ),
            intervalSeconds: null,
          };
    const kind =
      input.kind ?? (task.kind === 'once' && timed ? 'repeat' : task.kind);
    if (kind !== 'once' && !schedule.clock && !schedule.intervalSeconds)
      return { error: 'Say when it runs, with `time` or `every`.' };
    const problem = kind !== task.kind && this.problem(kind, by);
    if (problem) return { error: problem };
    const { runCount } = task;
    if (input.maxRuns && input.maxRuns <= runCount)
      return {
        error: `It has done ${runCount} ${runCount === 1 ? 'run' : 'runs'}, and \`maxRuns\` counts all of them. For ${input.maxRuns} more give ${runCount + input.maxRuns}.`,
      };
    const next: TaskSetup = {
      ...now,
      prompt,
      kind,
      ...schedule,
      maxRuns: input.maxRuns === undefined ? now.maxRuns : input.maxRuns,
      wroteAfter:
        prompt === task.prompt
          ? task.wroteAfter
          : readBefore(this.deps.workspace, by),
    };
    const rows = this.rows(now, next, task.id);
    if (!rows.some(({ before, after }) => before !== after))
      return { error: 'That is how the routine is already.' };
    // Not while it is off, and a run that is under way goes first.
    if (task.nextRunAt !== null && this.when(task) !== this.when(next)) {
      const at = Date.now();
      rows.push(
        this.nextRow(
          next,
          at,
          dayAndTime(
            task.nextRunAt,
            task.clock?.timeZone ?? this.deps.timeZone(),
            at,
          ),
        ),
      );
    }
    return this.set(task, input, next, by, {
      what: `change the routine ${nameOf(task.prompt)}`,
      done: `Changed the routine ${nameOf(prompt)}`,
      rows,
      ...(now.state === 'on'
        ? {}
        : { note: 'It is not on, and this change does not turn it on.' }),
    });
  }

  private act(
    task: Task,
    input: { action: 'pause' | 'resume' | 'run' | 'delete' },
    by: Author,
  ): Plan | { error: string } {
    const { store } = this.deps;
    const { action } = input;
    const now = setupOf(task);
    const name = nameOf(task.prompt);
    const same = this.rows(now, now, task.id);
    if (action === 'delete')
      return {
        change: {
          what: `delete the routine ${name}`,
          rows: this.rows(now, undefined, task.id),
          note: 'The record of its runs goes with it and does not come back. What they wrote in the chat stays.',
          undo: true,
        },
        input,
        from: this.stampOf(task.id),
        make: () => {
          const before = this.asItIs(task.id);
          deleteTask(this.deps, task.id);
          return {
            targetId: task.id,
            text: `Deleted the routine ${name}`,
            before,
          };
        },
      };
    if (action === 'pause')
      return now.state === 'on'
        ? this.set(task, input, { ...now, state: 'paused' }, by, {
            what: `pause the routine ${name}`,
            done: `Paused the routine ${name}`,
            rows: same,
          })
        : { error: 'It is not on, so there is nothing to pause.' };
    if (now.summary)
      return { error: 'This goal is reached. Create a new one instead.' };
    if (task.maxRuns !== null && task.runCount >= task.maxRuns)
      return {
        error: 'It has done all its runs. Give it a higher `maxRuns` first.',
      };
    if (action === 'resume')
      return now.state === 'on'
        ? { error: 'It is on already.' }
        : this.set(task, input, { ...now, state: 'on' }, by, {
            what: `turn the routine ${name} on again`,
            done: `Turned the routine ${name} on again`,
            rows: [...same, this.nextRow(task, Date.now(), 'None, it is off')],
          });
    if (now.state === 'paused')
      return { error: 'It is paused. Resume it first.' };
    // The last run that a limit allows turns nothing on.
    const turnsOn =
      now.state !== 'on' &&
      !!(now.clock || now.intervalSeconds) &&
      (task.maxRuns === null || task.runCount + 1 < task.maxRuns);
    return {
      change: {
        what: `run the routine ${name} now`,
        rows: same,
        ...(turnsOn
          ? { note: 'It is off now. This also turns its schedule on again.' }
          : {}),
        undo: false,
      },
      input,
      from: this.stampOf(task.id),
      make: () => {
        store.action(task.id, 'run');
        return {
          targetId: task.id,
          text: `Started a run of the routine ${name}`,
        };
      },
    };
  }

  private set(
    { id }: Task,
    input: Record<string, unknown>,
    next: TaskSetup,
    by: Author,
    {
      what,
      done,
      rows,
      note,
    }: {
      what: string;
      done: string;
      rows: ChangeRow[];
      note?: string;
    },
  ): Plan {
    return {
      change: { what, rows, ...(note ? { note } : {}), undo: true },
      input,
      from: this.stampOf(id),
      make: (): Made => {
        const before = this.asItIs(id);
        this.deps.store.setUp(
          id,
          next,
          `${done} (${this.dotName(by)}, approved by you).`,
        );
        return { targetId: id, text: done, before };
      },
    };
  }

  stampOf(id: string): string {
    const task = this.deps.store.task(id);
    if (!task) return GONE;
    const { prompt, kind, intervalSeconds, clock, maxRuns, ...rest } =
      setupOf(task);
    const { holdOutgoing, runLimit, state } = rest;
    return createHash('sha256')
      .update(
        JSON.stringify([
          prompt,
          kind,
          intervalSeconds,
          clock,
          maxRuns,
          holdOutgoing,
          runLimit,
          state,
        ]),
      )
      .digest('hex');
  }

  /** A deleted routine needs the chat it ran in. */
  comesBack(_id: string, before: unknown): boolean {
    return !before || this.chatIsThere((before as Before).threadId);
  }
  private chatIsThere = (threadId: string) =>
    this.deps.workspace.conversations().some(({ id }) => id === threadId);

  putBack(id: string, before: unknown) {
    const { store, workspace } = this.deps;
    if (!before) {
      deleteTask(this.deps, id);
      return;
    }
    const { threadId, ...setup } = before as Before;
    if (!this.chatIsThere(threadId))
      throw new UndoError(
        'The chat this routine ran in was deleted, so it cannot come back.',
      );
    store.setUp(id, setup, 'You undid a change of the Dot.');
    if (!workspace.taskThread(id)) workspace.bindTask(id, threadId);
  }

  private asItIs(id: string): Before {
    return {
      ...setupOf(this.deps.store.task(id)!),
      threadId: this.deps.workspace.taskThread(id)!,
    };
  }

  /** What runs in the chats this Dot hosts, newest first. What a trigger or a teammate started is no routine. */
  private ownedBy(dotId: string): Task[] {
    const { store, workspace } = this.deps;
    return store
      .tasks()
      .filter(
        ({ id, kind }) =>
          isRoutineKind(kind) && workspace.taskDot(id) === dotId,
      );
  }

  /** Why this Dot cannot have a routine of this kind now. */
  private problem(kind: Task['kind'], { dotId }: Author) {
    const { store, workspace } = this.deps;
    if (!store.settings().researchAllowed) return RESEARCH_OFF;
    return kind === 'check' ? checkProblem(workspace.dot(dotId)) : undefined;
  }

  private dotName = ({ dotId }: Author) =>
    this.deps.workspace.dot(dotId)?.name ?? 'a Dot';
  private when = (task: Pick<Task, 'clock' | 'intervalSeconds'>) =>
    repeatText(task, this.deps.timeZone());
  private chatOf(taskId: string): string {
    const { workspace } = this.deps;
    const threadId = workspace.taskThread(taskId);
    return (
      workspace.conversations().find(({ id }) => id === threadId)?.title ?? ''
    );
  }

  /**
   * When it runs after the change, by the rules of `Store.setUp`. The card can wait for days, so it also
   * says until when that is right.
   */
  private nextRow(
    { clock, intervalSeconds }: Pick<Task, 'clock' | 'intervalSeconds'>,
    now: number,
    before?: string,
  ): ChangeRow {
    return {
      label: 'Next run',
      ...(before ? { before } : {}),
      after: clock
        ? `${dayAndTime(nextClockRun(clock, now), clock.timeZone, now)}, if you approve before then`
        : intervalSeconds
          ? `${intervalText(intervalSeconds)} after you approve`
          : 'Right away',
    };
  }

  /** The lines of the card. What stays the same is there to say which routine it is. */
  private rows(
    before: Shown | undefined,
    after: Shown | undefined,
    taskId?: string,
    now = Date.now(),
  ): ChangeRow[] {
    const firstAndLast = !taskId && after && onlyRun(after, now);
    // The owner's own zone goes without saying, unless the change is to another one.
    const moves =
      !!before?.clock &&
      !!after?.clock &&
      before.clock.timeZone !== after.clock.timeZone;
    const row = (label: string, text: (task: Shown) => string): ChangeRow => ({
      label,
      ...(before ? { before: text(before) } : {}),
      ...(after ? { after: text(after) } : {}),
    });
    const rows = [
      row('What to do', ({ prompt }) => prompt),
      row('How', ({ kind }) =>
        firstAndLast && kind === 'repeat'
          ? ROUTINE_KIND_TEXT.once
          : isRoutineKind(kind)
            ? ROUTINE_KIND_TEXT[kind]
            : kind,
      ),
      row('When', (task) => {
        if (firstAndLast)
          return `Once, on ${dayAndTime(firstAndLast, task.clock!.timeZone, now)}`;
        const text =
          capital(moves ? repeatText(task) : this.when(task)) || 'Once';
        // An interval counts from the first run, which starts at once.
        return !taskId && task.intervalSeconds
          ? `${text}, the first time right away`
          : text;
      }),
      ...(!firstAndLast && (before?.maxRuns || after?.maxRuns)
        ? [
            row('Ends', ({ maxRuns, runCount }) =>
              maxRuns
                ? `After ${maxRuns} ${maxRuns === 1 ? 'run' : 'runs'}${runCount ? ` (${runCount} done)` : ''}`
                : 'Never',
            ),
          ]
        : []),
    ];
    const chat = taskId && this.chatOf(taskId);
    return chat ? [...rows, row('Chat', () => chat)] : rows;
  }
}
