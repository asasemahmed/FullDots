// One line above the Inbox with the reminders still to come; it opens to change or delete them.
import { useId, useState } from 'react';
import { AlarmClock, ChevronRight, Pencil, Plus, Trash2 } from 'lucide-react';
import type { Reminder } from '../../shared/reminders';
import { ReminderForm, whenText, type ReminderActions } from './ReminderForm';
import './reminders.css';

const NEW = 'new';

export function ComingReminders({
  reminders,
  actions,
}: {
  reminders: Reminder[];
  actions: ReminderActions;
}) {
  const [open, setOpen] = useState(false);
  /** The reminder in the form: an id, or a new one. */
  const [editing, setEditing] = useState<string>();
  const [error, setError] = useState('');
  const list = useId();
  const close = () => setEditing(undefined);
  const [next] = reminders;

  const remove = async (id: string) => {
    setError('');
    try {
      await actions.remove(id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete that.');
    }
  };

  return (
    <section className="approval-card reminders-coming" aria-label="Coming up">
      <div className="reminders-line">
        {next ? (
          <button
            type="button"
            className="reminders-toggle"
            aria-expanded={open}
            aria-controls={list}
            onClick={() => setOpen(!open)}
          >
            <ChevronRight size={15} aria-hidden="true" />
            <span>
              {reminders.length === 1
                ? '1 reminder coming'
                : `${reminders.length} reminders coming`}
            </span>
            <span className="reminders-next">next {whenText(next.at)}</span>
          </button>
        ) : (
          <p className="reminders-none">
            <AlarmClock size={15} aria-hidden="true" />
            No reminders coming. Ask a Dot to remind you, or write one.
          </p>
        )}
        <button
          type="button"
          className="approval-link has-icon"
          disabled={editing === NEW}
          onClick={() => setEditing(NEW)}
        >
          <Plus size={14} aria-hidden="true" />
          New reminder
        </button>
      </div>
      {editing === NEW && <ReminderForm onSave={actions.add} onClose={close} />}
      <ul id={list} className="reminders-list" hidden={!open || !next}>
        {reminders.map(({ id, text, at }) => (
          <li key={id}>
            {editing === id ? (
              <ReminderForm
                text={text}
                at={at}
                onSave={(patch) => actions.change(id, patch)}
                onClose={close}
              />
            ) : (
              <>
                <time dateTime={new Date(at).toISOString()}>
                  {whenText(at)}
                </time>
                <span className="reminders-text">{text}</span>
                <button
                  type="button"
                  className="approval-link"
                  aria-label={`Change: ${text}`}
                  title="Change"
                  onClick={() => setEditing(id)}
                >
                  <Pencil size={14} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="approval-link"
                  aria-label={`Delete: ${text}`}
                  title="Delete"
                  onClick={() => void remove(id)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
