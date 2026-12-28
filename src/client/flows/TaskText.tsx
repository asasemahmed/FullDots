// What a task does, in words the owner can change. A text that a Dot wrote says so until its owner has read it.
import { useId, useState } from 'react';
import { isRoutineKind } from '../../shared/routine';
import type { ListedTask } from '../../shared/types';
import { ReadOnce } from '../managing/ReadOnce';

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
        <ReadOnce
          who={who}
          does="what this task does"
          sources={task.wroteAfter}
        >
          {keep}
        </ReadOnce>
      )}
    </>
  );
}
