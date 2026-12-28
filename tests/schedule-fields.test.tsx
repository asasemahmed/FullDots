// Choosing when a task runs: the editor in the task list, and how the list shows a schedule.
import { renderToStaticMarkup } from 'react-dom/server';
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ScheduleEditor } from '../src/client/schedule/ScheduleEditor';
import {
  localTimeZone,
  schedulePayload,
  scheduleOf,
  whenText,
} from '../src/client/schedule/ScheduleFields';
import { TaskActions } from '../src/client/TaskActions';
import { TaskRow } from '../src/client/TaskPresentation';
import type { Settings, Task } from '../src/shared/types';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const task: Task = {
  id: 'one',
  prompt: 'Prepare my day',
  status: 'completed',
  intervalSeconds: 3600,
  clock: null,
  nextRunAt: Date.parse('2026-01-06T07:00:00Z'),
  createdAt: 1,
  updatedAt: 1,
  error: null,
  lease: null,
  leaseUntil: null,
  kind: 'repeat',
  runCount: 2,
  maxRuns: null,
  lastRunAt: null,
  triggerId: null,
  summary: null,
  failures: 0,
  holdOutgoing: false,
  runLimit: null,
  createdBy: null,
  wroteAfter: null,
};
const clock = {
  time: '08:00',
  days: [1 as const, 3 as const],
  timeZone: 'Pacific/Chatham',
};

let view: ReactTestRenderer | undefined;
beforeEach(() => vi.useFakeTimers({ now: Date.parse('2026-01-05T12:00:00Z') }));
afterEach(() => {
  act(() => view?.unmount());
  view = undefined;
  vi.useRealTimers();
});
function open(edited: Task, saves = true) {
  const onSave = vi.fn(async () => saves);
  const onClose = vi.fn();
  act(() => {
    view = create(
      <ScheduleEditor task={edited} onSave={onSave} onClose={onClose} />,
    );
  });
  const root = view!.root;
  const change = (element: ReactTestInstance, target: object) =>
    act(() => element.props.onChange({ target }));
  return {
    root,
    onSave,
    onClose,
    repeat: () => root.findAllByType('select')[0],
    change,
    day: (name: string) => root.findByProps({ 'aria-label': name }),
    submit: () =>
      act(async () => {
        await root.findByType('form').props.onSubmit({ preventDefault() {} });
      }),
  };
}

it('changes an interval into a time of day in the time zone of this device', async () => {
  const f = open(task);
  expect(f.repeat().props.value).toBe('3600');
  f.change(f.repeat(), { value: 'clock' });
  f.change(f.root.findByProps({ type: 'time' }), { value: '18:30' });
  for (const name of ['Tuesday', 'Wednesday', 'Thursday'])
    f.change(f.day(name), { checked: false });
  f.change(f.day('Sunday'), { checked: true });
  await f.submit();
  expect(f.onSave).toHaveBeenCalledWith({
    clock: { time: '18:30', days: [1, 5, 7], timeZone: localTimeZone() },
  });
  expect(f.onClose).toHaveBeenCalledOnce();
});

it('says what is missing instead of saving', async () => {
  const f = open({ ...task, intervalSeconds: null, clock });
  f.change(f.day('Monday'), { checked: false });
  f.change(f.day('Wednesday'), { checked: false });
  await f.submit();
  expect(f.onSave).not.toHaveBeenCalled();
  expect(f.root.findByProps({ role: 'alert' }).children).toEqual([
    'Choose at least one day.',
  ]);
});

it('stays open when the server refuses the schedule', async () => {
  const f = open(task, false);
  await f.submit();
  expect(f.onSave).toHaveBeenCalledWith({ intervalSeconds: 3600 });
  expect(f.onClose).not.toHaveBeenCalled();
  expect(f.root.findAllByProps({ role: 'alert' })).toHaveLength(1);
});

it('starts from the schedule the task has', () => {
  expect(schedulePayload(scheduleOf({ intervalSeconds: null, clock }))).toEqual(
    { clock },
  );
  expect(
    schedulePayload(scheduleOf({ intervalSeconds: 5400, clock: null })),
  ).toEqual({ intervalSeconds: 5400 });
  expect(
    schedulePayload(scheduleOf({ intervalSeconds: null, clock: null })),
  ).toEqual({ intervalSeconds: null });
  const draft = scheduleOf({ intervalSeconds: 5400, clock: null });
  expect(schedulePayload({ ...draft, minutes: '0.5' })).toHaveProperty('error');
  expect(schedulePayload({ ...draft, minutes: '' })).toHaveProperty('error');
});

it('shows the schedule and the next run in the task list', () => {
  const row = (shown: Task) =>
    renderToStaticMarkup(<TaskRow task={shown} onClick={() => {}} />);
  const timed = { ...task, intervalSeconds: null, clock };
  expect(row(timed)).toContain(
    `Runs Mon and Wed at 08:00 (Pacific/Chatham) · 2 runs · Next run ${whenText(task.nextRunAt!)}`,
  );
  expect(row(task)).toContain('Repeats every 1 hr · 2 runs · Next run');
  expect(row({ ...task, intervalSeconds: 5400 })).toContain('every 90 min');
  expect(row({ ...task, intervalSeconds: 172_800 })).toContain('every 2 days');
  expect(row({ ...timed, status: 'paused', nextRunAt: null })).not.toContain(
    'Next run',
  );
});

it('offers to resume the schedule, and to run a task that waits for its first time', () => {
  const settings: Settings = {
    name: 'Dot',
    paused: false,
    researchAllowed: true,
    memoryAllowed: true,
  };
  const actions = (shown: Task) =>
    renderToStaticMarkup(
      <TaskActions
        task={shown}
        settings={settings}
        busy={false}
        onAction={() => {}}
        onSchedule={() => {}}
      />,
    );
  const timed = { ...task, intervalSeconds: null, clock };
  const waiting = actions({ ...timed, runCount: 0 });
  expect(waiting).toContain('Run now');
  expect(waiting).toContain('Pause schedule');
  expect(waiting).toContain('Edit schedule');
  expect(actions({ ...timed, status: 'paused' })).toContain('Resume schedule');
});
