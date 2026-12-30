// A Dot that is there for one job: until when, and at its end the choice to keep it or delete it.
import { useState } from 'react';
import type { Dot } from '../../shared/types';
import { api } from '../api';
import './dots.css';

const day = (at: number) =>
  new Date(at).toLocaleDateString([], { month: 'long', day: 'numeric' });

export function TemporaryNote({
  dot,
  onDelete,
  onChanged,
}: {
  dot: Pick<Dot, 'id' | 'name' | 'temporary'>;
  onDelete?: () => void;
  onChanged?: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { temporary } = dot;
  if (!temporary) return null;
  const { endsAt, endedAt, tokens } = temporary;
  const allowed = `${tokens.toLocaleString()} tokens`;
  return (
    <div className="temporary-note" role={endedAt ? 'status' : undefined}>
      <p>
        {endedAt
          ? `${dot.name} was here for one job. ${endedAt < endsAt ? `It has used its ${allowed}` : 'Its days are over'}, so it is paused.`
          : `Here for one job: until ${day(endsAt)}, or until it has used ${allowed}. Then it is paused.`}
      </p>
      <button
        type="button"
        className="document-secondary"
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError('');
          api(`/dots/${dot.id}/keep`, 'POST', {})
            .then(() => onChanged?.())
            .catch((e: unknown) =>
              setError(e instanceof Error ? e.message : 'Could not save that.'),
            )
            .finally(() => setBusy(false));
        }}
      >
        Keep it for good
      </button>
      {endedAt && onDelete && (
        <button
          type="button"
          className="document-secondary"
          disabled={busy}
          onClick={onDelete}
        >
          Delete it
        </button>
      )}
      {error && (
        <p className="role-author-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
