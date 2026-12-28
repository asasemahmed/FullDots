import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { TablePart } from '../../shared/reply-parts/parts';
import { directionOf } from './direction';
import { canBeSorted, isNumberColumn, sortedRows } from './numbers';

/** With fewer rows there is nothing to sort. */
const SORT_FROM = 3;
/** So short a text stays on one line, such as a date. */
const SHORT = 12;

export function TableView({
  part,
  growing = false,
}: {
  part: TablePart;
  /** Rows are still being written. */
  growing?: boolean;
}) {
  const { title, columns, rows } = part;
  const [sort, setSort] = useState<{ column: number; down: boolean }>();
  const cells = columns.map((_, column) => rows.map((row) => row[column]!));
  const numbers = cells.map(isNumberColumn);
  const sortable = cells.map(
    (all) => !growing && rows.length >= SORT_FROM && canBeSorted(all),
  );
  const canSort = !!sort && !!sortable[sort.column];
  const order = useMemo(
    () =>
      sort && canSort
        ? sortedRows(
            rows.map((row) => row[sort.column]!),
            sort.down,
          )
        : rows.map((_, at) => at),
    [rows, sort, canSort],
  );
  // Up, down, and back to the order of the Dot.
  const next = (column: number) =>
    setSort(
      sort?.column !== column
        ? { column, down: false }
        : sort.down
          ? undefined
          : { column, down: true },
    );
  return (
    <figure className="drawing" dir={directionOf(part)}>
      {title && <figcaption>{title}</figcaption>}
      <div
        className="drawing-scroll"
        role="region"
        aria-label={title || 'Table'}
        tabIndex={0}
      >
        <table className="drawing-table">
          <thead>
            <tr>
              {columns.map((column, at) => {
                const sorted =
                  canSort && sort?.column === at ? sort : undefined;
                const Arrow = sorted?.down ? ArrowDown : ArrowUp;
                return (
                  <th
                    key={at}
                    scope="col"
                    className={numbers[at] ? 'is-number' : undefined}
                    aria-sort={
                      sorted && (sorted.down ? 'descending' : 'ascending')
                    }
                  >
                    {sortable[at] && column ? (
                      <button
                        type="button"
                        className={sorted ? 'is-sorted' : undefined}
                        title={`Sort by ${column}`}
                        onClick={() => next(at)}
                      >
                        {column}
                        <Arrow size={12} aria-hidden="true" />
                      </button>
                    ) : (
                      column
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {order.map((at) => (
              <tr key={at}>
                {rows[at]!.map((text, column) => (
                  <td
                    key={column}
                    className={
                      numbers[column]
                        ? 'is-number'
                        : text.length <= SHORT
                          ? 'is-short'
                          : undefined
                    }
                  >
                    <bdi>{text}</bdi>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
