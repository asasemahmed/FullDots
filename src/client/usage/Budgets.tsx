// The daily token budget of each Dot, with what it used today.
import { useState } from 'react';
import { api } from '../api';
import { costText, tokenText } from '../../shared/costs';
import type { DotSpend } from '../../shared/types';
import '../automations.css';

function BudgetEditor({
  usage,
  onSaved,
}: {
  usage: DotSpend;
  onSaved: (next: DotSpend) => void;
}) {
  const [value, setValue] = useState(usage.budget ? String(usage.budget) : '');
  const [error, setError] = useState('');
  const save = (dailyTokens: number | null) =>
    api<DotSpend>(`/usage/${usage.dotId}/budget`, 'PUT', { dailyTokens })
      .then((next) => {
        setError('');
        onSaved(next);
      })
      .catch((e) => setError(e.message));
  return (
    <form
      className="usage-budget"
      onSubmit={(e) => {
        e.preventDefault();
        void save(value.trim() ? Number(value) : null);
      }}
    >
      <label>
        <span className="usage-vh">Daily token budget</span>
        <input
          type="number"
          min={1000}
          step={1000}
          inputMode="numeric"
          placeholder="No budget"
          title="Daily token budget"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <button type="submit" className="ghost-button">
        Save
      </button>
      {error && (
        <span className="usage-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}

/** What the tokens cost, from the prices the owner entered. */
function CostLine({ usage }: { usage: DotSpend }) {
  const { today, month } = usage.cost;
  const text = costText(month);
  if (!usage.month && !month.unreportedTurns) return null;
  return (
    <span
      className="usage-cost"
      title="An estimate from the prices you entered. Your provider's bill decides."
    >
      {text === 'cost unknown'
        ? 'Cost unknown'
        : `${costText(today)} today · ${text} month`}
    </span>
  );
}

export function Budgets({
  usage,
  warnAt,
  dotName,
  onSaved,
}: {
  usage: DotSpend[];
  warnAt: number;
  dotName: (id: string) => string;
  onSaved: () => void;
}) {
  return (
    <section className="usage-panel" aria-labelledby="budgets-heading">
      <h2 id="budgets-heading">Daily budgets</h2>
      {!usage.length ? (
        <p className="automations-empty">
          No model use recorded yet. Each Dot&apos;s tokens appear here after
          its first turn.
        </p>
      ) : (
        <ul className="usage-list">
          {usage.map((item) => {
            const limit = item.budget ?? warnAt;
            const share = Math.min(1, item.today / limit);
            const unreported = item.days.some((day) => day.unreportedTurns);
            return (
              <li key={item.dotId} className="usage-row">
                <strong className="usage-name">{dotName(item.dotId)}</strong>
                <div
                  className="usage-bar"
                  role="meter"
                  aria-label={`${dotName(item.dotId)} tokens today`}
                  aria-valuemin={0}
                  aria-valuemax={limit}
                  aria-valuenow={item.today}
                  data-over={item.today >= limit}
                >
                  <span style={{ width: `${share * 100}%` }} />
                </div>
                <span className="usage-numbers">
                  {tokenText(item.today)} today · {tokenText(item.month)} month
                  <CostLine usage={item} />
                </span>
                {unreported && (
                  <span className="usage-note">
                    Some turns used a provider that reports no usage; they are
                    not counted.
                  </span>
                )}
                <BudgetEditor usage={item} onSaved={onSaved} />
              </li>
            );
          })}
        </ul>
      )}
      <p className="automations-hint">
        The owner is warned once a day when a Dot passes {tokenText(warnAt)}{' '}
        tokens. Over its budget, a Dot&apos;s background work waits until
        tomorrow; chat still works.
      </p>
    </section>
  );
}
