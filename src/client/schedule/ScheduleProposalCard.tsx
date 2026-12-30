// Under a reply that proposes a schedule: what the Dot will do and when, and the button that turns it on.
import { createContext, useContext, useState } from 'react';
import { CalendarClock, Check } from 'lucide-react';
import type { ScheduleProposal } from '../../shared/schedule-proposal';
import type { ListedTask } from '../../shared/types';
import { flowHash } from '../app-hash';
import { repeatText } from '../TaskPresentation';
import { SCHEDULE_KINDS } from './kinds';

export interface ChatSchedules {
  /** The scheduled work of this chat. */
  tasks: readonly ListedTask[];
  turnOn(proposal: ScheduleProposal): Promise<void>;
  /** Opens the form with everything filled in. */
  change(proposal: ScheduleProposal): void;
}

export const SchedulesContext = createContext<ChatSchedules | undefined>(
  undefined,
);

/** What became of the proposal. The owner may have changed the time since. */
const taskOf = (tasks: readonly ListedTask[], proposal: ScheduleProposal) =>
  tasks.find(
    ({ kind, prompt, status }) =>
      kind === proposal.kind &&
      prompt === proposal.prompt &&
      status !== 'cancelled',
  );

const stateOf = ({ status, nextRunAt }: ListedTask) =>
  status === 'paused'
    ? 'Paused'
    : nextRunAt || status === 'running' || status === 'queued'
      ? 'On'
      : 'Stopped';

export function ScheduleProposalCard({
  proposal,
}: {
  proposal: ScheduleProposal;
}) {
  const chat = useContext(SchedulesContext);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!chat) return null;
  const task = taskOf(chat.tasks, proposal);
  const { label, hint } = SCHEDULE_KINDS[proposal.kind];
  const turnOn = async () => {
    setBusy(true);
    setError('');
    try {
      await chat.turnOn(proposal);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not turn it on.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="sched-card" aria-label="Proposed schedule">
      <h4>
        <CalendarClock size={14} aria-hidden="true" />
        {label} · {repeatText(task ?? proposal)}
      </h4>
      <p>{proposal.prompt}</p>
      {task ? (
        <p className="sched-card-on" role="status">
          <Check size={14} aria-hidden="true" />
          <span>
            {stateOf(task)}. You find it under{' '}
            <a href={flowHash(task.id)}>Flows</a>.
          </span>
        </p>
      ) : (
        <div>
          <button
            type="button"
            className="is-primary"
            disabled={busy}
            onClick={() => void turnOn()}
          >
            {busy ? 'Turning on…' : 'Turn on'}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => chat.change(proposal)}
          >
            Change
          </button>
          <small>{hint}</small>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
