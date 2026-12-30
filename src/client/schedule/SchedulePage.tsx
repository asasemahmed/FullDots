// The week of the Dots: what ran on each day, and what will. The same work as in Flows, by time.
import { useCallback, useState } from 'react';
import { Bell, ChevronLeft, ChevronRight, Workflow } from 'lucide-react';
import type { Reminders } from '../../shared/reminders';
import type { Dot, RunMark, State, WorkspaceState } from '../../shared/types';
import { api } from '../api';
import { TaskDetail, type Mutate } from '../flows/TaskDetail';
import { useLiveRefresh } from '../live-refresh';
import { Mascot, dotLook } from '../Mascot';
import { taskTitle } from '../TaskPresentation';
import {
  nextUp,
  untilText,
  weekDays,
  weekEntries,
  type WeekEntry,
} from './week-model';
import './week.css';

const clock = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });
const date = (at: number, options: Intl.DateTimeFormatOptions) =>
  new Date(at).toLocaleDateString(undefined, options);
const statusText = (status: string) =>
  status === 'completed'
    ? 'worked'
    : status === 'failed' || status === 'interrupted'
      ? 'failed'
      : status;

export function SchedulePage({
  state,
  workspace,
  reminders,
  mutate,
  onOpenThread,
  onOpenInbox,
  onFlows,
}: {
  state: State;
  workspace: WorkspaceState;
  reminders?: Reminders;
  mutate: Mutate;
  onOpenThread: (id: string) => void;
  onOpenInbox: () => void;
  onFlows: () => void;
}) {
  const [offset, setOffset] = useState(0);
  const [runs, setRuns] = useState<RunMark[]>([]);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string>();
  const load = useCallback(
    () =>
      api<{ runs: RunMark[] }>('/runs')
        .then((listed) => {
          setRuns(listed.runs);
          setError('');
        })
        .catch((e) => setError(e.message)),
    [],
  );
  useLiveRefresh(load, ['task.changed', 'workspace.changed']);

  const now = Date.now();
  const days = weekDays(offset, now);
  const coming = reminders?.coming ?? [];
  const week = weekEntries(
    state.tasks,
    runs,
    [...(reminders?.due ?? []), ...coming],
    days,
  );
  const next = nextUp(state.tasks, coming);
  const task = state.tasks.find((item) => item.id === open);
  const dotOf = (entry: WeekEntry): Dot | undefined => {
    const id =
      entry.reminder?.dotId ??
      workspace.conversations.find((chat) => chat.id === entry.task?.threadId)
        ?.dotId;
    return workspace.dots.find((dot) => dot.id === id);
  };
  const face = (entry: WeekEntry) => {
    const dot = dotOf(entry);
    return dot && !entry.reminder ? (
      <Mascot
        identity={dot.id}
        {...dotLook(dot)}
        name={dot.name}
        small
        decorative
      />
    ) : (
      <Bell size={14} aria-hidden />
    );
  };
  const title = (entry: WeekEntry) =>
    entry.reminder?.text ?? taskTitle(entry.task!) ?? '';
  const choose = (entry: WeekEntry) =>
    entry.task
      ? setOpen(open === entry.task.id ? undefined : entry.task.id)
      : onOpenInbox();

  return (
    <main className="main-content week-page">
      <header className="page-top">
        <div>
          <h1>Schedule</h1>
          <p>What your Dots did this week, and what they do next.</p>
        </div>
        <button type="button" onClick={onFlows}>
          <Workflow size={15} aria-hidden /> Change it in Flows
        </button>
      </header>
      {error && (
        <p className="chat-error" role="alert">
          {error}
        </p>
      )}
      <div className="week-bar">
        <button
          type="button"
          className="icon-button"
          aria-label="The week before"
          onClick={() => setOffset(offset - 1)}
        >
          <ChevronLeft size={16} aria-hidden />
        </button>
        <button
          type="button"
          className="week-today"
          disabled={!offset}
          onClick={() => setOffset(0)}
        >
          This week
        </button>
        <button
          type="button"
          className="icon-button"
          aria-label="The week after"
          onClick={() => setOffset(offset + 1)}
        >
          <ChevronRight size={16} aria-hidden />
        </button>
        <strong role="status">
          {date(days[0]!, { day: 'numeric', month: 'short' })} –{' '}
          {date(days[6]!, {
            day: 'numeric',
            month: 'short',
            year: 'numeric',
          })}
        </strong>
      </div>
      <div className="week-shell">
        <ol className="week-grid">
          {week.map((entries, index) => {
            const day = days[index]!;
            const today = now >= day && now < days[index + 1]!;
            return (
              <li
                key={day}
                className="week-day"
                aria-current={today ? 'date' : undefined}
                data-past={now >= days[index + 1]! || undefined}
                data-empty={!entries.length || undefined}
              >
                <h2>
                  {date(day, { weekday: 'short' })}{' '}
                  <strong>{new Date(day).getDate()}</strong>
                </h2>
                {entries.map((entry) => (
                  <button
                    key={entry.key}
                    type="button"
                    className="week-entry"
                    aria-expanded={
                      entry.task ? open === entry.task.id : undefined
                    }
                    data-status={entry.status}
                    title={title(entry)}
                    onClick={() => choose(entry)}
                  >
                    <span className="week-when">
                      <span className="week-face">{face(entry)}</span>
                      {clock(entry.at)}
                      {entry.count > 1 && <small>×{entry.count}</small>}
                    </span>
                    <span className="week-what">{title(entry)}</span>
                    {entry.status && (
                      <span className="sb-sr">
                        , {statusText(entry.status)}
                      </span>
                    )}
                  </button>
                ))}
              </li>
            );
          })}
        </ol>
        <section className="week-next" aria-labelledby="week-next-title">
          <h2 id="week-next-title">Next up</h2>
          {next.length ? (
            <ol>
              {next.map((entry) => (
                <li key={entry.key}>
                  <button type="button" onClick={() => choose(entry)}>
                    <span className="week-face">{face(entry)}</span>
                    <span className="week-next-text">
                      <span>{title(entry)}</span>
                      <small>{untilText(entry.at, now)}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p>Nothing is planned. Ask a Dot to do something every morning.</p>
          )}
        </section>
      </div>
      {task && (
        <TaskDetail
          key={task.id}
          task={task}
          dots={workspace.dots}
          settings={state.settings}
          mutate={mutate}
          onOpenThread={onOpenThread}
        />
      )}
    </main>
  );
}
