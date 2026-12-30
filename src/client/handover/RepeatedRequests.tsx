// "What you ask again and again": requests that come back in the owner's chats, to hand over for good.
import { useCallback, useEffect, useRef, useState } from 'react';
import type { HandoverReport, RepeatedRequest } from '../../shared/handover';
import { api } from '../api';
import './handover.css';

const day = (at: number) =>
  new Date(at).toLocaleDateString(undefined, { dateStyle: 'medium' });

function Repeated({
  request,
  onPrompt,
  onTask,
  onDismiss,
}: {
  request: RepeatedRequest;
  onPrompt: () => void;
  onTask?: () => void;
  onDismiss: () => void;
}) {
  const { text, count, messages } = request;
  return (
    <li>
      <span className="ho-count">
        {count} times, last on {day(messages[0]!.at)}
      </span>
      <p className="ho-text">{text}</p>
      <details>
        <summary>Show the messages</summary>
        <ul>
          {messages.map((message) => (
            <li key={message.threadId}>
              <small>
                {day(message.at)} · {message.title}
              </small>
              {message.text}
            </li>
          ))}
        </ul>
        {count > messages.length && (
          <small>And {count - messages.length} older ones.</small>
        )}
      </details>
      <div className="ho-actions">
        <button type="button" onClick={onPrompt}>
          Save as a prompt
        </button>
        {onTask && (
          <button type="button" onClick={onTask}>
            Make it a task
          </button>
        )}
        <button type="button" className="ho-dismiss" onClick={onDismiss}>
          Not this one
        </button>
      </div>
    </li>
  );
}

export function RepeatedRequests({
  prompts,
  onPrompt,
  onTask,
}: {
  /** How many prompts are saved; a new one takes its request off the list. */
  prompts: number | undefined;
  onPrompt: (text: string) => void;
  /** Opens the task form in the newest chat that asked for it. */
  onTask?: (text: string, threadId: string) => void;
}) {
  const [report, setReport] = useState<HandoverReport>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const look = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      setReport(await api<HandoverReport>('/handover', 'POST', {}));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Could not look.');
    } finally {
      setBusy(false);
    }
  }, []);
  const looked = useRef(false);
  looked.current = !!report;
  useEffect(() => {
    if (looked.current) void look();
  }, [prompts, look]);
  const dismiss = async (text: string) => {
    setError('');
    try {
      await api('/handover/dismissed', 'POST', { text });
      await look();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Could not leave it out.',
      );
    }
  };
  return (
    <section className="ho" aria-labelledby="ho-title">
      <div className="pr-head">
        <div>
          <h3 id="ho-title">What you ask again and again</h3>
          <p>
            Compares the first messages of your chats, also imported ones, and
            shows what comes back. It happens on this computer, without a model.
          </p>
        </div>
        <button
          type="button"
          className="pr-add"
          disabled={busy}
          onClick={() => void look()}
        >
          {busy ? 'Looking…' : report ? 'Look again' : 'Look through my chats'}
        </button>
      </div>
      {error && (
        <p className="pr-error" role="alert">
          {error}
        </p>
      )}
      <div role="status">
        {report && !report.requests.length && (
          <p className="pr-hint">
            Nothing came back three times or more.{' '}
            {report.chats === 1
              ? 'Only 1 chat was compared.'
              : `${report.chats} chats were compared.`}
          </p>
        )}
      </div>
      {report && report.requests.length > 0 && (
        <ul className="ho-list">
          {report.requests.map((request) => (
            <Repeated
              key={request.text}
              request={request}
              onPrompt={() => onPrompt(request.text)}
              onTask={
                onTask &&
                (() => onTask(request.text, request.messages[0]!.threadId))
              }
              onDismiss={() => void dismiss(request.text)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
