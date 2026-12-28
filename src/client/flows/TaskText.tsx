// What a task does, in words the owner can change. A text that a Dot wrote says so until its owner has read it.
import { useId, useState } from 'react';
import { MailWarning } from 'lucide-react';
import { sourcesText } from '../../shared/outside-text';
import { isRoutineKind } from '../../shared/routine';
import type { ListedTask } from '../../shared/types';

export function TaskText({
  task,
  madeBy,
  busy,
  change,
}: {
  task: ListedTask;
  /** The Dot that made it. */
  madeBy?: string;
  busy: boolean;
  change: (path: string, method: string, body?: unknown) => Promise<boolean>;
}) {
  const [text, setText] = useState<string>();
  const field = useId();
  if (text !== undefined)
    return (
      <form
        className="task-text-form"
        onSubmit={async (event) => {
          event.preventDefault();
          if (await change('prompt', 'PUT', { prompt: text }))
            setText(undefined);
        }}
      >
        <label htmlFor={field}>What to do in each run</label>
        <textarea
          id={field}
          autoFocus
          rows={5}
          minLength={3}
          maxLength={4000}
          required
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
        <div className="task-controls">
          <button type="submit" disabled={busy || text.trim() === task.prompt}>
            Save text
          </button>
          <button
            type="button"
            className="quiet-button"
            onClick={() => setText(undefined)}
          >
            Cancel
          </button>
        </div>
      </form>
    );
  const who = madeBy ?? 'A Dot';
  const keep = (
    <button
      type="button"
      disabled={busy}
      onClick={() => void change('confirm', 'POST')}
    >
      I have read it, keep it
    </button>
  );
  return (
    <>
      <h3>{task.prompt}</h3>
      {isRoutineKind(task.kind) && (
        <p className="task-text-about">
          {task.wroteAfter ? (
            <span>{who} wrote this text.</span>
          ) : (
            madeBy && <span>Made by {madeBy}.</span>
          )}
          <button
            type="button"
            className="link-button"
            onClick={() => setText(task.prompt)}
          >
            Edit text
          </button>
          {task.wroteAfter?.length === 0 && keep}
        </p>
      )}
      {!!task.wroteAfter?.length && (
        <div className="task-text-note" role="note">
          <strong>
            <MailWarning size={14} aria-hidden="true" />
            Read this text once
          </strong>
          <p>
            {who} had read text from {sourcesText(task.wroteAfter)} before. Such
            text can try to steer a Dot. Until you have read what this task
            does, FullDots does not count an email address or a link in it as
            yours.
          </p>
          {keep}
        </div>
      )}
    </>
  );
}
