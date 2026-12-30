// Goes through the new replies one chat after another, from a pill over the chat.
import { useEffect } from 'react';
import { ArrowRight, X } from 'lucide-react';
import type { ConversationSummary, Dot } from '../../shared/types';
import { Mascot, dotLook } from '../Mascot';
import './threads.css';

/** How long "all caught up" stays. */
const DONE_MS = 3500;

export function CatchUp({
  next,
  left,
  dot,
  onNext,
  onEnd,
}: {
  /** The chat to read next; none when everything is read. */
  next?: ConversationSummary;
  left: number;
  /** Whose chat is next, or the Dot on screen at the end. */
  dot: Dot;
  onNext: () => void;
  onEnd: () => void;
}) {
  const done = !next;
  useEffect(() => {
    if (!done) return;
    const timer = setTimeout(onEnd, DONE_MS);
    return () => clearTimeout(timer);
  }, [done]);
  const face = (
    <Mascot
      identity={dot.id}
      {...dotLook(dot)}
      name={dot.name}
      small
      decorative
      {...(done ? { state: 'done' as const } : {})}
    />
  );
  return (
    <div className="catch-up" role="status">
      {next ? (
        <>
          <button
            type="button"
            className="catch-up-next"
            aria-keyshortcuts="Alt+U"
            title={`${next.title} (Alt+U)`}
            onClick={onNext}
          >
            {face}
            <span className="sb-text">
              Next: <strong>{dot.name}</strong>
            </span>
            <small>{left} left</small>
            <ArrowRight size={15} aria-hidden />
          </button>
          <button
            type="button"
            className="catch-up-end"
            aria-label="Stop catching up"
            onClick={onEnd}
          >
            <X size={14} aria-hidden />
          </button>
        </>
      ) : (
        <span className="catch-up-done">{face} You’re all caught up</span>
      )}
    </div>
  );
}
