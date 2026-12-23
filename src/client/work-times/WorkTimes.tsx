// Job times of a Space: what a job was expected to take and what it took. As soon as the kind of job
// is known, the earlier ones show how long they really took.
import { useEffect, useId, useRef, useState } from 'react';
import { Download, Trash2, X } from 'lucide-react';
import {
  WORK_NAME_MAX,
  WORK_TIMES_NEEDED,
  WORK_TYPE_MAX,
  compareWork,
  formatDuration,
  formatRange,
  parseDuration,
  typeKey,
  workTypes,
  type WorkTime,
} from '../../shared/work-times';
import { api } from '../api';
import { downloadWorkTimes } from '../conversation-export';
import { useModalDialog } from '../useModalDialog';
import './work-times.css';

const EXAMPLES = 'For example 6, 1:30 or 45 min';
const day = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' });

/** What the earlier jobs of a type say about the time somebody expects now. */
export function Comparison({
  jobs,
  type,
  expected,
}: {
  jobs: readonly WorkTime[];
  type: string;
  expected?: number;
}) {
  const result = compareWork(jobs, type);
  if (!result.finished) return null;
  const { took } = result;
  return (
    <div className="work-compare" role="status">
      {took && result.expected ? (
        <>
          <p>
            Your last {result.jobs.length} “{result.type}” jobs took{' '}
            <strong>{formatRange(took)}</strong>. You had expected{' '}
            {formatRange(result.expected)}.
          </p>
          {expected !== undefined && expected < took.from && (
            <p>
              {formatDuration(expected)} is less than any of them took. Do you
              still want to plan with it?
            </p>
          )}
        </>
      ) : (
        <p>
          {result.finished} “{result.type}”{' '}
          {result.finished === 1 ? 'job is' : 'jobs are'} finished. That is not
          enough to compare: it takes {WORK_TIMES_NEEDED}.
        </p>
      )}
      <ul>
        {result.jobs.map((job) => (
          <li key={job.id}>
            <span>{job.name || day(job.finishedAt!)}</span>
            <span>
              {formatDuration(job.tookMinutes!)}, expected{' '}
              {formatDuration(job.expectedMinutes)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OpenJob({
  job,
  busy,
  onFinish,
  onRemove,
}: {
  job: WorkTime;
  busy: boolean;
  onFinish(minutes: number): void;
  onRemove(): void;
}) {
  const [took, setTook] = useState('');
  const minutes = parseDuration(took);
  const label = job.name ? `${job.type}, ${job.name}` : job.type;
  return (
    <li>
      <span className="work-name">
        <strong>{job.type}</strong> {job.name}
        <small>
          Expected {formatDuration(job.expectedMinutes)}, started{' '}
          {day(job.createdAt)}
        </small>
      </span>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (minutes) onFinish(minutes);
        }}
      >
        <input
          aria-label={`How long ${label} took`}
          placeholder="Took"
          title={EXAMPLES}
          value={took}
          onChange={(event) => setTook(event.target.value)}
        />
        <button className="document-secondary" disabled={busy || !minutes}>
          Finish
        </button>
      </form>
      <button
        type="button"
        className="document-icon"
        aria-label={`Remove ${label}`}
        disabled={busy}
        onClick={onRemove}
      >
        <Trash2 size={15} />
      </button>
    </li>
  );
}

export function WorkTimes({
  space,
  onClose,
}: {
  space: { id: string; name: string };
  onClose: () => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const firstField = useRef<HTMLInputElement>(null);
  const uid = useId().replace(/:/g, '');
  const modal = useModalDialog(sheet, { onClose });
  const [jobs, setJobs] = useState<WorkTime[]>();
  const [type, setType] = useState('');
  const [name, setName] = useState('');
  const [expected, setExpected] = useState('');
  const [took, setTook] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `/spaces/${encodeURIComponent(space.id)}/work-times`;
  const fail = (e: unknown) =>
    setError(e instanceof Error ? e.message : 'That did not work.');
  useEffect(() => {
    let active = true;
    api<{ jobs: WorkTime[] }>(base)
      .then((data) => active && setJobs(data.jobs))
      .catch((e: unknown) => active && fail(e));
    return () => {
      active = false;
    };
  }, [base]);
  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
      setJobs((await api<{ jobs: WorkTime[] }>(base)).jobs);
    } catch (e) {
      fail(e);
    } finally {
      setBusy(false);
    }
  };
  const expectedMinutes = parseDuration(expected);
  const tookMinutes = parseDuration(took);
  const ready =
    !!type.trim() && !!expectedMinutes && (!took.trim() || !!tookMinutes);
  const unclear =
    (expected.trim() && !expectedMinutes) || (took.trim() && !tookMinutes);
  const open = jobs?.filter((job) => job.tookMinutes === null) ?? [];
  const finished = (jobs ?? [])
    .filter((job) => job.tookMinutes !== null)
    .sort((a, b) => b.finishedAt! - a.finishedAt!);
  const remove = (job: WorkTime) =>
    void run(() => api(`/work-times/${job.id}`, 'DELETE', {}));
  return (
    <div className="work-backdrop" onClick={onClose}>
      <aside
        ref={sheet}
        className="work-times"
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-title`}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={modal.onKeyDown}
      >
        <header>
          <h3 id={`${uid}-title`}>Job times</h3>
          <button
            type="button"
            className="document-icon"
            aria-label="Close job times"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="work-body">
          <p className="work-hint">
            Write down what you expect and, later, what it took. The next time
            you plan the same kind of job, you see how long the last ones really
            took. Dots that may use {space.name} can read this list, and only
            you can change it.
          </p>
          {error && (
            <p className="work-error" role="alert">
              {error}
            </p>
          )}
          <form
            className="work-form"
            onSubmit={(event) => {
              event.preventDefault();
              if (!ready || busy) return;
              void run(async () => {
                await api(base, 'POST', {
                  type,
                  name,
                  expectedMinutes,
                  tookMinutes: tookMinutes ?? null,
                });
                setType('');
                setName('');
                setExpected('');
                setTook('');
                firstField.current?.focus();
              });
            }}
          >
            <label htmlFor={`${uid}-type`}>
              Kind of job
              <input
                ref={firstField}
                id={`${uid}-type`}
                list={`${uid}-types`}
                maxLength={WORK_TYPE_MAX}
                placeholder="Landing page"
                autoComplete="off"
                value={type}
                onChange={(event) => setType(event.target.value)}
              />
            </label>
            <datalist id={`${uid}-types`}>
              {workTypes(jobs ?? []).map((item) => (
                <option key={typeKey(item)} value={item} />
              ))}
            </datalist>
            <label htmlFor={`${uid}-expected`}>
              Expected time
              <input
                id={`${uid}-expected`}
                placeholder="6"
                title={EXAMPLES}
                aria-describedby={`${uid}-format`}
                value={expected}
                onChange={(event) => setExpected(event.target.value)}
              />
            </label>
            <label htmlFor={`${uid}-name`}>
              Which one (optional)
              <input
                id={`${uid}-name`}
                maxLength={WORK_NAME_MAX}
                placeholder="Daniel’s shop"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <label htmlFor={`${uid}-took`}>
              Took (if it is done)
              <input
                id={`${uid}-took`}
                title={EXAMPLES}
                aria-describedby={`${uid}-format`}
                value={took}
                onChange={(event) => setTook(event.target.value)}
              />
            </label>
            <p
              id={`${uid}-format`}
              className={unclear ? 'work-error' : 'work-hint'}
            >
              A number is hours. {EXAMPLES}.
            </p>
            <button className="document-primary" disabled={busy || !ready}>
              {took.trim() ? 'Add' : 'Start'}
            </button>
          </form>
          {type.trim() && (
            <Comparison
              jobs={jobs ?? []}
              type={type}
              expected={expectedMinutes}
            />
          )}
          {!jobs && !error && <p role="status">Loading…</p>}
          {open.length > 0 && (
            <section aria-labelledby={`${uid}-open`}>
              <h4 id={`${uid}-open`}>Started</h4>
              <ul className="work-list">
                {open.map((job) => (
                  <OpenJob
                    key={job.id}
                    job={job}
                    busy={busy}
                    onFinish={(minutes) =>
                      void run(() =>
                        api(`/work-times/${job.id}/finish`, 'POST', {
                          tookMinutes: minutes,
                        }),
                      )
                    }
                    onRemove={() => remove(job)}
                  />
                ))}
              </ul>
            </section>
          )}
          {finished.length > 0 && (
            <section aria-labelledby={`${uid}-finished`}>
              <h4 id={`${uid}-finished`}>Finished</h4>
              <ul className="work-list">
                {finished.map((job) => (
                  <li key={job.id}>
                    <span className="work-name">
                      <strong>{job.type}</strong> {job.name}
                      <small>{day(job.finishedAt!)}</small>
                    </span>
                    <span className="work-took">
                      <strong>{formatDuration(job.tookMinutes!)}</strong>
                      <small>
                        expected {formatDuration(job.expectedMinutes)}
                      </small>
                    </span>
                    <button
                      type="button"
                      className="document-icon"
                      aria-label={`Remove ${job.type} ${job.name}`.trim()}
                      disabled={busy}
                      onClick={() => remove(job)}
                    >
                      <Trash2 size={15} />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!!jobs?.length && (
            <button
              type="button"
              className="document-secondary"
              onClick={() => {
                setError('');
                downloadWorkTimes(space.id).catch(fail);
              }}
            >
              <Download size={16} /> Download as CSV
            </button>
          )}
        </div>
      </aside>
    </div>
  );
}
