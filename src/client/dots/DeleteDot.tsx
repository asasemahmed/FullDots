// The owner deletes a Dot. It says what goes along, and until when all of it can come back.
import { useEffect, useRef, useState } from 'react';
import {
  belongingsText,
  goesAt,
  staysText,
  type DotBelongings,
} from '../../shared/deleted-dots';
import type { Dot } from '../../shared/types';
import { api } from '../api';
import { Mascot, dotLook } from '../Mascot';
import { useModalDialog } from '../useModalDialog';
import '../room/room.css';
import './dots.css';

const list = new Intl.ListFormat('en', { type: 'conjunction' });
const day = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });

export function DeleteDot({
  dot,
  onDeleted,
  onClose,
}: {
  dot: Dot;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const [had, setHad] = useState<DotBelongings>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useRef<HTMLDivElement>(null);
  const modal = useModalDialog(dialog, { onClose, initialFocus: 'first' });
  useEffect(() => {
    let current = true;
    api<DotBelongings>(`/dots/${dot.id}/belongings`).then(
      (answer) => current && setHad(answer),
      (e: unknown) =>
        current &&
        setError(
          e instanceof Error
            ? e.message
            : 'Could not look up what goes with it.',
        ),
    );
    return () => {
      current = false;
    };
  }, [dot.id]);
  const remove = async () => {
    setBusy(true);
    setError('');
    try {
      await api(`/dots/${dot.id}`, 'DELETE');
      onDeleted();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete it.');
      setBusy(false);
    }
  };
  const along = had && belongingsText(had);
  return (
    <div
      className="fd-add-dot-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        ref={dialog}
        className="fd-add-dot delete-dot"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-dot-title"
        aria-describedby="delete-dot-text"
        tabIndex={-1}
        onKeyDown={modal.onKeyDown}
      >
        <Mascot
          identity={dot.id}
          {...dotLook(dot)}
          name={dot.name}
          state="idle"
          decorative
        />
        <h2 id="delete-dot-title">Delete {dot.name}?</h2>
        <div id="delete-dot-text" aria-live="polite">
          {had && (
            <>
              {had.working && <p>It is working now, and that stops.</p>}
              {along && (
                <p>
                  Its {along}{' '}
                  {had.chats + had.routines + had.triggers === 1
                    ? 'goes'
                    : 'go'}{' '}
                  with it.
                </p>
              )}
              {had.leads.length > 0 && (
                <p>
                  It leads {list.format(had.leads)}, which will be archived.
                </p>
              )}
              {had.channels.length > 0 && (
                <p>It no longer answers in {list.format(had.channels)}.</p>
              )}
            </>
          )}
          <p>
            You can bring it back until {day(goesAt(Date.now()))}, in Settings
            under Deleted Dots. Then it goes for good.{' '}
            {staysText(!!had?.computer)}
          </p>
        </div>
        {error && (
          <p className="role-author-error" role="alert">
            {error}
          </p>
        )}
        <div className="fd-add-dot-actions">
          <button type="button" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="primary is-danger"
            disabled={busy || (!had && !error)}
            onClick={() => void remove()}
          >
            Delete
          </button>
        </div>
      </div>
    </div>
  );
}
