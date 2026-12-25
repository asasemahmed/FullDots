import { useCallback, useEffect, useRef, useState } from 'react';
import { Globe, Hand, LoaderCircle, Maximize2, X } from 'lucide-react';
import type { ComputerStatus } from '../../shared/computer-types';
import type { Dot } from '../../shared/types';
import { api } from '../api';
import { ComputerScreen } from '../ComputerScreen';
import { Mascot, dotLook } from '../Mascot';
import type { StreamPhase } from '../useComputerStream';
import { displayUrl, isUsable } from '../computer-panel/model';
import type { LiveWork } from './live-work';
import '../computer-panel.css';
import './live-computer.css';

/** How long the last screen stays after the work ended, so its result can be seen. */
const LINGER_MS = 8000;
const POLL_MS = 3000;
const nothing = () => {};

export type LiveNote = 'working' | 'needs-you' | 'yours' | 'done';

/** What the window says and asks for, from who holds the computer and whether work goes on. */
export function liveNote(
  status: ComputerStatus | undefined,
  active: boolean,
): LiveNote {
  if (status?.control?.holder === 'human') return 'yours';
  if (status?.handoff) return 'needs-you';
  return active ? 'working' : 'done';
}

/**
 * Whether a screen that is gone is asked for again at the Dot's next step. Another window that took
 * it over keeps it, but only for this turn: by the next one it may be closed.
 */
export function retries(phase: StreamPhase['phase'], newTurn: boolean) {
  return phase === 'failed' || (phase === 'ended' && newTurn);
}

/**
 * The small window beside the chat that shows a Dot's screen while it is used. It only watches: it
 * never starts a computer, and it goes away by itself when the work is done, unless the Dot waits
 * for the owner. To click and type, its buttons open the computer's own page.
 */
export function LiveComputer({
  work,
  dots,
  hidden,
  onHide,
  onOpen,
  onTakeOver,
}: {
  /** The screen work going on now, if any. */
  work?: LiveWork;
  dots: readonly Dot[];
  /** The key of the work whose window the owner closed. */
  hidden?: string;
  onHide: (key: string) => void;
  onOpen: (work: LiveWork) => void;
  onTakeOver: (work: LiveWork) => void;
}) {
  const active = !!work;
  const [last, setLast] = useState(work);
  const [waiting, setWaiting] = useState(false);
  // Kept field by field: the work is a new object on every render of the chat.
  const token = work && JSON.stringify(work);
  useEffect(() => {
    if (token) {
      setLast(JSON.parse(token) as LiveWork);
      return;
    }
    if (waiting) return;
    const timer = setTimeout(() => setLast(undefined), LINGER_MS);
    return () => clearTimeout(timer);
  }, [token, waiting]);
  const shown = work ?? last;
  const dot = dots.find((item) => item.id === shown?.dotId);
  if (!shown || !dot || shown.key === hidden) return null;
  return (
    <LiveWindow
      key={dot.id}
      dot={dot}
      work={shown}
      active={active}
      onWaiting={setWaiting}
      onHide={() => onHide(shown.key)}
      onOpen={() => onOpen(shown)}
      onTakeOver={() => onTakeOver(shown)}
    />
  );
}

function LiveWindow({
  dot,
  work,
  active,
  onWaiting,
  onHide,
  onOpen,
  onTakeOver,
}: {
  dot: Dot;
  work: LiveWork;
  active: boolean;
  onWaiting: (waiting: boolean) => void;
  onHide: () => void;
  onOpen: () => void;
  onTakeOver: () => void;
}) {
  const [status, setStatus] = useState<ComputerStatus>();
  const [stream, setStream] = useState<StreamPhase>({ phase: 'connecting' });
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const next = await api<ComputerStatus>(
          `/dots/${encodeURIComponent(dot.id)}/computer`,
          'GET',
          undefined,
          controller.signal,
        );
        if (controller.signal.aborted) return;
        setStatus(next);
        onWaiting(
          !!next.handoff ||
            (next.control?.holder === 'human' && next.state === 'running'),
        );
      } catch {
        // The next look tries again; the screen has its own connection.
      }
      if (!controller.signal.aborted)
        timer = setTimeout(() => void poll(), POLL_MS);
    };
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
      onWaiting(false);
    };
  }, [dot.id, onWaiting]);
  const onPhase = useCallback((phase: StreamPhase) => setStream(phase), []);
  // A connection that ended or failed starts over when the Dot goes on working.
  const [attempt, setAttempt] = useState(0);
  const broken = stream.phase === 'failed' || stream.phase === 'ended';
  const step = `${work.label}${work.detail}`;
  const turn = work.key;
  const seen = useRef({ step, turn });
  useEffect(() => {
    const before = seen.current;
    if (before.step === step && before.turn === turn) return;
    seen.current = { step, turn };
    if (retries(stream.phase, before.turn !== turn))
      setAttempt((value) => value + 1);
  }, [step, turn, stream.phase]);

  const permissions = status?.permissions;
  const screen =
    isUsable(status) &&
    !!(permissions?.kind === 'desktop'
      ? permissions.desktop
      : permissions?.browser);
  const note = liveNote(status, active);
  const live = screen && ['live', 'reconnecting'].includes(stream.phase);
  const asks = note === 'needs-you' || note === 'yours';
  return (
    <aside
      className="cp-panel live-computer"
      data-note={note}
      aria-label={`${dot.name}’s screen`}
    >
      <header className="live-computer-head">
        <Mascot
          identity={dot.id}
          {...dotLook(dot)}
          name={dot.name}
          small
          decorative
          state={asks ? 'needs-input' : active ? 'using-tool' : 'idle'}
        />
        <strong>{dot.name}’s screen</strong>
        <button
          type="button"
          className="cp-icon-btn"
          aria-label="Open the computer page"
          title="Open the computer page"
          onClick={onOpen}
        >
          <Maximize2 size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="cp-icon-btn"
          aria-label="Hide this window"
          title="Hide this window"
          onClick={onHide}
        >
          <X size={15} aria-hidden="true" />
        </button>
      </header>
      <div className="live-computer-screen">
        {work.url && (
          <span className="live-computer-url" title={work.url}>
            <Globe size={11} aria-hidden="true" />
            <span>{displayUrl(work.url)}</span>
          </span>
        )}
        <div className="live-computer-view">
          {screen && (
            <ComputerScreen
              key={attempt}
              dotId={dot.id}
              dotName={dot.name}
              interactive={false}
              typeChars={0}
              onPhase={onPhase}
              onFrameSize={nothing}
            />
          )}
          {!live && (
            <span className="live-computer-wait">
              {broken ? (
                stream.message
              ) : (
                <LoaderCircle
                  className="cp-spin"
                  size={18}
                  aria-label="Connecting to the screen"
                />
              )}
            </span>
          )}
          {/* The whole picture opens the page; the buttons above say the same in words. */}
          <button
            type="button"
            className="live-computer-open"
            tabIndex={-1}
            aria-hidden="true"
            onClick={onOpen}
          />
        </div>
      </div>
      <div className="live-computer-foot">
        <p role="status">
          {note === 'needs-you' ? (
            <>
              <strong>Your turn.</strong> {status?.handoff?.reason}
            </>
          ) : note === 'yours' ? (
            <>
              <strong>You are in control.</strong> {dot.name} waits.
            </>
          ) : note === 'done' ? (
            'Done with the screen'
          ) : (
            <>
              <i aria-hidden="true" />
              {work.label}
              {work.detail && <span> {work.detail}</span>}
            </>
          )}
        </p>
        {note !== 'done' && (
          <button
            type="button"
            className={`cp-btn${asks ? ' cp-btn-primary' : ''}`}
            onClick={note === 'yours' ? onOpen : onTakeOver}
          >
            <Hand size={13} aria-hidden="true" />
            {note === 'yours' ? 'Open' : 'Take over'}
          </button>
        )}
      </div>
    </aside>
  );
}
