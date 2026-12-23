// How often a task runs: after an interval, or at a time of day on chosen days. Shared by the
// schedule dialog and the editor in the task list.
import { useId } from 'react';
import {
  WEEKDAYS,
  clockText,
  isClockTime,
  nextClockRun,
  type ClockSchedule,
  type Weekday,
} from '../../shared/clock-schedule';
import type { Task } from '../../shared/types';
import './schedule.css';

const PRESETS = [
  ['60', 'Every minute (testing)'],
  ['3600', 'Every hour'],
  ['86400', 'Every day'],
  ['604800', 'Every week'],
] as const;

export interface ScheduleDraft {
  /** Seconds of a preset interval, or one of the other choices. */
  repeat: (typeof PRESETS)[number][0] | 'minutes' | 'clock' | 'none';
  minutes: string;
  time: string;
  days: Weekday[];
  timeZone: string;
}

export const localTimeZone = () =>
  Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const newSchedule = (): ScheduleDraft => ({
  repeat: '86400',
  minutes: '30',
  time: '08:00',
  days: [1, 2, 3, 4, 5],
  timeZone: localTimeZone(),
});

export function scheduleOf(
  task: Pick<Task, 'intervalSeconds' | 'clock'>,
): ScheduleDraft {
  const draft = newSchedule();
  if (task.clock) return { ...draft, ...task.clock, repeat: 'clock' };
  if (!task.intervalSeconds) return { ...draft, repeat: 'none' };
  const preset = PRESETS.find(
    ([value]) => Number(value) === task.intervalSeconds,
  );
  return preset
    ? { ...draft, repeat: preset[0] }
    : {
        ...draft,
        repeat: 'minutes',
        minutes: String(task.intervalSeconds / 60),
      };
}

/** What the server is sent, or why this draft cannot be saved. */
export function schedulePayload(
  draft: ScheduleDraft,
):
  | { intervalSeconds: number | null }
  | { clock: ClockSchedule }
  | { error: string } {
  if (draft.repeat === 'none') return { intervalSeconds: null };
  if (draft.repeat === 'clock') {
    if (!isClockTime(draft.time)) return { error: 'Enter a time of day.' };
    if (!draft.days.length) return { error: 'Choose at least one day.' };
    const { time, days, timeZone } = draft;
    return { clock: { time, days, timeZone } };
  }
  const seconds =
    draft.repeat === 'minutes'
      ? Math.round(Number(draft.minutes) * 60)
      : Number(draft.repeat);
  return seconds >= 60 && seconds <= 31_536_000
    ? { intervalSeconds: seconds }
    : { error: 'Enter at least 1 minute and at most one year.' };
}

/** A date and time as the owner reads it, in the time zone of this device. */
export const whenText = (instant: number) =>
  new Date(instant).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

function timeZones(current: string): string[] {
  const known =
    typeof Intl.supportedValuesOf === 'function'
      ? Intl.supportedValuesOf('timeZone')
      : [];
  return [...new Set([localTimeZone(), current, 'UTC', ...known])];
}

export function ScheduleFields({
  value,
  onChange,
  label,
  allowNone = false,
}: {
  value: ScheduleDraft;
  onChange: (value: ScheduleDraft) => void;
  label: string;
  /** Offers "Does not repeat", for a task that already ran. */
  allowNone?: boolean;
}) {
  const id = useId();
  const set = (patch: Partial<ScheduleDraft>) =>
    onChange({ ...value, ...patch });
  const payload = schedulePayload(value);
  return (
    <div className="sched">
      <label className="field-label" htmlFor={`${id}-repeat`}>
        {label}
      </label>
      <select
        id={`${id}-repeat`}
        className="dlg-input dlg-select"
        value={value.repeat}
        onChange={(event) =>
          set({ repeat: event.target.value as ScheduleDraft['repeat'] })
        }
      >
        {allowNone && <option value="none">Does not repeat</option>}
        {PRESETS.map(([seconds, text]) => (
          <option key={seconds} value={seconds}>
            {text}
          </option>
        ))}
        <option value="minutes">Every … minutes</option>
        <option value="clock">At a time of day</option>
      </select>
      {value.repeat === 'minutes' && (
        <>
          <label className="field-label" htmlFor={`${id}-minutes`}>
            Minutes between runs
          </label>
          <input
            id={`${id}-minutes`}
            className="dlg-input"
            type="number"
            min={1}
            max={525_600}
            step="any"
            inputMode="decimal"
            required
            value={value.minutes}
            onChange={(event) => set({ minutes: event.target.value })}
          />
        </>
      )}
      {value.repeat === 'clock' && (
        <>
          <div className="sched-row">
            <div>
              <label className="field-label" htmlFor={`${id}-time`}>
                Time
              </label>
              <input
                id={`${id}-time`}
                className="dlg-input"
                type="time"
                required
                value={value.time}
                onChange={(event) => set({ time: event.target.value })}
              />
            </div>
            <div>
              <label className="field-label" htmlFor={`${id}-zone`}>
                Time zone
              </label>
              <select
                id={`${id}-zone`}
                className="dlg-input dlg-select"
                value={value.timeZone}
                onChange={(event) => set({ timeZone: event.target.value })}
              >
                {timeZones(value.timeZone).map((zone) => (
                  <option key={zone} value={zone}>
                    {zone.replaceAll('_', ' ')}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <fieldset className="sched-days">
            <legend className="field-label">Days</legend>
            {WEEKDAYS.map(({ day, short, long }) => (
              <label key={day} data-checked={value.days.includes(day)}>
                <input
                  type="checkbox"
                  aria-label={long}
                  checked={value.days.includes(day)}
                  onChange={(event) =>
                    set({
                      days: WEEKDAYS.map((item) => item.day).filter((item) =>
                        item === day
                          ? event.target.checked
                          : value.days.includes(item),
                      ),
                    })
                  }
                />
                <span aria-hidden="true">{short}</span>
              </label>
            ))}
          </fieldset>
          <p className="dlg-hint" role="status">
            {'clock' in payload
              ? `Runs ${clockText(payload.clock, localTimeZone())}. Next run: ${whenText(nextClockRun(payload.clock, Date.now()))}.`
              : 'error' in payload
                ? payload.error
                : ''}
          </p>
        </>
      )}
    </div>
  );
}
