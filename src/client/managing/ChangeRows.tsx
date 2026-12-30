// What a change of FullDots makes different, line by line: before and after, or just what is new or goes.
import { useState } from 'react';
import { isMoved, type ChangeRow } from '../../shared/managing';
import { TextComparison } from '../TextComparison';
import { escapePreviewText } from '../visible-text';
import './managing.css';

/** A longer text is compared line by line. */
const SHORT = 80;
/** A text longer than this shows its start first, so that a card with several roles stays short. */
const LONG = 400;
const START = 280;

/** The start of a long text, with a button for the rest. */
function Folded({ text, what }: { text: string; what: string }) {
  const [open, setOpen] = useState(false);
  const start = Array.from(text).slice(0, START).join('').trimEnd();
  return (
    <>
      {open ? text : `${start}…`}
      <button
        type="button"
        className="approval-link"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        {open ? 'Show less' : `Show the whole ${what}`}
      </button>
    </>
  );
}

function Value({ row, fold }: { row: ChangeRow; fold: boolean }) {
  const before = escapePreviewText(row.before ?? '');
  const after = escapePreviewText(row.after ?? '');
  if (!isMoved(row)) {
    const text = after || before;
    return fold && text.length > LONG ? (
      <Folded text={text} what={row.label === 'Role' ? 'role' : 'text'} />
    ) : (
      <>{text}</>
    );
  }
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

export function ChangeRows({
  rows,
  fold = false,
}: {
  rows: readonly ChangeRow[];
  /** Shows only the start of a long text until the owner asks for the rest. */
  fold?: boolean;
}) {
  return (
    <dl className="change-rows">
      {rows.map((row) => (
        <div key={row.label} data-moved={isMoved(row) || undefined}>
          <dt>{row.label}</dt>
          <dd>
            <Value row={row} fold={fold} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
