// "Try it first": the role of a new Dot does one small job, and the owner reads the answer before they agree.
import { LoaderCircle, Play } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import type { TryableRole } from '../../shared/managing';
import type { Approval } from '../../shared/types';
import { api } from '../api';
import { Markdown } from '../Markdown';

export function TryRole({
  approval,
  role,
}: {
  approval: Pick<Approval, 'id' | 'tries'>;
  role: TryableRole;
}) {
  const known = (tries: Approval['tries']) =>
    tries?.find(({ id }) => id === role.id);
  const [open, setOpen] = useState(false);
  /** What the owner writes; until then the field follows the last try. */
  const [typed, setTyped] = useState<string>();
  const [asked, setAsked] = useState<Approval['tries']>();
  const [error, setError] = useState('');
  const field = useId();
  // The card is loaded again when the answer is there; until then the one from the button counts.
  const loaded = known(approval.tries);
  const begun = known(asked);
  const newer =
    !!begun &&
    (begun.startedAt > (loaded?.startedAt ?? 0) ||
      (begun.startedAt === loaded?.startedAt && begun.status !== 'running'));
  const result = newer ? begun : loaded;
  const running = result?.status === 'running';
  // The answer stands under the job it is for, also after a reload or a try on the other card.
  const job = typed ?? result?.job ?? role.job;
  // "Stop" goes away with the try: the owner goes on in the field.
  const box = useRef<HTMLTextAreaElement>(null);
  const stopping = useRef(false);
  useEffect(() => {
    if (running || !stopping.current) return;
    stopping.current = false;
    box.current?.focus();
  }, [running]);
  const send = async (method: 'POST' | 'DELETE', body?: object) => {
    setError('');
    try {
      const { tries } = await api<Approval>(
        `/approvals/${approval.id}/tries`,
        method,
        body,
      );
      setAsked(tries);
      setTyped(undefined);
    } catch (e) {
      stopping.current = false;
      setError(e instanceof Error ? e.message : 'It could not be tried.');
    }
  };
  if (!open && !result)
    return (
      <button
        type="button"
        className="approval-btn is-secondary try-role-open"
        onClick={() => setOpen(true)}
      >
        <Play size={13} aria-hidden="true" />
        Try it first
      </button>
    );
  return (
    <div className="try-role" aria-busy={running}>
      <label htmlFor={field}>A small job for {role.name}</label>
      <textarea
        ref={box}
        id={field}
        rows={2}
        maxLength={1000}
        value={job}
        disabled={running}
        placeholder="For example: What did people write about us this week?"
        onChange={(event) => setTyped(event.target.value)}
      />
      <div className="try-role-start">
        <button
          type="button"
          className="approval-btn is-secondary"
          disabled={running || job.trim().length < 3}
          onClick={() => void send('POST', { id: role.id, job })}
        >
          {running && (
            <LoaderCircle
              size={14}
              className="approval-spin"
              aria-hidden="true"
            />
          )}
          {running ? 'Working on it…' : result ? 'Try again' : 'Try it'}
        </button>
        {running && (
          <button
            type="button"
            className="approval-link"
            onClick={() => {
              stopping.current = true;
              void send('DELETE');
            }}
          >
            Stop
          </button>
        )}
        <span>It can search the web at most. Nothing is saved or sent.</span>
      </div>
      <div role="status">
        {result?.status === 'stopped' && 'Stopped. You can change the job.'}
        {result?.status === 'done' && (
          <div className="try-role-answer">
            <Markdown content={result.text} />
          </div>
        )}
      </div>
      {(error || result?.status === 'failed') && (
        <p className="approval-error" role="alert">
          {error || result?.text}
        </p>
      )}
    </div>
  );
}
