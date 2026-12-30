import { Fragment, useState } from 'react';
import { chartTable, type ChartPart } from '../../shared/reply-parts/parts';
import { betterAsTable, ChartHead, seriesColor } from './ChartHead';
import { TableView } from './TableView';
import { directionOf } from './direction';
import { withUnit } from './numbers';

/** A longer chart opens on request: it would push the rest of the reply away. */
const FIRST_BARS = 20;

/** Lying bars, so that long names have room. Every value is written next to its bar. */
export function BarChart({ part }: { part: ChartPart }) {
  const { labels, series, unit } = part;
  const [all, setAll] = useState(false);
  if (betterAsTable(part)) return <TableView part={chartTable(part)} />;
  const values = series.flatMap(({ points }) =>
    points.flatMap(({ value }) => value ?? []),
  );
  const least = Math.min(0, ...values);
  const span = Math.max(0, ...values) - least || 1;
  const percent = (value: number) => `${(value / span) * 100}%`;
  const few = Math.floor(FIRST_BARS / series.length);
  const shown = all || labels.length <= few + 2 ? labels : labels.slice(0, few);
  return (
    <figure className="drawing drawing-chart" dir={directionOf(part)}>
      <ChartHead part={part} />
      <table className="drawing-bars">
        <tbody>
          {shown.map((label, row) => (
            <Fragment key={row}>
              {series.map(({ name, points }, at) => {
                const { value, text } = points[row]!;
                return (
                  <tr
                    key={at}
                    className={at ? undefined : 'is-first'}
                    title={series.length > 1 ? name : undefined}
                  >
                    {!at && (
                      <th scope="row" rowSpan={series.length}>
                        <span>{label}</span>
                      </th>
                    )}
                    <td className="drawing-track">
                      {value !== null && (
                        <i
                          className={value < 0 ? 'is-below' : undefined}
                          style={{
                            insetInlineStart: percent(
                              Math.min(value, 0) - least,
                            ),
                            inlineSize: percent(Math.abs(value)),
                            background: seriesColor(at),
                          }}
                        />
                      )}
                    </td>
                    <td className="is-number">
                      {series.length > 1 && (
                        <span className="drawing-hidden">{name}: </span>
                      )}
                      <bdi>{value === null ? text : withUnit(value, unit)}</bdi>
                    </td>
                  </tr>
                );
              })}
            </Fragment>
          ))}
        </tbody>
      </table>
      {shown.length < labels.length && (
        <button
          type="button"
          className="drawing-more"
          onClick={() => setAll(true)}
        >
          Show all {labels.length}
        </button>
      )}
    </figure>
  );
}
