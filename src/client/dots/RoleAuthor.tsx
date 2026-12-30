// Under the role of a Dot: who wrote it, while that was not its owner.
import { useState } from 'react';
import { thatCount } from '../../shared/outside-text';
import type { Dot } from '../../shared/types';
import { api } from '../api';
import { ReadOnce } from '../managing/ReadOnce';
import './dots.css';

export function RoleAuthor({
  dot,
  dots,
}: {
  dot: Dot;
  dots: readonly Pick<Dot, 'id' | 'name'>[];
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { roleBy } = dot;
  if (!dot.wroteAfter) return null;
  const wroteAfter = thatCount(dot.wroteAfter, !!dot.fullAccess);
  const who = dots.find(({ id }) => id === roleBy)?.name ?? 'A Dot';
  const keep = (
    <button
      type="button"
      className="document-secondary"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        setError('');
        api(`/dots/${dot.id}/confirm-role`, 'POST', {}).then(
          () => setBusy(false),
          (e: unknown) => {
            setBusy(false);
            setError(e instanceof Error ? e.message : 'Could not save that.');
          },
        );
      }}
    >
      I have read it, keep it
    </button>
  );
  return (
    <>
      {wroteAfter.length ? (
        <ReadOnce who={who} does="what this Dot does" sources={wroteAfter}>
          {keep}
        </ReadOnce>
      ) : (
        <p className="role-author">
          <span>
            {roleBy === dot.id
              ? `${who} wrote its role itself.`
              : `${who} wrote this role.`}
          </span>
          {keep}
        </p>
      )}
      {error && (
        <p className="role-author-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}
