// A repeating task: what its Dot does by heart, what that saves, and how to forget it.
import { useCallback, useEffect, useState } from 'react';
import type { ByHeartStatus } from '../../shared/types';
import { toolStepLabel } from '../../shared/step-label';
import { api } from '../api';
import './by-heart.css';

const count = (value: number) =>
  value.toLocaleString(undefined, { maximumFractionDigits: 1 });
const time = (ms: number) =>
  ms < 60_000
    ? `${count(ms / 1000)} s`
    : `${Math.floor(ms / 60_000)} min ${Math.round((ms % 60_000) / 1000)} s`;

function progress({ steps, watched, needed }: ByHeartStatus): string {
  if (steps.length)
    return `The first ${steps.length === 1 ? 'step' : `${steps.length} steps`} of this job only read, and were the same in every run. FullDots does them without the model, at the same time where it can. The model then decides everything else.`;
  return watched < needed
    ? `Learning: ${watched} of ${needed} runs watched. Reading steps that every run begins with will then be done without the model, which is faster and costs less.`
    : `The last ${needed} runs did not begin with the same reading steps, so the model does every step.`;
}

export function ByHeartCard({
  taskId,
  runCount,
}: {
  taskId: string;
  /** Looks again when a run has finished. */
  runCount: number;
}) {
  const [status, setStatus] = useState<ByHeartStatus>();
  const [error, setError] = useState('');
  const path = `/tasks/${encodeURIComponent(taskId)}/by-heart`;
  useEffect(() => {
    let current = true;
    api<ByHeartStatus>(path)
      .then((data) => current && setStatus(data))
      // Only information: the task works without it.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [path, runCount]);
  const set = useCallback(
    (on: boolean) => {
      setError('');
      api<ByHeartStatus>(path, 'PUT', { on })
        .then(setStatus)
        .catch((e: unknown) =>
          setError(e instanceof Error ? e.message : 'Could not save.'),
        );
    },
    [path],
  );
  if (!status) return null;
  const { on, steps, saving } = status;
  return (
    <section className="by-heart" aria-labelledby="by-heart-title">
      <h3 id="by-heart-title">
        {on && steps.length ? 'Knows this by heart' : 'By heart'}
      </h3>
      <p>
        {on
          ? progress(status)
          : 'Off for this task. The model does every step of every run.'}
      </p>
      {on && saving && (
        <dl>
          <div>
            <dt>Model calls in a run</dt>
            <dd>
              {count(saving.modelCalls.before)} before,{' '}
              <strong>{count(saving.modelCalls.now)} now</strong>
            </dd>
          </div>
          <div>
            <dt>Time for a run</dt>
            <dd>
              {time(saving.ms.before)} before,{' '}
              <strong>{time(saving.ms.now)} now</strong>
            </dd>
          </div>
        </dl>
      )}
      {on && steps.length > 0 && (
        <details>
          <summary>Show the steps</summary>
          <ol>
            {steps.map((step, index) => (
              <li key={index}>
                {toolStepLabel(step.tool)}
                {step.input && <span> {step.input}</span>}
              </li>
            ))}
          </ol>
        </details>
      )}
      <div className="by-heart-actions">
        {on && steps.length > 0 && (
          <button onClick={() => set(true)}>Forget and learn again</button>
        )}
        <button onClick={() => set(!on)}>
          {on ? 'Switch off' : 'Switch on'}
        </button>
      </div>
      {error && (
        <p className="by-heart-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
