// "Learn from my changes" on a page: the rule a Dot takes from them, what it would do to its older pages, and
// the button that keeps it.
import { useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Page } from '../../server/pages';
import {
  LESSON_MAX,
  type Lesson,
  type LessonTrial,
} from '../../shared/lessons';
import { changedLines } from '../../shared/line-diff';
import { api } from '../api';
import { TextComparison } from '../TextComparison';
import { useModalDialog } from '../useModalDialog';
import '../page-history.css';
import './lessons.css';

const lines = (count: number) => `${count} line${count === 1 ? '' : 's'}`;

/** The pages the lesson changes come first, and the first one is open: it is the proof. */
function Trials({ trials }: { trials: LessonTrial[] }) {
  const counted = trials
    .map((trial) => ({
      ...trial,
      changed: changedLines(trial.before, trial.after),
    }))
    .sort((a, b) => Number(b.changed > 0) - Number(a.changed > 0));
  return counted.map(({ pageId, title, before, after, changed }, index) =>
    changed ? (
      <details key={pageId} className="lesson-trial" open={index === 0}>
        <summary>
          <strong>{title}</strong> {lines(changed)} would change
        </summary>
        <TextComparison
          left={{ text: before, title: 'Now', only: 'Only now' }}
          right={{
            text: after,
            title: 'With the lesson',
            only: 'Only with the lesson',
          }}
        />
      </details>
    ) : (
      <p key={pageId} className="lesson-trial">
        <strong>{title}</strong> nothing would change
      </p>
    ),
  );
}

export function LessonSheet({
  page,
  onClose,
}: {
  page: Pick<Page, 'id' | 'spaceId'>;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const id = useId();
  const modal = useModalDialog(sheet, { onClose, initialFocus: 'first' });
  const [lesson, setLesson] = useState<Lesson>();
  const [text, setText] = useState('');
  const [trials, setTrials] = useState<{ of: string; pages: LessonTrial[] }>();
  const [busy, setBusy] = useState<'try' | 'keep'>();
  const [kept, setKept] = useState(false);
  const [error, setError] = useState('');
  const base = `/spaces/${page.spaceId}/pages/${page.id}/lesson`;
  const wanted = text.trim();

  useEffect(() => {
    const closed = new AbortController();
    void api<Lesson>(base, 'POST', undefined, closed.signal)
      .then((found) => {
        setLesson(found);
        setText(found.text ?? '');
      })
      .catch((e: unknown) => {
        if (!closed.signal.aborted)
          setError(e instanceof Error ? e.message : 'That did not work.');
      });
    return () => closed.abort();
  }, [base]);

  const run = async (step: 'try' | 'keep', work: () => Promise<void>) => {
    setBusy(step);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
    } finally {
      setBusy(undefined);
    }
  };
  const tryOut = () =>
    run('try', async () => {
      const result = await api<{ trials: LessonTrial[] }>(
        `${base}/trials`,
        'POST',
        { lesson: wanted },
      );
      setTrials({ of: wanted, pages: result.trials });
    });
  const keep = () =>
    run('keep', async () => {
      await api(`${base}/keep`, 'POST', { lesson: wanted });
      setKept(true);
    });

  return (
    <div className="page-history-backdrop" onClick={onClose}>
      <aside
        ref={sheet}
        className="page-history lesson-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${id}-title`}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={modal.onKeyDown}
      >
        <header className="page-history-head">
          <h3 id={`${id}-title`}>Learn from my changes</h3>
          <button
            type="button"
            className="document-icon"
            aria-label="Close"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="page-history-body lesson-body">
          {!lesson && !error && (
            <p role="status">Comparing the draft with your version…</p>
          )}
          {lesson && kept && (
            <p role="status">
              <strong>Kept.</strong> {lesson.dotName} knows it from the next
              message on. You can change or delete it in the notes of{' '}
              {lesson.dotName}, at the top of a chat.
            </p>
          )}
          {lesson && !kept && (
            <>
              <p>
                {lesson.text
                  ? `You changed ${lines(lesson.changedLines)} of what ${lesson.dotName} wrote. This is the rule it takes from that. Change the words as you like.`
                  : `${lesson.dotName} found nothing that would help on other pages. You can write a rule yourself.`}
              </p>
              <label htmlFor={`${id}-rule`}>
                What {lesson.dotName} should do from now on
              </label>
              <textarea
                id={`${id}-rule`}
                rows={3}
                maxLength={LESSON_MAX}
                value={text}
                disabled={!!busy}
                onChange={(event) => setText(event.target.value)}
              />
              <div className="lesson-actions">
                <button
                  type="button"
                  disabled={!!busy || !wanted}
                  onClick={() => void tryOut()}
                >
                  {busy === 'try' ? 'Trying…' : 'Try it on older pages'}
                </button>
                <button
                  type="button"
                  className="is-primary"
                  disabled={!!busy || !wanted}
                  onClick={() => void keep()}
                >
                  {busy === 'keep' ? 'Keeping…' : 'Keep it'}
                </button>
              </div>
              {trials?.of === wanted && (
                <section aria-label="What it would do">
                  <p>
                    {trials.pages.length
                      ? 'What it would do to older pages. The pages stay as they are.'
                      : `${lesson.dotName} has no other page to try it on yet.`}
                  </p>
                  <Trials trials={trials.pages} />
                </section>
              )}
            </>
          )}
          {error && (
            <p className="page-history-error" role="alert">
              {error}
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
