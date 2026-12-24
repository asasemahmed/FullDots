// The morning brief at the top of the Inbox, until its owner has read it.
import { Check, Sun } from 'lucide-react';
import type { Brief, BriefLine, BriefList } from '../../shared/brief';
import { api } from '../api';
import { ActionButton, useAttempt } from '../inbox/parts';
import { whenText } from '../schedule/ScheduleFields';
import './brief.css';

const timeText = (at: number) =>
  new Date(at).toLocaleTimeString(undefined, {
    hour: '2-digit',
    minute: '2-digit',
  });

function Lines({
  title,
  list: { lines, count },
  more,
  planned = false,
  onOpenThread,
}: {
  title: string;
  list: BriefList;
  /** Where the lines are that do not fit. */
  more: string;
  planned?: boolean;
  onOpenThread: (threadId: string) => void;
}) {
  if (!count) return null;
  const text = (line: BriefLine) => (
    <>
      {line.title && <strong>{line.title}</strong>}
      {line.title && ': '}
      {line.text}
    </>
  );
  return (
    <section>
      <h4>{title}</h4>
      <ul>
        {lines.map((line, index) => (
          <li key={index}>
            {planned && (
              <time dateTime={new Date(line.at).toISOString()}>
                {timeText(line.at)}
              </time>
            )}
            {line.threadId ? (
              <button
                type="button"
                title="Open the conversation"
                onClick={() => onOpenThread(line.threadId!)}
              >
                {text(line)}
              </button>
            ) : (
              <span>{text(line)}</span>
            )}
          </li>
        ))}
      </ul>
      {count > lines.length && (
        <p>
          and {count - lines.length} more {more}
        </p>
      )}
    </section>
  );
}

export function BriefCard({
  brief,
  needsYou,
  onOpenThread,
  onChanged,
}: {
  brief: Brief;
  needsYou: number;
  onOpenThread: (threadId: string) => void;
  /** After it was closed. */
  onChanged: () => Promise<void> | void;
}) {
  const { error, attempt } = useAttempt();
  const quiet = !needsYou && !brief.finished.count && !brief.today.count;
  return (
    <section
      className="approval-card inbox-card brief-card"
      aria-labelledby="brief-title"
    >
      <div className="brief-head">
        <h3 id="brief-title">
          <Sun size={17} aria-hidden="true" />
          Your morning brief
        </h3>
        <time dateTime={new Date(brief.at).toISOString()}>
          {whenText(brief.at)}
        </time>
      </div>
      {needsYou > 0 && (
        <p className="brief-needs">
          {needsYou === 1 ? 'One thing needs' : `${needsYou} things need`} you.
          You find {needsYou === 1 ? 'it' : 'them'} below.
        </p>
      )}
      <Lines
        title={`Finished since ${whenText(brief.since)}`}
        list={brief.finished}
        more="under Finished work"
        onOpenThread={onOpenThread}
      />
      <Lines
        title="Planned for today"
        list={brief.today}
        more="in Scheduled and activity"
        planned
        onOpenThread={onOpenThread}
      />
      {quiet && <p>Everything in this brief is done.</p>}
      <div className="approval-footer">
        <div className="approval-buttons">
          <ActionButton
            label="Got it"
            busyLabel="Closing…"
            icon={<Check size={14} aria-hidden="true" />}
            onAction={attempt(async () => {
              await api('/brief/close', 'POST');
              await onChanged();
            })}
          />
        </div>
      </div>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
