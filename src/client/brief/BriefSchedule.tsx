// Whether and when the morning brief comes: a button in the head of the Inbox, and the form it opens.
import { useState, type FormEvent } from 'react';
import { Sun } from 'lucide-react';
import { clockText, type ClockSchedule } from '../../shared/clock-schedule';
import { api } from '../api';
import { ActionButton, useAttempt } from '../inbox/parts';
import {
  ClockFields,
  clockPayload,
  localTimeZone,
  newSchedule,
} from '../schedule/ScheduleFields';
import './brief.css';

export const BRIEF_FORM = 'brief-form';

export function BriefButton({
  clock,
  open,
  onToggle,
}: {
  clock: ClockSchedule | null;
  open: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      className="inbox-notify-button"
      aria-expanded={open}
      aria-controls={BRIEF_FORM}
      onClick={onToggle}
    >
      <Sun size={14} aria-hidden="true" />
      {clock ? `Brief ${clockText(clock, localTimeZone())}` : 'Morning brief'}
    </button>
  );
}

export function BriefForm({
  clock,
  onChanged,
  onClose,
}: {
  clock: ClockSchedule | null;
  /** After it was saved or switched off. */
  onChanged: () => Promise<void> | void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ClockSchedule>(() => {
    const { time, days, timeZone } = clock ?? newSchedule();
    return { time, days, timeZone };
  });
  const { error, attempt } = useAttempt();
  const payload = clockPayload(draft);
  const save = (next: ClockSchedule | null) =>
    attempt(async () => {
      await api('/brief', 'PUT', { clock: next });
      await onChanged();
      onClose();
    });
  return (
    <form
      id={BRIEF_FORM}
      className="approval-card sched-editor brief-form"
      aria-label="Morning brief"
      onSubmit={(event: FormEvent) => event.preventDefault()}
    >
      <p>
        One card with what your Dots finished, what needs you and what is
        planned for the day. FullDots writes it from its own records, without a
        model, so it costs nothing. On a day with nothing to say it does not
        come.
      </p>
      <ClockFields
        value={draft}
        onChange={(patch) => setDraft({ ...draft, ...patch })}
        runs="Comes"
        next="Next one"
      />
      <div className="approval-buttons">
        <button
          type="button"
          className="approval-btn is-secondary"
          onClick={onClose}
        >
          Cancel
        </button>
        {clock && (
          <ActionButton
            label="Turn off"
            busyLabel="Turning off…"
            onAction={save(null)}
          />
        )}
        <ActionButton
          tone="primary"
          label={clock ? 'Save' : 'Turn on'}
          busyLabel="Saving…"
          disabled={'error' in payload}
          onAction={save('clock' in payload ? payload.clock : null)}
        />
      </div>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
