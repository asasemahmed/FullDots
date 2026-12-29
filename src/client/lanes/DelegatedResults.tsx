// What teammates handed back: the "Delegated work" turn shows as one card per teammate (folded to a
// summary, the whole result one click away), and the reply built from them names who it used.
import { useState, type CSSProperties, type ReactNode } from 'react';
import { previewLines, type LaneProgress } from '../../shared/lanes';
import { Markdown } from '../Markdown';
import { Mascot, dotPalette, dotLook } from '../Mascot';
import { deliveredWith } from './lane-model';
import { useLanesContext, type LanesValue } from './lanes-context';
import { runResultLanes } from './team-run-model';
import './lanes.css';

const STATUS: Record<string, string> = {
  done: 'Done',
  failed: 'Could not finish',
  stopped: 'Stopped by you',
};
/** An answer of up to this many characters and lines is there in full, with nothing to unfold. */
const SHORT_ANSWER = 220;
const SHORT_LINES = 3;

/** The cards of a "Delegated work" turn, or `fallback` when the lanes do not know its results. */
export function DelegatedWork({
  refId,
  fallback,
}: {
  refId: string;
  fallback: ReactNode;
}) {
  const lanes = useLanesContext();
  // A team run's results (its ref is the run) or the hand-offs delivered together.
  const group = lanes
    ? (runResultLanes(refId, lanes.runs, lanes.lanes) ??
      deliveredWith(refId, lanes.lanes))
    : [];
  if (!lanes || !group.length) return <>{fallback}</>;
  // The card of an answer says who it is from.
  const onlyAnswers = group.every(({ origin }) => origin === 'message');
  return (
    <div
      className="fd-results"
      role="group"
      aria-label={
        onlyAnswers ? 'Answers from other Dots' : 'Results from teammates'
      }
    >
      {!onlyAnswers && (
        <span className="fd-results-label">
          {group.length === 1
            ? 'A teammate reported back'
            : `${group.length} teammates reported back`}
        </span>
      )}
      {group.map((lane) => (
        <ResultCard key={lane.id} lane={lane} lanes={lanes} />
      ))}
    </div>
  );
}

function ResultCard({
  lane,
  lanes,
}: {
  lane: LaneProgress;
  lanes: LanesValue;
}) {
  const member = lanes.dot(lane.childDotId);
  const name = member?.name ?? 'A teammate';
  const palette = dotPalette(member ?? { id: lane.childDotId });
  const [open, setOpen] = useState(false);
  const [full, setFull] = useState<string>();
  const [error, setError] = useState('');
  const whole = lane.resultLength > (lane.result?.length ?? 0);
  const show = async () => {
    setOpen(!open);
    if (open || full !== undefined || !whole) return;
    try {
      setFull(await lanes.loadResult(lane.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the result.');
    }
  };
  const body = full ?? lane.result ?? '';
  const message = lane.origin === 'message';
  // An answer is read from its start; of a long result the end says the most.
  const lines = message
    ? previewLines(lane.result ?? '', Infinity, 400)
    : lane.preview;
  const status =
    message && lane.status === 'done'
      ? 'Answered'
      : (STATUS[lane.status] ?? lane.status);
  const isLong =
    !message ||
    lane.resultLength > SHORT_ANSWER ||
    body.trim().split('\n').length > SHORT_LINES;
  // As one line it would lose its links and lists, and it has no button that shows them.
  const inFull = open || (!isLong && !!body.trim());
  return (
    <article
      className={`fd-result-card is-${lane.status}`}
      style={
        {
          '--lane': palette.base,
          '--lane-light': palette.light,
        } as CSSProperties
      }
      aria-label={`${name}: ${status}`}
    >
      <header className="fd-result-head">
        <Mascot
          identity={lane.childDotId}
          {...dotLook(member)}
          name={name}
          small
          decorative
          state={
            lane.status === 'done'
              ? 'complete'
              : lane.status === 'stopped'
                ? 'stopped'
                : 'needs-input'
          }
        />
        <strong>{name}</strong>
        <span className="fd-result-status">{status}</span>
      </header>
      {inFull ? (
        <div className="fd-result-body">
          <Markdown content={body} />
          {error && <p className="fd-result-error">{error}</p>}
        </div>
      ) : (
        <p className={`fd-result-summary${message ? ' is-answer' : ''}`}>
          {lines.length ? lines.join(message ? ' ' : ' · ') : lane.brief}
        </p>
      )}
      <div className="fd-result-actions">
        {(lane.result || whole) && isLong && (
          <button
            type="button"
            className="fd-lane-link"
            aria-expanded={open}
            onClick={() => void show()}
          >
            {message
              ? open
                ? 'Fold the answer'
                : 'Show the whole answer'
              : open
                ? 'Fold the result'
                : 'Show full result'}
          </button>
        )}
        {lanes.onOpenThread && (
          <button
            type="button"
            className="fd-lane-link"
            onClick={() => lanes.onOpenThread?.(lane.childThreadId)}
          >
            Open {name}’s chat
          </button>
        )}
      </div>
    </article>
  );
}

/**
 * "Built from: Marketer, Engineer" under the reply that used the teammates' results. After an answer to a
 * message the reply is one more turn of that talk, and the card above has said whose it was.
 */
export function BuiltFrom({ refId }: { refId: string }) {
  const lanes = useLanesContext();
  if (!lanes) return null;
  const used = (
    runResultLanes(refId, lanes.runs, lanes.lanes) ??
    deliveredWith(refId, lanes.lanes)
  ).filter((lane) => lane.status === 'done' && lane.origin !== 'message');
  if (!used.length) return null;
  return (
    <p className="fd-built-from">
      <span>Built from:</span>
      {used.map((lane) => {
        const member = lanes.dot(lane.childDotId);
        const name = member?.name ?? 'A teammate';
        return (
          <span
            key={lane.id}
            className="fd-built-chip"
            style={
              {
                '--lane': dotPalette(member ?? { id: lane.childDotId }).base,
              } as CSSProperties
            }
          >
            <Mascot
              identity={lane.childDotId}
              {...dotLook(member)}
              name={name}
              small
              decorative
              state="complete"
            />
            {name}
          </span>
        );
      })}
    </p>
  );
}
