// What a change of FullDots makes different, line by line: before and after, or just what is new or goes.
import { isMoved, type ChangeRow } from '../../shared/managing';
import { TextComparison } from '../TextComparison';
import { escapePreviewText } from '../visible-text';
import './managing.css';

/** A longer text is compared line by line. */
const SHORT = 80;

function Value({ row }: { row: ChangeRow }) {
  const before = escapePreviewText(row.before ?? '');
  const after = escapePreviewText(row.after ?? '');
  if (!isMoved(row)) return <>{after || before}</>;
  if (before.length > SHORT || after.length > SHORT)
    return (
      <TextComparison
        left={{ text: before, title: 'Before', only: 'Goes away' }}
        right={{ text: after, title: 'After', only: 'Is new' }}
      />
    );
  return (
    <>
      <span className="change-before">
        <small>Before</small> {before}
      </span>
      <span className="change-after">
        <small>After</small> {after}
      </span>
    </>
  );
}

export function ChangeRows({ rows }: { rows: readonly ChangeRow[] }) {
  return (
    <dl className="change-rows">
      {rows.map((row) => (
        <div key={row.label} data-moved={isMoved(row) || undefined}>
          <dt>{row.label}</dt>
          <dd>
            <Value row={row} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
