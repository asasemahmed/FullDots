// The panel behind "Take it back": what one turn changed in the Spaces, each with a way back.
import { useEffect, useState } from 'react';
import type {
  SpaceChange,
  TakeBackRequest,
  TurnChanges,
} from '../../shared/take-back';
import { api } from '../api';
import { SideSheet } from '../side-sheet/SideSheet';
import './take-back.css';

/** What goes away with something that somebody changed after the turn. */
function consequence({ created, takenBack }: SpaceChange): string {
  if (takenBack) return 'Bringing it back replaces what is there now.';
  return created
    ? 'Taking it back removes it, with those changes.'
    : 'Taking it back puts the older version in place of those changes.';
}

function ChangeRow({
  change,
  busy,
  onMove,
}: {
  change: SpaceChange;
  busy: boolean;
  onMove: (request: TakeBackRequest) => void;
}) {
  const [asking, setAsking] = useState(false);
  const { kind, id, name, space, created, takenBack, changedSince } = change;
  const verb = takenBack ? 'Bring back' : 'Take back';
  return (
    <li>
      <span className="take-back-name">
        <strong>{name}</strong>
        <small>
          {created ? `New ${kind}` : `Changed ${kind}`} in {space}
          {takenBack && ' · Taken back'}
          {changedSince && ' · Changed since then'}
        </small>
        {asking && (
          <span className="take-back-ask" role="alert">
            It was changed after this turn. {consequence(change)}
          </span>
        )}
      </span>
      <span className="take-back-actions">
        {asking && (
          <button
            type="button"
            className="document-secondary"
            onClick={() => setAsking(false)}
          >
            Leave it
          </button>
        )}
        <button
          type="button"
          className="document-secondary"
          disabled={busy}
          aria-label={`${verb}${asking ? ' anyway' : ''}: ${name}`}
          onClick={() => {
            if (changedSince && !asking) {
              setAsking(true);
              return;
            }
            setAsking(false);
            onMove({ back: !takenBack, ids: [id], anyway: asking });
          }}
        >
          {verb}
          {asking && ' anyway'}
        </button>
      </span>
    </li>
  );
}

export function TakeBack({
  turnId,
  onMoved,
  onClose,
}: {
  turnId: string;
  onMoved: (changes: SpaceChange[]) => void;
  onClose: () => void;
}) {
  const [turn, setTurn] = useState<TurnChanges>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = `/turns/${encodeURIComponent(turnId)}/changes`;

  useEffect(() => {
    let current = true;
    api<TurnChanges>(path).then(
      (answer) => current && setTurn(answer),
      () => current && setError('Could not load what this turn changed.'),
    );
    return () => {
      current = false;
    };
  }, [path]);

  const move = async (request: TakeBackRequest) => {
    setBusy(true);
    setError('');
    try {
      const answer = await api<TurnChanges>(path, 'POST', request);
      setTurn(answer);
      onMoved(answer.changes);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not do that.');
    }
    setBusy(false);
  };

  const { changes = [], stays = [] } = turn ?? {};
  // The big button leaves out what somebody changed since: that is asked about one by one.
  const ready = changes.filter(({ changedSince }) => !changedSince);
  const there = ready.filter(({ takenBack }) => !takenBack);
  const all = there.length ? there : ready;
  const count = `${all.length === changes.length ? 'all ' : ''}${all.length}`;
  return (
    <SideSheet title="Take it back" onClose={onClose}>
      <p className="sheet-hint">
        What this turn changed in your Spaces. Take it back, and it is as it was
        before. You can bring it back the same way.
      </p>
      {error && (
        <p className="sheet-error" role="alert">
          {error}
        </p>
      )}
      {all.length > 1 && (
        <button
          type="button"
          className="document-primary"
          disabled={busy}
          onClick={() => void move({ back: there.length > 0 })}
        >
          {there.length ? `Take ${count} back` : `Bring ${count} back`}
        </button>
      )}
      {changes.length > 0 && (
        <ul className="take-back-list">
          {changes.map((change) => (
            <ChangeRow
              key={change.id}
              change={change}
              busy={busy}
              onMove={(request) => void move(request)}
            />
          ))}
        </ul>
      )}
      {turn && !changes.length && (
        <p className="sheet-hint">There is nothing left to take back.</p>
      )}
      {stays.length > 0 && (
        <section className="take-back-stays">
          <h4>Stays as it is</h4>
          <p className="sheet-hint">
            This is not in your Spaces, so it cannot be taken back here.
          </p>
          <ul>
            {stays.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ul>
        </section>
      )}
    </SideSheet>
  );
}
