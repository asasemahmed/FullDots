// "What I assumed": the guesses behind finished work, each with Right and Change. Used under the
// reply in a chat and on finished work in the inbox.
import { useEffect, useId, useRef, useState } from 'react';
import { Check, Lightbulb } from 'lucide-react';
import { changeMessage, type Assumption } from '../../shared/assumptions';
import { api } from '../api';
import { queued, queueMessage, QUEUE_MAX } from '../queue/queued-messages';
import './assumptions.css';

export type ShownAssumption = Pick<Assumption, 'id' | 'guess' | 'reason'> &
  Partial<Pick<Assumption, 'answer' | 'changedTo'>>;

export function AssumptionList({
  items,
  threadId,
  dotName,
  mention = '',
  canConfirm = true,
  onChanged,
}: {
  items: readonly ShownAssumption[];
  threadId: string;
  dotName: string;
  /** Goes before a correction, so it reaches the Dot that guessed: "@Scout ". */
  mention?: string;
  /** False in a copied chat: the guesses belong to the chat it was copied from. */
  canConfirm?: boolean;
  /** After an answer was saved; `sent` when a correction is on its way to the chat. */
  onChanged?(sent: boolean): void;
}) {
  const title = useId();
  if (!items.length) return null;
  return (
    <section className="assumptions" aria-labelledby={title}>
      <h4 id={title}>
        <Lightbulb size={14} aria-hidden="true" />
        What {dotName} assumed
      </h4>
      <ul>
        {items.map((item) => (
          <AssumptionRow
            key={item.id}
            item={item}
            threadId={threadId}
            dotName={dotName}
            mention={mention}
            canConfirm={canConfirm}
            onChanged={onChanged}
          />
        ))}
      </ul>
    </section>
  );
}

function AssumptionRow({
  item,
  threadId,
  dotName,
  mention,
  canConfirm,
  onChanged,
}: {
  item: ShownAssumption;
  threadId: string;
  dotName: string;
  mention: string;
  canConfirm: boolean;
  onChanged?(sent: boolean): void;
}) {
  const uid = useId();
  // What was just pressed shows at once, before the server's list comes back.
  const [saved, setSaved] = useState<{
    answer: 'right' | 'changed';
    changedTo: string | null;
  }>();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [noted, setNoted] = useState(false);
  const [error, setError] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (editing) field.current?.focus();
  }, [editing]);
  const answer = saved?.answer ?? item.answer ?? null;
  const changedTo = saved ? saved.changedTo : (item.changedTo ?? null);

  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your answer.');
    } finally {
      setBusy(false);
    }
  };
  const path = `/assumptions/${encodeURIComponent(item.id)}`;
  const right = () =>
    run(async () => {
      await api(path, 'POST', { answer: 'right' });
      setSaved({ answer: 'right', changedTo: null });
      onChanged?.(false);
    });
  const remember = () =>
    run(async () => {
      await api(`${path}/remember`, 'POST', {});
      setNoted(true);
    });
  const change = () =>
    run(async () => {
      const instead = text.trim();
      if (!instead) return;
      if (queued(threadId).length >= QUEUE_MAX)
        throw new Error(
          'Too many messages are waiting in this chat. Try again when they are sent.',
        );
      if (canConfirm)
        await api(path, 'POST', { answer: 'changed', text: instead });
      // It goes out like any other message: now, or when the running turn ends.
      queueMessage(threadId, mention + changeMessage(item.guess, instead));
      setSaved({ answer: 'changed', changedTo: instead });
      setEditing(false);
      setText('');
      onChanged?.(true);
    });

  return (
    <li>
      <div className="assumption-text" id={`${uid}-text`}>
        <strong>{item.guess}</strong>
        <span>{item.reason}</span>
      </div>
      {editing ? (
        <form
          className="assumption-change"
          onSubmit={(event) => {
            event.preventDefault();
            void change();
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setEditing(false);
          }}
        >
          <input
            ref={field}
            aria-label={`Instead of “${item.guess}”, use`}
            placeholder="What should it be?"
            maxLength={1000}
            value={text}
            disabled={busy}
            onChange={(event) => setText(event.target.value)}
          />
          <button type="submit" disabled={busy || !text.trim()}>
            Send
          </button>
          <button type="button" onClick={() => setEditing(false)}>
            Cancel
          </button>
        </form>
      ) : (
        <div className="assumption-actions" role="status">
          {answer === 'right' && (
            <span className="assumption-done">
              <Check size={13} aria-hidden="true" />
              {noted ? `Saved to ${dotName}’s notes` : 'Right'}
            </span>
          )}
          {answer === 'changed' && (
            <span className="assumption-done">Changed to: {changedTo}</span>
          )}
          {!answer && canConfirm && (
            <button
              type="button"
              aria-describedby={`${uid}-text`}
              disabled={busy}
              onClick={() => void right()}
            >
              Right
            </button>
          )}
          {answer === 'right' && canConfirm && !noted && (
            <button
              type="button"
              aria-describedby={`${uid}-text`}
              title={`Adds a line to ${dotName}’s notes, so it does not have to guess again`}
              disabled={busy}
              onClick={() => void remember()}
            >
              Always assume this
            </button>
          )}
          <button
            type="button"
            aria-describedby={`${uid}-text`}
            disabled={busy}
            onClick={() => setEditing(true)}
          >
            Change
          </button>
        </div>
      )}
      {error && (
        <p className="assumption-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
