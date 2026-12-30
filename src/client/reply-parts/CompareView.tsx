import { Check } from 'lucide-react';
import type { ComparePart } from '../../shared/reply-parts/parts';
import { directionOf } from './direction';

export function CompareView({ part }: { part: ComparePart }) {
  const { criteria, options } = part;
  return (
    <figure className="drawing" dir={directionOf(part)}>
      <div
        className="drawing-scroll"
        role="region"
        aria-label="Comparison"
        tabIndex={0}
      >
        <table className="drawing-compare">
          <thead>
            <tr>
              <td />
              {options.map(({ name, note, best }, at) => (
                <th
                  key={at}
                  scope="col"
                  className={best ? 'is-best' : undefined}
                >
                  {name}
                  {best && (
                    <span className="drawing-best">
                      <Check size={12} aria-hidden="true" />
                      Recommended
                    </span>
                  )}
                  {note && <small>{note}</small>}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {criteria.map((criterion, row) => (
              <tr key={row}>
                <th scope="row">{criterion}</th>
                {options.map(({ values, best }, at) => (
                  <td key={at} className={best ? 'is-best' : undefined}>
                    <bdi>{values[row]}</bdi>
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
