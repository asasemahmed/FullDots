// Under the reply of a Dot that set up a team or new Dots: the way to them, for their first job.
import { useEffect } from 'react';
import type { SetUpStart } from '../../shared/managing';
import './managing.css';

export function SetUpCard({
  start: { is, name },
  onOpen,
  onShow,
}: {
  start: SetUpStart;
  onOpen: () => void;
  /** It comes after the reply, once the team is in the list. */
  onShow?: () => void;
}) {
  useEffect(() => onShow?.(), []);
  const label = is === 'team' ? 'Open the team' : `Open ${name}`;
  return (
    <section className="connect-card" aria-label={label}>
      <div className="connect-head">
        <div>
          <strong>{name}</strong>
          <span>
            {is === 'team'
              ? 'Your team is ready. Give it its first job.'
              : 'Your new Dot is ready. Give it its first job.'}
          </span>
        </div>
        <button type="button" className="connect-button" onClick={onOpen}>
          {label}
        </button>
      </div>
    </section>
  );
}
