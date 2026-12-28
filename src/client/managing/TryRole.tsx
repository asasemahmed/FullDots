// "Try it first": the role of a new Dot does one small job, and the owner reads the answer before they agree.
import { LoaderCircle, Play } from 'lucide-react';
import { useId, useState } from 'react';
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
  const [open, setOpen] = useState(false);
  const [job, setJob] = useState(role.job);
  const [asked, setAsked] = useState<Approval['tries']>();
  const [error, setError] = useState('');
  const field = useId();
  const known = (tries: Approval['tries']) =>
    tries?.find(({ id }) => id === role.id);
  // The card is loaded again when the answer is there; until then the one from the button counts.
  const loaded = known(approval.tries);
  const begun = known(asked);
  const result =
    begun && begun.startedAt > (loaded?.startedAt ?? 0) ? begun : loaded;
  const running = result?.status === 'running';
  const run = async () => {
    setError('');
    try {
      const { tries } = await api<Approval>(
        `/approvals/${approval.id}/tries`,
        'POST',
        { id: role.id, job },
      );
      setAsked(tries);
    } catch (e) {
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
        id={field}
        rows={2}
        maxLength={1000}
        value={job}
        disabled={running}
        placeholder="For example: What did people write about us this week?"
        onChange={(event) => setJob(event.target.value)}
      />
      <div className="try-role-start">
        <button
          type="button"
          className="approval-btn is-secondary"
          disabled={running || job.trim().length < 3}
          onClick={() => void run()}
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
        <span>It can search the web at most. Nothing is saved or sent.</span>
      </div>
      <div role="status">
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
