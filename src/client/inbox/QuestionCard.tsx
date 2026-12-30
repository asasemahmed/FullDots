// A question from a Dot that works in the background: answer it in your own words, or take one of the
// versions the Dot prepared.
import { useId, useState, type FormEvent } from 'react';
import { Archive, LoaderCircle, MessageSquare, Send } from 'lucide-react';
import type { InboxItem } from '../../shared/inbox';
import type { Dot } from '../../shared/types';
import { PreparedAnswers } from './PreparedAnswers';
import { Who } from './parts';

const ANSWER_LIMIT = 4000;

export function QuestionCard({
  item,
  dot,
  where,
  onAnswer,
  onChoose,
  onArchive,
  onOpenThread,
}: {
  item: InboxItem;
  dot?: Dot;
  where: string;
  onAnswer: (id: string, text: string) => Promise<void>;
  /** Takes the version at this place in `item.answers`. */
  onChoose: (id: string, choice: number) => Promise<void>;
  onArchive: (id: string) => Promise<void>;
  onOpenThread: (threadId: string) => void;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<'answer' | 'archive'>();
  const [error, setError] = useState('');
  const field = `inbox-answer-${useId().replace(/:/g, '')}`;
  const run = async (kind: 'answer' | 'archive') => {
    setBusy(kind);
    setError('');
    try {
      if (kind === 'answer') await onAnswer(item.id, text.trim());
      else await onArchive(item.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that.');
    } finally {
      setBusy(undefined);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim() && !busy) void run('answer');
  };
  return (
    <li className="approval-card inbox-card is-question">
      <Who dot={dot} where={where} at={item.createdAt} state="needs-input" />
      <p className="inbox-question">{item.text}</p>
      {item.answers && (
        <PreparedAnswers
          answers={item.answers}
          onChoose={(choice) => onChoose(item.id, choice)}
        />
      )}
      <form className="inbox-answer" onSubmit={submit} aria-busy={!!busy}>
        <label htmlFor={field} className="approval-note-label">
          {item.answers ? 'Something else' : 'Your answer'}
        </label>
        <textarea
          id={field}
          rows={2}
          maxLength={ANSWER_LIMIT}
          value={text}
          disabled={!!busy}
          placeholder={`Reply to ${dot?.name ?? 'the Dot'}…`}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey))
              submit(event);
          }}
        />
        <div className="approval-footer">
          <div className="approval-footer-start">
            <button
              type="button"
              className="approval-link has-icon"
              onClick={() => onOpenThread(item.threadId)}
            >
              <MessageSquare size={13} aria-hidden="true" />
              Open conversation
            </button>
          </div>
          <div className="approval-buttons">
            <button
              type="button"
              className="approval-btn is-secondary"
              disabled={!!busy}
              title="The Dot is told there is no answer and carries on without it."
              onClick={() => void run('archive')}
            >
              {busy === 'archive' ? (
                <LoaderCircle
                  size={14}
                  className="approval-spin"
                  aria-hidden="true"
                />
              ) : (
                <Archive size={14} aria-hidden="true" />
              )}
              Skip
            </button>
            <button
              type="submit"
              className="approval-btn is-primary"
              disabled={!!busy || !text.trim()}
            >
              {busy === 'answer' ? (
                <LoaderCircle
                  size={14}
                  className="approval-spin"
                  aria-hidden="true"
                />
              ) : (
                <Send size={14} aria-hidden="true" />
              )}
              {busy === 'answer' ? 'Sending…' : 'Send answer'}
            </button>
          </div>
        </div>
      </form>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
