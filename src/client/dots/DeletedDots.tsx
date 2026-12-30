// Settings → Deleted Dots: what can still come back, and for how long.
import { useEffect, useRef, useState } from 'react';
import {
  DELETED_KEPT_DAYS,
  goesAt,
  type DeletedDot,
} from '../../shared/deleted-dots';
import { guide } from '../../shared/links';
import { api } from '../api';
import { Mascot, dotLook } from '../Mascot';
import { restoreDot } from './restore';
import '../take-back/take-back.css';
import './dots.css';

const DAY_MS = 86_400_000;
const chatsText = (chats: number) =>
  chats ? ` · ${chats} ${chats === 1 ? 'chat' : 'chats'}` : '';
function leftText(deletedAt: number) {
  const days = Math.ceil((goesAt(deletedAt) - Date.now()) / DAY_MS);
  return days > 1
    ? `Goes for good in ${days} days`
    : 'Goes for good within a day';
}

export function DeletedDots() {
  const [dots, setDots] = useState<DeletedDot[]>();
  const [asking, setAsking] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [told, setTold] = useState('');
  const hint = useRef<HTMLParagraphElement>(null);
  const load = () =>
    api<{ dots: DeletedDot[] }>('/deleted-dots').then(
      (answer) => setDots(answer.dots),
      () => setError('Could not load the deleted Dots.'),
    );
  useEffect(() => void load(), []);
  const act = async (work: () => Promise<string>) => {
    setBusy(true);
    setError('');
    setTold('');
    try {
      setTold(await work());
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
    }
    setAsking(undefined);
    await load();
    setBusy(false);
    // The button that was pressed is gone with its row.
    hint.current?.focus();
  };
  return (
    <>
      {error && (
        <p className="sheet-error" role="alert">
          {error}
        </p>
      )}
      {told && (
        <p className="take-back-ask" role="status">
          {told}
        </p>
      )}
      <p className="sheet-hint" ref={hint} tabIndex={-1}>
        {dots?.length === 0 && 'Nothing here. '}A Dot you delete stays here for{' '}
        {DELETED_KEPT_DAYS} days, with its chats and routines. It does nothing
        meanwhile. Pages it wrote stay in their Space either way.
      </p>
      {!!dots?.length && (
        <ul className="take-back-list deleted-dots">
          {dots.map((dot) => (
            <li key={dot.id}>
              <Mascot
                identity={dot.id}
                {...dotLook(dot)}
                name={dot.name}
                state="idle"
                small
                decorative
              />
              <span className="take-back-name">
                <strong>{dot.name}</strong>
                <small>
                  {leftText(dot.deletedAt)}
                  {chatsText(dot.chats)}
                </small>
                {asking === dot.id && (
                  <span className="take-back-ask" role="alert">
                    {dot.name}, its chats, its notes and its routines will be
                    gone, and nothing brings them back.
                    {dot.computer && (
                      <>
                        {' '}
                        If it used its computer, the files and website sign-ins
                        there are not deleted.{' '}
                        <a
                          href={guide('computers', 'what-a-deleted-dot-leaves')}
                          target="_blank"
                          rel="noreferrer"
                        >
                          How to delete them
                        </a>
                      </>
                    )}
                  </span>
                )}
              </span>
              <span className="take-back-actions">
                {asking === dot.id ? (
                  <>
                    <button
                      type="button"
                      className="document-secondary"
                      autoFocus
                      onClick={() => {
                        setAsking(undefined);
                        hint.current?.focus();
                      }}
                    >
                      Keep it
                    </button>
                    <button
                      type="button"
                      className="document-secondary is-danger"
                      disabled={busy}
                      onClick={() =>
                        void act(async () => {
                          await api(`/deleted-dots/${dot.id}`, 'DELETE');
                          return '';
                        })
                      }
                    >
                      Delete for good
                    </button>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="link-button"
                      aria-label={`Delete ${dot.name} now`}
                      onClick={() => setAsking(dot.id)}
                    >
                      Delete now
                    </button>
                    <button
                      type="button"
                      className="document-secondary"
                      disabled={busy}
                      aria-label={`Restore ${dot.name}`}
                      onClick={() => void act(() => restoreDot(dot))}
                    >
                      Restore
                    </button>
                  </>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
