// Two texts next to each other. Lines that differ are marked with a sign as well as a colour.
import { diffLines } from '../shared/line-diff';
import './text-comparison.css';

interface Side {
  text: string;
  title: string;
  /** What the sign at a line that only this side has says to a screen reader. */
  only: string;
}

export function TextComparison({ left, right }: { left: Side; right: Side }) {
  const cell = (line: string | undefined, sign?: string, label?: string) => (
    <td>
      {sign && line !== undefined && (
        <span className="text-comparison-sign" aria-label={label}>
          {sign}
        </span>
      )}
      {line}
    </td>
  );
  return (
    <div className="text-comparison">
      <table>
        <thead>
          <tr>
            <th scope="col">{left.title}</th>
            <th scope="col">{right.title}</th>
          </tr>
        </thead>
        <tbody>
          {diffLines(left.text, right.text).map((row, index) =>
            row.same ? (
              <tr key={index}>
                {cell(row.left)}
                {cell(row.right)}
              </tr>
            ) : (
              <tr key={index} className="is-different">
                {cell(row.left, '−', left.only)}
                {cell(row.right, '+', right.only)}
              </tr>
            ),
          )}
        </tbody>
      </table>
    </div>
  );
}
