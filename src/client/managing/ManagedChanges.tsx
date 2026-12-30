// What Dots changed in FullDots itself, each with a way back: all of it in Settings, one turn from a receipt.
import { useEffect, useState } from 'react';
import { CHANGES_KEPT_DAYS, type ManagedChange } from '../../shared/managing';
import { api } from '../api';
import { flowHash } from '../app-hash';
import { SideSheet } from '../side-sheet/SideSheet';
import { ChangeRows } from './ChangeRows';
import { MANAGE_TEXT } from './areas';
import '../take-back/take-back.css';
import './managing.css';

const when = (at: number) =>
  new Date(at).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  });

function Change({
  change,
  busy,
  onUndo,
}: {
  change: ManagedChange;
  busy: boolean;
  onUndo: (anyway: boolean) => void;
}) {
  const [asking, setAsking] = useState(false);
  const { text, dotName, rows, changedAt, undone, gone, canUndo, routineId } =
    change;
  const changedSince = change.changedSince && canUndo;
  const inUse = change.inUse && canUndo;
  return (
    <li>
      <span className="take-back-name">
        <strong>{text}</strong>
        <small>
          {dotName}, {when(changedAt)}
          {undone ? ' · Undone' : gone && ' · Deleted since then'}
          {changedSince
            ? ' · Changed since then'
            : inUse && ' · Used since then'}
        </small>
        <details className="managed-details">
          <summary>What was different</summary>
          <ChangeRows rows={rows} />
        </details>
        {asking && (
          <span className="take-back-ask" role="alert">
            {changedSince
              ? 'It was changed after this, or has finished.'
              : 'There are chats with it by now, and they go away too.'}{' '}
            {change.isNew
              ? MANAGE_TEXT[change.area].undoNew
              : 'Undo puts back how it was before, and what came after is lost.'}
          </span>
        )}
      </span>
      {(canUndo || routineId) && (
        <span className="take-back-actions">
          {routineId && !asking && (
            <a
              className="document-secondary"
              href={flowHash(routineId)}
              aria-label={`Open in Flows: ${text}`}
            >
              Open
            </a>
          )}
          {asking && (
            <button
              type="button"
              className="document-secondary"
              onClick={() => setAsking(false)}
            >
              Leave it
            </button>
          )}
          {canUndo && (
            <button
              type="button"
              className="document-secondary"
              disabled={busy}
              aria-label={`Undo${asking ? ' anyway' : ''}: ${text}`}
              onClick={() => {
                if ((changedSince || inUse) && !asking) {
                  setAsking(true);
                  return;
                }
                setAsking(false);
                onUndo(asking);
              }}
            >
              Undo{asking && ' anyway'}
            </button>
          )}
        </span>
      )}
    </li>
  );
}

/** Of one turn, or of all. */
export function ManagedChanges({ turnId }: { turnId?: string }) {
  const [changes, setChanges] = useState<ManagedChange[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = `/managed-changes${turnId ? `?turn=${encodeURIComponent(turnId)}` : ''}`;

  useEffect(() => {
    let current = true;
    api<{ changes: ManagedChange[] }>(path).then(
      (answer) => current && setChanges(answer.changes),
      () => current && setError('Could not load what your Dots changed.'),
    );
    return () => {
      current = false;
    };
  }, [path]);

  const undo = async (id: string, anyway: boolean) => {
    setBusy(true);
    setError('');
    try {
      await api(`/managed-changes/${id}/undo`, 'POST', { anyway });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not undo that.');
    }
    // Undoing one thing can make another one "changed since".
    await api<{ changes: ManagedChange[] }>(path).then(
      (answer) => setChanges(answer.changes),
      () => {},
    );
    setBusy(false);
  };

  return (
    <>
      {error && (
        <p className="sheet-error" role="alert">
          {error}
        </p>
      )}
      {changes?.length === 0 && (
        <p className="sheet-hint">
          Nothing in the last {CHANGES_KEPT_DAYS} days. Ask a Dot to change its
          routines, your other Dots or your connectors, and it shows up here.
          You approve every change first, unless the Dot has Full access. To
          keep a Dot from this, open its settings and look under Other Dots.
        </p>
      )}
      {!!changes?.length && (
        <ul className="take-back-list">
          {changes.map((change) => (
            <Change
              key={change.id}
              change={change}
              busy={busy}
              onUndo={(anyway) => void undo(change.id, anyway)}
            />
          ))}
        </ul>
      )}
    </>
  );
}

/** The panel behind "Undo" under a reply. */
export function ManagedChangesSheet({
  turnId,
  onClose,
}: {
  turnId: string;
  onClose: () => void;
}) {
  return (
    <SideSheet title="Changed in FullDots" onClose={onClose}>
      <p className="sheet-hint">
        What this turn changed. Undo puts it back as it was.
      </p>
      <ManagedChanges turnId={turnId} />
    </SideSheet>
  );
}
