// Quiet practice for one page: a Dot writes its own version of a job the owner does, the owner compares
// the two, and once the Dot has shown enough good tries it may ask to write the drafts.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Page } from '../server/pages';
import { diffLines } from '../shared/line-diff';
import {
  PRACTICE_MAX_NOTES,
  PRACTICE_TRIES_NEEDED,
  type PracticeJob,
  type PracticeTry,
  type PracticeVerdict,
} from '../shared/practice';
import type { Dot } from '../shared/types';
import { relativeTime } from './ApprovalsView';
import { api } from './api';
import { useModalDialog } from './useModalDialog';
import './practice.css';

const count = (n: number, one: string) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The two versions next to each other; lines that differ are marked with a sign as well as a colour. */
export function Comparison({
  attempt,
  mine,
  dotName,
}: {
  attempt: string;
  mine: string;
  dotName: string;
}) {
  const rows = diffLines(attempt, mine);
  return (
    <div className="practice-compare">
      <table>
        <thead>
          <tr>
            <th scope="col">{dotName} wrote</th>
            <th scope="col">Your version</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index} className={row.same ? '' : 'is-different'}>
              <td>
                {!row.same && row.left !== undefined && (
                  <span className="practice-sign" aria-label="Only the Dot">
                    −
                  </span>
                )}
                {row.left}
              </td>
              <td>
                {!row.same && row.right !== undefined && (
                  <span className="practice-sign" aria-label="Only you">
                    +
                  </span>
                )}
                {row.right}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TryItem({
  item,
  page,
  dotName,
  busy,
  onJudge,
}: {
  item: PracticeTry;
  page: Pick<Page, 'id' | 'content'>;
  dotName: string;
  busy: boolean;
  onJudge: (verdict: PracticeVerdict, comment: string) => void;
}) {
  const [open, setOpen] = useState(
    item.status === 'ready' && item.pageId === page.id,
  );
  const [comment, setComment] = useState('');
  const commentId = useId();
  const mine =
    item.ownerText ?? (item.pageId === page.id ? page.content : null);
  const state =
    item.status === 'writing'
      ? `${dotName} is writing…`
      : item.status === 'failed'
        ? `Did not finish: ${item.error ?? 'unknown reason'}`
        : item.status === 'ready'
          ? 'Ready to compare'
          : `${item.verdict === 'good' ? 'Good' : 'Not yet'} · you changed ${count(item.changedLines ?? 0, 'line')}`;
  return (
    <li className="practice-try">
      <div className="practice-row">
        <span>
          <strong>{item.pageTitle}</strong>{' '}
          <small>{relativeTime(item.createdAt)}</small>
          <br />
          <span role={item.status === 'writing' ? 'status' : undefined}>
            {state}
          </span>
        </span>
        {item.attempt && (
          <button
            type="button"
            className="practice-btn"
            aria-expanded={open}
            aria-label={`${open ? 'Hide' : 'Show'} the try on ${item.pageTitle}`}
            onClick={() => setOpen(!open)}
          >
            {open ? 'Hide' : 'Show'}
          </button>
        )}
      </div>
      {open && item.attempt && (
        <>
          {mine?.trim() ? (
            <Comparison attempt={item.attempt} mine={mine} dotName={dotName} />
          ) : (
            <>
              <p className="practice-hint">
                {mine === null
                  ? `Open “${item.pageTitle}” to compare this try with your version.`
                  : 'Write your version on this page first. Then compare.'}
              </p>
              <pre className="practice-text">{item.attempt}</pre>
            </>
          )}
          {item.status === 'ready' && !!mine?.trim() && (
            <div className="practice-verdict">
              <label htmlFor={commentId}>
                What should {dotName} do differently? (optional)
              </label>
              <textarea
                id={commentId}
                value={comment}
                maxLength={1000}
                rows={2}
                onChange={(event) => setComment(event.target.value)}
              />
              <div className="practice-actions">
                <button
                  type="button"
                  className="practice-btn is-primary"
                  disabled={busy}
                  onClick={() => onJudge('good', comment)}
                >
                  Good enough
                </button>
                <button
                  type="button"
                  className="practice-btn"
                  disabled={busy}
                  onClick={() => onJudge('not_yet', comment)}
                >
                  Not yet
                </button>
              </div>
            </div>
          )}
          {item.comment && (
            <p className="practice-hint">You said: {item.comment}</p>
          )}
        </>
      )}
    </li>
  );
}

function NotePicker({
  pages,
  picked,
  onChange,
}: {
  pages: Pick<Page, 'id' | 'title'>[];
  picked: string[];
  onChange: (ids: string[]) => void;
}) {
  return (
    <fieldset className="practice-notes">
      <legend>Pages the Dot may read</legend>
      {pages.length ? (
        pages.map((page) => (
          <label key={page.id}>
            <input
              type="checkbox"
              checked={picked.includes(page.id)}
              disabled={
                !picked.includes(page.id) && picked.length >= PRACTICE_MAX_NOTES
              }
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? [...picked, page.id]
                    : picked.filter((id) => id !== page.id),
                )
              }
            />
            <span>{page.title}</span>
          </label>
        ))
      ) : (
        <p className="practice-hint">
          Put the notes for this job on another page in this Space first.
        </p>
      )}
    </fieldset>
  );
}

export function PracticePanel({
  page,
  pages,
  dots,
  beforeStart,
  onPage,
  onClose,
}: {
  page: Pick<Page, 'id' | 'spaceId' | 'title' | 'content'>;
  pages: Pick<Page, 'id' | 'title'>[];
  /** Dots that may work in this Space. */
  dots: Pick<Dot, 'id' | 'name'>[];
  /** Saves the open draft, so the comparison uses what is on screen. */
  beforeStart: () => Promise<boolean>;
  onPage: (page: Page) => void;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const titleId = useId().replace(/:/g, '');
  const fieldId = useId();
  const modal = useModalDialog(sheet, { onClose, initialFocus: 'first' });
  const [jobs, setJobs] = useState<PracticeJob[]>();
  const [selected, setSelected] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const [form, setForm] = useState({
    name: page.title,
    dotId: dots[0]?.id ?? '',
    instructions: '',
  });
  const [draftTitle, setDraftTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `/spaces/${page.spaceId}/practice`;
  const load = useCallback(async () => {
    const result = await api<{ jobs: PracticeJob[] }>(base);
    setJobs(result.jobs);
    return result.jobs;
  }, [base]);
  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : 'That did not work.');
  useEffect(() => {
    let active = true;
    load()
      .then((list) => {
        // Open the job this page was used for last, or the only one.
        const own = list.find((job) =>
          job.tries.some((item) => item.pageId === page.id),
        );
        if (active) setSelected((own ?? list[0])?.id);
      })
      .catch((e: unknown) => active && fail(e));
    return () => {
      active = false;
    };
  }, [load, page.id]);
  const writing = !!jobs?.some((job) =>
    job.tries.some((item) => item.status === 'writing'),
  );
  useEffect(() => {
    if (!writing) return;
    const timer = setInterval(() => void load().catch(() => {}), 1500);
    return () => clearInterval(timer);
  }, [writing, load]);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
      await load();
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const job = adding ? undefined : jobs?.find((item) => item.id === selected);
  const nameOf = (id: string) =>
    dots.find((dot) => dot.id === id)?.name ?? 'The Dot';
  const dotName = job ? nameOf(job.dotId) : '';
  const notes = pages.filter((item) => item.id !== page.id);
  const judged = new Set(
    job?.tries
      .filter((item) => item.status === 'judged')
      .map((item) => item.pageId),
  ).size;
  const last = job?.tries.find((item) => item.status === 'judged');
  const creating = adding || (jobs && !jobs.length);
  return (
    <div className="practice-backdrop" onClick={onClose}>
      <aside
        ref={sheet}
        className="practice"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={modal.onKeyDown}
      >
        <header className="practice-head">
          <h3 id={titleId}>Quiet practice</h3>
          <button
            type="button"
            className="document-icon"
            aria-label="Close quiet practice"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="practice-body">
          {error && (
            <p className="practice-error" role="alert">
              {error}
            </p>
          )}
          {!jobs && !error && <p role="status">Loading…</p>}
          {!!jobs?.length && (
            <div className="practice-row">
              <label className="practice-field">
                Job
                <select
                  value={adding ? '' : (selected ?? '')}
                  onChange={(event) => {
                    setAdding(!event.target.value);
                    if (event.target.value) setSelected(event.target.value);
                  }}
                >
                  {jobs.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name} · {nameOf(item.dotId)}
                    </option>
                  ))}
                  <option value="">New job…</option>
                </select>
              </label>
            </div>
          )}
          {creating && (
            <form
              className="practice-form"
              onSubmit={(event) => {
                event.preventDefault();
                void run(async () => {
                  const made = await api<PracticeJob>(base, 'POST', form);
                  setSelected(made.id);
                  setAdding(false);
                });
              }}
            >
              <p className="practice-hint">
                A Dot writes its own version of a job you do yourself, from
                notes you choose. It never sees your version first, and it has
                no tools while it practises. After {PRACTICE_TRIES_NEEDED} tries
                on different pages it may ask to write the drafts for you.
              </p>
              <label className="practice-field" htmlFor={`${fieldId}-name`}>
                Name of the job
                <input
                  id={`${fieldId}-name`}
                  required
                  maxLength={80}
                  value={form.name}
                  onChange={(event) =>
                    setForm({ ...form, name: event.target.value })
                  }
                />
              </label>
              <label className="practice-field" htmlFor={`${fieldId}-dot`}>
                Dot
                <select
                  id={`${fieldId}-dot`}
                  required
                  value={form.dotId}
                  onChange={(event) =>
                    setForm({ ...form, dotId: event.target.value })
                  }
                >
                  {dots.map((dot) => (
                    <option key={dot.id} value={dot.id}>
                      {dot.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="practice-field" htmlFor={`${fieldId}-what`}>
                What is the job?
                <textarea
                  id={`${fieldId}-what`}
                  required
                  rows={3}
                  maxLength={2000}
                  placeholder="A short weekly update for the client: what is done, what is next, what I need from them."
                  value={form.instructions}
                  onChange={(event) =>
                    setForm({ ...form, instructions: event.target.value })
                  }
                />
              </label>
              <button
                type="submit"
                className="practice-btn is-primary"
                disabled={busy || !dots.length}
              >
                Create job
              </button>
            </form>
          )}
          {job && (
            <>
              <p className="practice-hint">{job.instructions}</p>
              {job.status === 'offered' && (
                <section className="practice-offer" aria-label="Offer">
                  <p>
                    <strong>{dotName}:</strong> I practised this{' '}
                    {count(judged, 'time')}. In the last one you changed{' '}
                    {count(last?.changedLines ?? 0, 'line')}. Shall I write the
                    drafts for “{job.name}” from now on?
                  </p>
                  <p className="practice-hint">
                    Compare the tries below first. Yes lets {dotName} write
                    drafts for this job only. It never sends anything, and you
                    can take the job back at any time.
                  </p>
                  <div className="practice-actions">
                    <button
                      type="button"
                      className="practice-btn is-primary"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          api(`/practice/${job.id}/decision`, 'POST', {
                            accept: true,
                          }),
                        )
                      }
                    >
                      Yes, drafts only
                    </button>
                    <button
                      type="button"
                      className="practice-btn"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          api(`/practice/${job.id}/decision`, 'POST', {
                            accept: false,
                          }),
                        )
                      }
                    >
                      No, do not ask again
                    </button>
                  </div>
                </section>
              )}
              {job.status === 'declined' && (
                <div className="practice-row">
                  <p className="practice-hint">
                    You said no. {dotName} does not ask again for this job.
                  </p>
                  <button
                    type="button"
                    className="practice-btn"
                    disabled={busy}
                    onClick={() =>
                      void run(() =>
                        api(`/practice/${job.id}/decision`, 'POST', {
                          accept: true,
                        }),
                      )
                    }
                  >
                    Let it write drafts after all
                  </button>
                </div>
              )}
              <NotePicker pages={notes} picked={picked} onChange={setPicked} />
              {job.status === 'accepted' ? (
                <section className="practice-form" aria-label="New draft">
                  <label className="practice-field" htmlFor={`${fieldId}-new`}>
                    Title of the new page
                    <input
                      id={`${fieldId}-new`}
                      maxLength={160}
                      value={draftTitle}
                      placeholder={`${job.name} (draft)`}
                      onChange={(event) => setDraftTitle(event.target.value)}
                    />
                  </label>
                  <div className="practice-actions">
                    <button
                      type="button"
                      className="practice-btn is-primary"
                      disabled={busy || !picked.length}
                      onClick={() =>
                        void run(async () => {
                          onPage(
                            await api<Page>(
                              `/practice/${job.id}/drafts`,
                              'POST',
                              {
                                title:
                                  draftTitle.trim() || `${job.name} (draft)`,
                                noteIds: picked,
                              },
                            ),
                          );
                        })
                      }
                    >
                      {busy ? `${dotName} is writing…` : 'Write a draft'}
                    </button>
                    <button
                      type="button"
                      className="practice-btn"
                      disabled={busy}
                      onClick={() =>
                        void run(() =>
                          api(`/practice/${job.id}/take-back`, 'POST', {}),
                        )
                      }
                    >
                      Take the job back
                    </button>
                  </div>
                </section>
              ) : (
                <div className="practice-actions">
                  <button
                    type="button"
                    className="practice-btn is-primary"
                    disabled={busy || writing || !picked.length}
                    onClick={() =>
                      void run(async () => {
                        if (!(await beforeStart()))
                          throw new Error(
                            'Your latest changes are not saved yet. Save them first.',
                          );
                        await api(`/practice/${job.id}/tries`, 'POST', {
                          pageId: page.id,
                          noteIds: picked,
                        });
                      })
                    }
                  >
                    Practise on “{page.title}”
                  </button>
                </div>
              )}
              <h4>Tries</h4>
              {job.tries.length ? (
                <ul className="practice-tries">
                  {job.tries.map((item) => (
                    <TryItem
                      key={`${item.id}-${item.status}`}
                      item={item}
                      page={page}
                      dotName={dotName}
                      busy={busy}
                      onJudge={(verdict, comment) =>
                        void run(async () => {
                          if (!(await beforeStart()))
                            throw new Error(
                              'Your latest changes are not saved yet. Save them first.',
                            );
                          await api(
                            `/practice/tries/${item.id}/verdict`,
                            'POST',
                            { verdict, comment },
                          );
                        })
                      }
                    />
                  ))}
                </ul>
              ) : (
                <p className="practice-hint">No tries yet.</p>
              )}
              <button
                type="button"
                className="practice-btn is-danger"
                disabled={busy}
                onClick={() => {
                  if (
                    window.confirm(
                      `Stop “${job.name}” and delete its tries? Your pages stay.`,
                    )
                  )
                    void run(async () => {
                      await api(`/practice/${job.id}`, 'DELETE');
                      setSelected(undefined);
                    });
                }}
              >
                Stop and delete this job
              </button>
            </>
          )}
        </div>
      </aside>
    </div>
  );
}
