// What a run of a task usually costs, from its own earlier runs, and the most it may use.
import { useEffect, useState, type FormEvent } from 'react';
import {
  forecastText,
  runCostText,
  type RunLimit,
  type TaskCosts,
} from '../../shared/costs';
import { api } from '../api';
import './costs.css';

/** What the owner typed as a limit: null when it is empty, undefined when it is not a number. */
export function limitFrom(
  text: string,
  unit: RunLimit['unit'],
): RunLimit | null | undefined {
  const typed = text.trim();
  if (!typed) return null;
  // "1,50" is a decimal comma; "20,000" is not.
  const amount = Number(
    unit === 'tokens' ? typed.replace(/[.,\s]/g, '') : typed.replace(',', '.'),
  );
  return amount > 0 ? { unit, amount } : undefined;
}

function LimitForm({
  limit,
  onSave,
}: {
  limit: RunLimit | null;
  onSave: (limit: RunLimit | null) => Promise<void>;
}) {
  const [text, setText] = useState(String(limit?.amount ?? ''));
  const [unit, setUnit] = useState(limit?.unit ?? 'dollars');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const next = limitFrom(text, unit);
  const changed =
    next === undefined ||
    next?.amount !== limit?.amount ||
    next?.unit !== limit?.unit;
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (next === undefined) return setError('Enter a number.');
    setBusy(true);
    setError('');
    try {
      await onSave(next);
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Could not save that.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={(event) => void save(event)}>
      <label htmlFor="run-limit">End a run at</label>
      <input
        id="run-limit"
        type="text"
        inputMode="decimal"
        placeholder="No limit"
        aria-describedby="run-limit-help"
        value={text}
        disabled={busy}
        onChange={(event) => setText(event.target.value)}
      />
      <select
        aria-label="Unit of the limit"
        value={unit}
        disabled={busy}
        onChange={(event) => setUnit(event.target.value as RunLimit['unit'])}
      >
        <option value="dollars">US dollars</option>
        <option value="tokens">tokens</option>
      </select>
      <button type="submit" disabled={busy || !changed}>
        Save
      </button>
      <small id="run-limit-help">
        The Dot then stops working and sums up what is done and what is left.
      </small>
      {error && <p role="alert">{error}</p>}
    </form>
  );
}

export function RunCostCard({
  taskId,
  runCount,
}: {
  taskId: string;
  /** Looks again when a run has finished. */
  runCount: number;
}) {
  const [costs, setCosts] = useState<TaskCosts>();
  const path = `/tasks/${encodeURIComponent(taskId)}/cost`;
  useEffect(() => {
    let current = true;
    api<TaskCosts>(path)
      .then((data) => current && setCosts(data))
      // Only information: the task works without it.
      .catch(() => {});
    return () => {
      current = false;
    };
  }, [path, runCount]);
  if (!costs) return null;
  const { forecast, last, limit } = costs;
  return (
    <section className="run-cost" aria-labelledby="run-cost-title">
      <h3 id="run-cost-title">What a run costs</h3>
      <p>{forecastText(forecast)}</p>
      {last && forecast && forecast.runs > 1 && (
        <p>The last one: {runCostText(last)}.</p>
      )}
      <LimitForm
        key={JSON.stringify(limit)}
        limit={limit}
        onSave={async (next) =>
          setCosts(await api<TaskCosts>(path, 'PUT', { limit: next }))
        }
      />
    </section>
  );
}
