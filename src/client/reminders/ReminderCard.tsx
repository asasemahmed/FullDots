// A reminder whose time has come: done, or later.
import { useState } from 'react';
import { AlarmClock, Check, MessageSquare } from 'lucide-react';
import { tomorrowMorning, type Reminder } from '../../shared/reminders';
import { ActionButton } from '../inbox/parts';
import { browserTimeZone } from '../time-zone';
import { ReminderForm, whenText, type ReminderActions } from './ReminderForm';
import './reminders.css';

const HOUR_MS = 3_600_000;

export function ReminderCard({
  reminder: { id, text, at, threadId },
  dotName,
  actions,
  onOpenThread,
}: {
  reminder: Reminder;
  /** The Dot that set it; undefined when the owner did. */
  dotName?: string;
  actions: ReminderActions;
  onOpenThread: (threadId: string) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const [error, setError] = useState('');
  const run = (action: () => Promise<void>) => async () => {
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not do that.');
    }
  };
  const later = (time: () => number) =>
    run(() => actions.change(id, { at: time() }));

  return (
    <li className="approval-card inbox-card is-reminder">
      <p className="reminder-when">
        <AlarmClock size={15} aria-hidden="true" />
        <time dateTime={new Date(at).toISOString()}>{whenText(at)}</time>
        <span>{dotName ? `set by ${dotName}` : 'set by you'}</span>
      </p>
      {choosing ? (
        <ReminderForm
          text={text}
          onSave={(patch) => actions.change(id, patch)}
          onClose={() => setChoosing(false)}
        />
      ) : (
        <>
          <p className="reminder-text">{text}</p>
          <div className="approval-footer">
            <div className="approval-footer-start">
              {threadId && (
                <button
                  type="button"
                  className="approval-link has-icon"
                  onClick={() => onOpenThread(threadId)}
                >
                  <MessageSquare size={13} aria-hidden="true" />
                  Open conversation
                </button>
              )}
            </div>
            <div className="approval-buttons reminder-buttons">
              <ActionButton
                label="In an hour"
                busyLabel="Moving…"
                onAction={later(() => Date.now() + HOUR_MS)}
              />
              <ActionButton
                label="Tomorrow at 9"
                busyLabel="Moving…"
                onAction={later(() =>
                  tomorrowMorning(Date.now(), browserTimeZone()),
                )}
              />
              <button
                type="button"
                className="approval-btn is-secondary"
                onClick={() => setChoosing(true)}
              >
                Another time…
              </button>
              <ActionButton
                tone="primary"
                label="Done"
                busyLabel="Saving…"
                icon={<Check size={14} aria-hidden="true" />}
                onAction={run(() => actions.remove(id))}
              />
            </div>
          </div>
        </>
      )}
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
