// The two fields of a reminder: what, and when. For a new one, a change, and "another time".
import { useId, useState, type FormEvent } from 'react';
import { AlarmClockPlus, LoaderCircle } from 'lucide-react';
import { instantOfWallTime, wallTime } from '../../shared/clock-schedule';
import { REMINDER_TEXT_MAX, tomorrowMorning } from '../../shared/reminders';
import { browserTimeZone } from '../time-zone';
import './reminders.css';

export interface ReminderActions {
  add: (reminder: { text: string; at: number }) => Promise<void>;
  change: (id: string, patch: { text?: string; at?: number }) => Promise<void>;
  remove: (id: string) => Promise<void>;
}

/** "Fri 8 Jan, 09:00", with the year when it is not this one. */
export function whenText(at: number, now = Date.now()): string {
  const otherYear = new Date(at).getFullYear() !== new Date(now).getFullYear();
  return new Date(at).toLocaleString(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    ...(otherYear ? { year: 'numeric' as const } : {}),
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function ReminderForm({
  text: startText = '',
  at: startAt,
  label = 'Remind me',
  onSave,
  onClose,
}: {
  text?: string;
  /** Tomorrow morning when it is not given. */
  at?: number;
  /** What the button says. */
  label?: string;
  onSave: (reminder: { text: string; at: number }) => Promise<void>;
  onClose: () => void;
}) {
  const zone = browserTimeZone();
  const [text, setText] = useState(startText);
  const [time, setTime] = useState(() =>
    wallTime(startAt ?? tomorrowMorning(Date.now(), zone), zone),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const field = useId();

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const at = instantOfWallTime(time, zone);
    if (!text.trim() || at === undefined) {
      setError('Write what to remind you of, and choose a day and time.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await onSave({ text: text.trim(), at });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that.');
      setBusy(false);
    }
  };

  return (
    <form
      className="reminder-form"
      onSubmit={(event) => void save(event)}
      aria-busy={busy}
    >
      <label htmlFor={`${field}-text`}>Remind me to</label>
      <input
        id={`${field}-text`}
        type="text"
        value={text}
        maxLength={REMINDER_TEXT_MAX}
        disabled={busy}
        autoFocus
        placeholder="Send the quote to Daniel"
        onChange={(event) => setText(event.target.value)}
      />
      <label htmlFor={`${field}-time`}>Day and time</label>
      <input
        id={`${field}-time`}
        type="datetime-local"
        value={time}
        disabled={busy}
        onChange={(event) => setTime(event.target.value)}
      />
      <div className="approval-buttons">
        <button
          type="button"
          className="approval-btn is-secondary"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="approval-btn is-primary"
          disabled={busy}
        >
          {busy ? (
            <LoaderCircle
              size={14}
              className="approval-spin"
              aria-hidden="true"
            />
          ) : (
            <AlarmClockPlus size={14} aria-hidden="true" />
          )}
          {busy ? 'Saving…' : label}
        </button>
      </div>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}
