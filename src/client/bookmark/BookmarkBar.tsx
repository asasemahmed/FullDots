// A parked chat says at its top where the owner stopped, until Continue or Done.
import { useEffect, useId, useRef, useState } from 'react';
import { Bookmark as BookmarkIcon } from 'lucide-react';
import {
  BOOKMARK_LINE_MAX,
  type Bookmark,
  type BookmarkLines,
} from '../../shared/bookmarks';
import { relativeTime } from '../ApprovalsView';
import './bookmark.css';

const LINES: readonly { key: keyof BookmarkLines; label: string }[] = [
  { key: 'stopped', label: 'Where you stopped' },
  { key: 'next', label: 'Next small step' },
  { key: 'open', label: 'Still open' },
];

export function BookmarkBar({
  bookmark,
  dotName,
  onSave,
  onContinue,
  onDone,
}: {
  bookmark: Bookmark;
  dotName: string;
  onSave(lines: BookmarkLines): Promise<void>;
  onContinue(): Promise<void>;
  onDone(): Promise<void>;
}) {
  const uid = useId();
  const [lines, setLines] = useState<BookmarkLines>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const first = useRef<HTMLInputElement>(null);
  const empty = !bookmark.stopped && !bookmark.next && !bookmark.open;
  // Nobody wrote the lines: the fields are there at once.
  const editing = !!lines || (empty && !bookmark.writing);
  const shown = lines ?? {
    stopped: bookmark.stopped,
    next: bookmark.next,
    open: bookmark.open,
  };
  const asked = !!lines;
  useEffect(() => {
    if (asked) first.current?.focus();
  }, [asked]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="bookmark" aria-label="Bookmark" aria-busy={busy}>
      <header>
        <BookmarkIcon size={14} aria-hidden="true" />
        <strong>Parked</strong>
        <span>{relativeTime(bookmark.parkedAt)}</span>
      </header>
      <p className="bookmark-note" role="status">
        {bookmark.writing
          ? `${dotName} is writing where you stopped. You can leave now, it will be here.`
          : bookmark.problem
            ? `${dotName} could not write this: ${bookmark.problem} Write it yourself, in a few words.`
            : ''}
      </p>
      {editing ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void run(async () => {
              await onSave(shown);
              setLines(undefined);
            });
          }}
        >
          {LINES.map(({ key, label }, index) => (
            <div key={key} className="bookmark-field">
              <label htmlFor={`${uid}-${key}`}>{label}</label>
              <input
                ref={index === 0 ? first : undefined}
                id={`${uid}-${key}`}
                maxLength={BOOKMARK_LINE_MAX}
                value={shown[key]}
                disabled={busy}
                onChange={(event) =>
                  setLines({ ...shown, [key]: event.target.value })
                }
              />
            </div>
          ))}
          <div className="bookmark-actions">
            <button
              type="submit"
              className="is-primary"
              disabled={busy || !(shown.stopped.trim() || shown.next.trim())}
            >
              Save
            </button>
            {!empty && (
              <button type="button" onClick={() => setLines(undefined)}>
                Cancel
              </button>
            )}
            {empty && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(onDone)}
              >
                Remove
              </button>
            )}
          </div>
        </form>
      ) : (
        <>
          {!empty && (
            <dl>
              {LINES.filter(({ key }) => shown[key]).map(({ key, label }) => (
                <div key={key}>
                  <dt>{label}</dt>
                  <dd>{shown[key]}</dd>
                </div>
              ))}
            </dl>
          )}
          <div className="bookmark-actions">
            {bookmark.next && (
              <button
                type="button"
                className="is-primary"
                title="Sends the next step as a message"
                disabled={busy}
                onClick={() => void run(onContinue)}
              >
                Continue
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => setLines(shown)}
            >
              {bookmark.writing ? 'Write it myself' : 'Edit'}
            </button>
            <button
              type="button"
              title="Removes the bookmark"
              disabled={busy}
              onClick={() => void run(onDone)}
            >
              Done
            </button>
          </div>
        </>
      )}
      {error && (
        <p className="bookmark-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
