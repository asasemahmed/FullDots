import type { ChartPart } from '../../shared/reply-parts/parts';
import { axisMarks, isLongUnit } from './numbers';

/** So many lines or colours can be told apart. */
const MAX_SERIES = 6;
/** Too much for a drawing, or no numbers that can be drawn: the table says more. */
export const betterAsTable = ({ series }: ChartPart) => {
  const values = series.flatMap(({ points }) =>
    points.flatMap(({ value }) => value ?? []),
  );
  return (
    series.length > MAX_SERIES ||
    !values.length ||
    // So large, or so close to each other, that an axis has no marks for them.
    new Set(axisMarks(values)).size < 2
  );
};
export const seriesColor = (at: number) => `var(--chart-${at + 1})`;

/** The title of a chart, and which colour is what. */
export function ChartHead({
  part: { title, unit, series, kind },
}: {
  part: ChartPart;
}) {
  const single = series.length === 1 ? series[0]!.name : '';
  const under = [
    title && single !== title && single,
    isLongUnit(unit) && unit,
  ].filter(Boolean);
  return (
    <figcaption>
      {title || single}
      {under.length > 0 && <small>{under.join(', ')}</small>}
      {series.length > 1 && (
        <ul className="drawing-legend">
          {series.map(({ name }, at) => (
            <li key={at}>
              <i
                className={kind === 'line' ? 'is-line' : undefined}
                style={{ background: seriesColor(at) }}
              />
              {name}
            </li>
          ))}
        </ul>
      )}
    </figcaption>
  );
}
