// What the chat shows while there is nothing to read yet: what the Dot is on, and the shape of a
// conversation that is still loading.
import { useEffect, useRef, useState } from 'react';
import { formatDuration } from '../ComputerActivity';
import './thinking.css';

/** Milliseconds spent running while this was on screen; stretches add up. */
export function useStopwatch(running: boolean): number {
  const [elapsed, setElapsed] = useState(0);
  const before = useRef(0);
  useEffect(() => {
    if (!running) return;
    const start = Date.now();
    const total = () => before.current + Date.now() - start;
    const timer = setInterval(() => setElapsed(total()), 500);
    return () => {
      clearInterval(timer);
      before.current = total();
      setElapsed(before.current);
    };
  }, [running]);
  return elapsed;
}

/** The line under the conversation while a Dot works and no text is arriving. */
export function WorkingLine({ label }: { label: string }) {
  const elapsed = formatDuration(useStopwatch(true));
  return (
    <div className="chat-working">
      <span className="chat-working-mark" aria-hidden="true" />
      <span className="chat-shimmer" role="status">
        {label}
      </span>
      {elapsed && (
        <span className="chat-elapsed" aria-hidden="true">
          {elapsed}
        </span>
      )}
    </div>
  );
}

/** Stands in for the messages of a conversation that is still loading. */
export function ChatSkeleton() {
  return (
    <div className="chat-skeleton" role="status" aria-label="Loading messages">
      <span className="is-owner" />
      <span />
      <span />
      <span className="is-short" />
    </div>
  );
}
