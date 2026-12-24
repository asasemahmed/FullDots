import { useState, type FormEvent } from 'react';
import type { Task } from '../../shared/types';
import { SCHEDULE_KINDS } from './kinds';
import {
  ScheduleFields,
  scheduleOf,
  schedulePayload,
  type ScheduleDraft,
} from './ScheduleFields';

/** Changes when a task runs, below its details in the task list. */
export function ScheduleEditor({
  task,
  onSave,
  onClose,
}: {
  task: Task;
  /** Resolves false when the server refused the change. */
  onSave: (schedule: object) => Promise<boolean>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<ScheduleDraft>(() => scheduleOf(task));
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const payload = schedulePayload(draft);
    if ('error' in payload) return setError(payload.error);
    setError('');
    setSaving(true);
    const saved = await onSave(payload);
    setSaving(false);
    if (saved) onClose();
    else setError('Could not save the schedule. Try again.');
  };
  return (
    <form
      className="sched-editor"
      aria-label="Edit schedule"
      onSubmit={(event) => void submit(event)}
    >
      <ScheduleFields
        value={draft}
        onChange={setDraft}
        label={
          task.kind === 'goal' || task.kind === 'check'
            ? SCHEDULE_KINDS[task.kind].repeat
            : 'Repeat'
        }
        allowNone={task.kind !== 'goal' && task.kind !== 'check'}
      />
      {error && (
        <p className="chat-error" role="alert">
          {error}
        </p>
      )}
      <div className="sched-actions">
        <button type="submit" disabled={saving}>
          Save schedule
        </button>
        <button type="button" className="quiet-button" onClick={onClose}>
          Close
        </button>
      </div>
    </form>
  );
}
