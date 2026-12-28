import { useEffect, useRef, useState } from 'react';
import { chartTable, type ChartPart } from '../../shared/reply-parts/parts';
import { BarChart } from './BarChart';
import { betterAsTable, ChartHead, seriesColor } from './ChartHead';
import { TableView } from './TableView';
import { directionOf } from './direction';
import { axisMarks, withUnit } from './numbers';

const HEIGHT = 196;
const TOP = 12;
const BOTTOM = 26;
/** About the width of a letter in the small text of a chart. */
const LETTER = 6.6;
const widthOf = (text: string) => text.length * LETTER;
/** A longer name under the line is cut. */
const LONGEST = 24;

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(560);
  useEffect(() => {
    const element = ref.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(([entry]) => {
      const now = Math.round(entry!.contentRect.width);
      if (now) setWidth(now);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

export function LineChart({ part }: { part: ChartPart }) {
  const [asTable, setAsTable] = useState(false);
  if (betterAsTable(part)) return <TableView part={chartTable(part)} />;
  // One point is no line.
  if (part.labels.length < 2)
    return <BarChart part={{ ...part, kind: 'bars' }} />;
  return (
    <figure className="drawing drawing-chart" dir={directionOf(part)}>
      {asTable ? (
        <TableView part={chartTable(part)} />
      ) : (
        <>
          <ChartHead part={part} />
          <Plot part={part} />
        </>
      )}
      <button
        type="button"
        className="drawing-more"
        onClick={() => setAsTable(!asTable)}
      >
        {asTable ? 'Show chart' : 'Show numbers'}
      </button>
    </figure>
  );
}

function Plot({ part: { labels, series, unit, title } }: { part: ChartPart }) {
  const [ref, width] = useWidth();
  const [at, setAt] = useState<number>();
  const values = series.flatMap(({ points }) =>
    points.flatMap(({ value }) => value ?? []),
  );
  const marks = axisMarks(values);
  const markTexts = marks.map((mark) => withUnit(mark, unit));
  const last = series[0]!.points.at(-1)!.value;
  // The last value of a single line stands at its end.
  const end = series.length === 1 && last !== null ? withUnit(last, unit) : '';
  const left = Math.max(...markTexts.map(widthOf)) + 10;
  const right = end ? widthOf(end) + 16 : 14;
  const room = Math.max(40, width - left - right);
  const x = (index: number) => left + (index / (labels.length - 1)) * room;
  const y = (value: number) =>
    TOP +
    ((marks.at(-1)! - value) / (marks.at(-1)! - marks[0]!)) *
      (HEIGHT - TOP - BOTTOM);
  const names = labels.map((label) =>
    label.length > LONGEST ? `${label.slice(0, LONGEST - 1).trim()}…` : label,
  );
  // As many names under the line as fit next to each other.
  const step = Math.max(
    1,
    Math.ceil(
      ((Math.max(...names.map(widthOf)) + 14) * (labels.length - 1)) / room,
    ),
  );
  const within = (index: number) =>
    Math.min(labels.length - 1, Math.max(0, index));
  return (
    <div className="drawing-plot" ref={ref} dir="ltr">
      <svg
        width={width}
        height={HEIGHT}
        role="img"
        aria-label={
          title || series.map(({ name }) => name).join(', ') || 'Chart'
        }
        tabIndex={0}
        onPointerMove={(event) => {
          const box = event.currentTarget.getBoundingClientRect();
          const share = (event.clientX - box.left - left) / room;
          setAt(within(Math.round(share * (labels.length - 1))));
        }}
        onPointerLeave={() => setAt(undefined)}
        onBlur={() => setAt(undefined)}
        onKeyDown={(event) => {
          const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          if (!by) return;
          event.preventDefault();
          setAt(at === undefined ? 0 : within(at + by));
        }}
      >
        {marks.map((mark, index) => (
          <g key={mark}>
            <line
              className={mark === 0 ? 'is-zero' : undefined}
              x1={left}
              x2={left + room}
              y1={y(mark)}
              y2={y(mark)}
            />
            <text x={left - 8} y={y(mark) + 4} textAnchor="end">
              {markTexts[index]}
            </text>
          </g>
        ))}
        {names.map(
          (label, index) =>
            index % step === 0 && (
              <text
                key={index}
                x={x(index)}
                y={HEIGHT - 6}
                textAnchor={
                  x(index) + widthOf(label) / 2 > width
                    ? 'end'
                    : x(index) < widthOf(label) / 2
                      ? 'start'
                      : 'middle'
                }
              >
                {label}
              </text>
            ),
        )}
        {at !== undefined && (
          <line
            className="is-pointer"
            x1={x(at)}
            x2={x(at)}
            y1={TOP}
            y2={HEIGHT - BOTTOM}
          />
        )}
        {series.map(({ points }, index) => {
          const alone = (point: number) =>
            points[point - 1]?.value == null &&
            points[point + 1]?.value == null;
          return (
            <g key={index} style={{ color: seriesColor(index) }}>
              <path
                d={points
                  .map(({ value }, point) =>
                    value === null
                      ? ''
                      : `${points[point - 1]?.value == null ? 'M' : 'L'}${x(point).toFixed(1)} ${y(value).toFixed(1)}`,
                  )
                  .join('')}
              />
              {points.map(
                ({ value }, point) =>
                  value !== null &&
                  // Where the pointer is, at the end, and without a neighbour to draw a line to.
                  (point === at ||
                    (!!end && point === points.length - 1) ||
                    alone(point)) && (
                    <circle key={point} cx={x(point)} cy={y(value)} r={4.5} />
                  ),
              )}
            </g>
          );
        })}
        {end && last !== null && (
          <text className="is-end" x={left + room + 10} y={y(last) + 4}>
            {end}
          </text>
        )}
      </svg>
      {at !== undefined && (
        <div
          className="drawing-tip"
          role="status"
          style={{ left: Math.min(width - 70, Math.max(70, x(at))) }}
        >
          <span>{labels[at]}</span>
          {series.map(({ name, points }, index) => {
            const { value, text } = points[at]!;
            return (
              <span key={index}>
                {series.length > 1 && (
                  <i style={{ background: seriesColor(index) }} />
                )}
                <strong>
                  {value === null ? text || '–' : withUnit(value, unit)}
                </strong>
                {series.length > 1 && name}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}
