// What the Dots use and what it costs: one number, the days behind it, and where it went. Costs come
// from the prices the owner entered; tokens without a price are said, never guessed.
import { useCallback, useMemo, useState } from 'react';
import { CircleAlert, Users } from 'lucide-react';
import { api } from '../api';
import { ModelPrices } from '../costs/ModelPrices';
import { useLiveRefresh } from '../live-refresh';
import { Mascot, dotLook } from '../Mascot';
import { SideColumn, SideItem } from '../pages/Page';
import {
  tokenText,
  type DailySpend,
  type ModelSpend,
} from '../../shared/costs';
import type { Dot, DotSpend } from '../../shared/types';
import { Budgets } from './Budgets';
import {
  lastDays,
  sumCostText,
  sumUsage,
  type Breakdown,
  type UsageSum,
} from './usage-summary';
import './usage.css';

export interface UsageData {
  warnAt: number;
  dots: DotSpend[];
  models: ModelSpend[];
  daily: DailySpend[];
}
type Measure = 'cost' | 'tokens';

const BREAKDOWNS: { id: Breakdown; label: string }[] = [
  { id: 'dot', label: 'Dot' },
  { id: 'model', label: 'Model' },
  { id: 'day', label: 'Day' },
];

/** A UTC day as people write it. */
const dayText = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

function Choice<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="page-choice" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={value === option.id}
          onClick={() => onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function DayChart({ days, measure }: { days: UsageSum[]; measure: Measure }) {
  const [at, setAt] = useState<number>();
  const value = (sum: UsageSum) =>
    measure === 'cost' ? (sum.cost.amount ?? 0) : sum.tokens;
  const top = Math.max(...days.map(value));
  const text = (sum: UsageSum) =>
    measure === 'cost' ? sumCostText(sum) : `${tokenText(sum.tokens)} tokens`;
  const peak = days.reduce((a, b) => (value(b) > value(a) ? b : a));
  const hovered = at === undefined ? undefined : days[at];
  return (
    <figure className="usage-chart">
      <div
        className="usage-bars"
        role="img"
        aria-label={
          top
            ? `${measure === 'cost' ? 'Cost' : 'Tokens'} per day. The most was ${text(peak)} on ${dayText(peak.key)}. The table below by day has every number.`
            : 'Nothing used on these days.'
        }
        onPointerLeave={() => setAt(undefined)}
      >
        {days.map((day, index) => (
          <span
            key={day.key}
            className="usage-day"
            data-on={at === index}
            onPointerEnter={() => setAt(index)}
          >
            <span
              className="usage-day-bar"
              style={{ height: `${top ? (value(day) / top) * 100 : 0}%` }}
            />
          </span>
        ))}
        {hovered && (
          <span
            className="usage-tip"
            style={{
              left: `clamp(70px, ${((at! + 0.5) / days.length) * 100}%, calc(100% - 70px))`,
            }}
          >
            <strong>{text(hovered)}</strong>
            {dayText(hovered.key)}
          </span>
        )}
      </div>
      <figcaption>
        <span>{dayText(days[0]!.key)}</span>
        {top > 0 && (
          <span>
            Most: {text(peak)}, {dayText(peak.key)}
          </span>
        )}
        <span>Today</span>
      </figcaption>
    </figure>
  );
}

/** The page for data that is already there. */
export function UsageView({
  data,
  dots,
  onReload,
  now = Date.now(),
}: {
  data: UsageData;
  dots: Dot[];
  onReload: () => void;
  now?: number;
}) {
  const [dotId, setDotId] = useState<string>();
  const [range, setRange] = useState(30);
  const [picked, setPicked] = useState<Measure>();
  const [by, setBy] = useState<Breakdown>('dot');
  const nameOf = (id: string) => dots.find((dot) => dot.id === id)?.name;
  // Without any price there is no cost to draw, so the page starts with tokens.
  const measure =
    picked ?? (data.daily.some((used) => used.cost) ? 'cost' : 'tokens');

  const all = useMemo(
    () => sumUsage(data.dots, data.daily, lastDays(range, now), 'dot'),
    [data, range, now],
  );
  const used = dotId
    ? data.dots.filter((dot) => dot.dotId === dotId)
    : data.dots;
  const days = lastDays(range, now);
  const total = sumUsage(used, data.daily, days, 'all')[0]!;
  const perDay = sumUsage(used, data.daily, days, 'day');
  const rows = sumUsage(used, data.daily, days, by).filter(
    (row) => row.tokens || row.turns,
  );
  if (by === 'day') rows.reverse();
  const most = Math.max(1, ...rows.map((row) => row.tokens));

  return (
    <main className="main-content usage-page">
      <SideColumn title="Usage">
        <SideItem
          icon={<Users size={16} aria-hidden />}
          label="All Dots"
          count={tokenText(all.reduce((sum, row) => sum + row.tokens, 0))}
          active={!dotId}
          onClick={() => setDotId(undefined)}
        />
        <h3 className="side-heading">Dots</h3>
        {dots.map((dot) => (
          <SideItem
            key={dot.id}
            icon={
              <Mascot
                identity={dot.id}
                {...dotLook(dot)}
                name={dot.name}
                small
                decorative
              />
            }
            label={dot.name}
            count={tokenText(
              all.find((row) => row.key === dot.id)?.tokens ?? 0,
            )}
            active={dotId === dot.id}
            onClick={() => setDotId(dot.id)}
          />
        ))}
      </SideColumn>
      <header className="page-top">
        <h1>{(dotId && nameOf(dotId)) || 'Usage'}</h1>
        <div className="usage-choices">
          <Choice
            label="Show"
            value={measure}
            options={[
              { id: 'cost', label: 'Cost' },
              { id: 'tokens', label: 'Tokens' },
            ]}
            onChange={setPicked}
          />
          <Choice
            label="Days"
            value={range}
            options={[
              { id: 7, label: '7 days' },
              { id: 30, label: '30 days' },
            ]}
            onChange={setRange}
          />
        </div>
      </header>

      <section className="usage-main" aria-label="In these days">
        <div className="usage-lead">
          <strong>
            {measure === 'cost' ? sumCostText(total) : tokenText(total.tokens)}
          </strong>
          <span>
            {measure === 'cost'
              ? total.cost.unpricedTokens > 0
                ? `${tokenText(total.cost.unpricedTokens)} tokens have no price yet. Enter one under Model prices.`
                : 'An estimate from the prices you entered. Your provider’s bill decides.'
              : `tokens in the last ${range} days`}
          </span>
        </div>
        <DayChart days={perDay} measure={measure} />
        <dl className="usage-facts">
          <div>
            <dt>Input</dt>
            <dd>{tokenText(total.input)}</dd>
          </div>
          <div>
            <dt>Read from cache</dt>
            <dd>
              {total.measured > 0
                ? `${Math.round((total.cached / total.measured) * 100)}%`
                : '–'}
            </dd>
          </div>
          <div>
            <dt>Output</dt>
            <dd>{tokenText(total.output)}</dd>
          </div>
          <div>
            <dt>Turns</dt>
            <dd>{total.turns.toLocaleString()}</dd>
          </div>
        </dl>
      </section>

      <section className="usage-panel" aria-labelledby="breakdown-heading">
        <div className="usage-panel-head">
          <h2 id="breakdown-heading">Where it went</h2>
          <Choice
            label="Break down by"
            value={by}
            options={BREAKDOWNS}
            onChange={setBy}
          />
        </div>
        {rows.length ? (
          <div className="usage-table-scroll">
            <table className="usage-table">
              <thead>
                <tr>
                  <th scope="col">
                    {BREAKDOWNS.find((item) => item.id === by)!.label}
                  </th>
                  <th scope="col">Tokens</th>
                  <th scope="col">Cost</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.key}>
                    <th scope="row">
                      {by === 'dot'
                        ? (nameOf(row.key) ?? 'Dot')
                        : by === 'day'
                          ? dayText(row.key)
                          : (row.name ?? 'Older use, model not kept')}
                      <span
                        className="usage-share"
                        style={{ width: `${(row.tokens / most) * 100}%` }}
                      />
                    </th>
                    <td>{tokenText(row.tokens)}</td>
                    <td>{sumCostText(row)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="automations-empty">
            Nothing used in these days. Tokens appear here after a turn.
          </p>
        )}
      </section>
      <Budgets
        usage={used}
        warnAt={data.warnAt}
        dotName={(id) => nameOf(id) ?? 'Dot'}
        onSaved={onReload}
      />
      <section className="usage-panel">
        <ModelPrices models={data.models} onSaved={onReload} />
      </section>
    </main>
  );
}

export function UsagePage({ dots }: { dots: Dot[] }) {
  const [data, setData] = useState<UsageData>();
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      api<UsageData>('/usage')
        .then((next) => {
          setData(next);
          setError('');
        })
        .catch((e) => setError(e.message)),
    [],
  );
  useLiveRefresh(load, ['usage.updated', 'turn.finished']);
  return (
    <>
      {error && (
        <p className="automations-error" role="alert">
          <CircleAlert size={15} aria-hidden /> {error}
        </p>
      )}
      {data && (
        <UsageView data={data} dots={dots} onReload={() => void load()} />
      )}
    </>
  );
}
