import { LoaderCircle, MonitorOff } from 'lucide-react';
import type { Frame } from '../computer-input';
import { ComputerScreen } from '../ComputerScreen';
import type { StreamPhase } from '../useComputerStream';

export type Snapshot = {
  base64: string;
  width: number;
  height: number;
  url?: string;
  capturedAt: number | string;
  mimeType?: string;
  scale?: number;
  action?: string;
};
export type PagePosition = { url: string; title?: string };

export function formatSnapshotTime(capturedAt: number | string): string {
  const date = new Date(capturedAt);
  return Number.isNaN(date.getTime())
    ? String(capturedAt)
    : date.toLocaleTimeString();
}

/** Whether the picture is live. It sits under the screen, never on it: the page stays readable. */
export function ScreenBadge({
  stream,
  snapshot,
}: {
  stream: StreamPhase;
  snapshot?: Snapshot;
}) {
  const badge =
    stream.phase === 'live'
      ? { label: 'LIVE', tone: 'live' }
      : stream.phase === 'reconnecting'
        ? { label: 'Reconnecting…', tone: 'wait' }
        : stream.phase === 'paused'
          ? { label: 'Paused', tone: 'idle' }
          : snapshot
            ? { label: 'Snapshot', tone: 'idle' }
            : undefined;
  if (!badge) return null;
  return (
    <span
      className={`cp-badge cp-badge-${badge.tone}`}
      role="status"
      title={
        badge.label === 'Snapshot' && snapshot
          ? `Updated ${formatSnapshotTime(snapshot.capturedAt)}`
          : undefined
      }
    >
      <i aria-hidden="true" />
      {badge.label}
    </span>
  );
}

/**
 * The computer's screen, as wide as the panel, with the picture kept in proportion.
 *
 * The live canvas is always mounted so it can connect; when it cannot show anything yet, or has
 * given up, a still picture or a plain placeholder stands in its place.
 */
export function ScreenStage({
  dotId,
  dotName,
  screenAvailable,
  isDesktop = false,
  browser,
  human,
  typeChars,
  streamKey,
  stream,
  snapshot,
  snapshotError,
  busy,
  onPhase,
  onFrameSize,
  onRetryStream,
  onClickSnapshot,
  onOpenSettings,
}: {
  dotId: string;
  dotName: string;
  screenAvailable?: boolean;
  isDesktop?: boolean;
  /** Browser permission is on. */
  browser?: boolean;
  /** The owner holds control. */
  human: boolean;
  typeChars: number;
  streamKey: number;
  stream: StreamPhase;
  snapshot?: Snapshot;
  snapshotError: string;
  busy: boolean;
  onPhase: (phase: StreamPhase) => void;
  onFrameSize: (size: Frame | undefined) => void;
  onRetryStream: () => void;
  onClickSnapshot: (point: { x: number; y: number }) => void;
  onOpenSettings: () => void;
}) {
  const allowed = screenAvailable !== undefined ? screenAvailable : !!browser;
  const liveShown =
    allowed &&
    (stream.phase === 'live' ||
      stream.phase === 'reconnecting' ||
      stream.phase === 'paused');
  const over =
    stream.phase === 'failed' || stream.phase === 'ended' ? stream : undefined;
  const gaveUp = !!over;
  return (
    <>
      <div
        className={`cp-stage${human ? ' is-human' : ''}`}
        data-stage={
          !allowed ? 'off' : liveShown ? 'live' : snapshot ? 'snapshot' : 'wait'
        }
      >
        {allowed && (
          <ComputerScreen
            key={streamKey}
            dotId={dotId}
            dotName={dotName}
            interactive={human}
            typeChars={typeChars}
            onPhase={onPhase}
            onFrameSize={onFrameSize}
          />
        )}
        {!allowed ? (
          <div className="cp-placeholder">
            <MonitorOff size={22} aria-hidden="true" />
            <p>
              {isDesktop
                ? 'Full desktop is turned off, so there is no screen to show.'
                : 'The browser is turned off, so there is no screen to show.'}
            </p>
            <button type="button" className="cp-btn" onClick={onOpenSettings}>
              Open settings
            </button>
          </div>
        ) : liveShown ? null : snapshot ? (
          <div className="cp-snapshot">
            <button
              type="button"
              className="cp-snapshot-button"
              aria-label={
                human
                  ? 'Click a point on the computer screen'
                  : 'Computer screen; take control to interact'
              }
              disabled={!human || busy}
              onClick={(event) => {
                const rect = event.currentTarget.getBoundingClientRect();
                const at = (offset: number, shown: number, size: number) =>
                  Math.min(
                    size - 1,
                    Math.max(0, Math.floor((offset / shown) * size)),
                  );
                onClickSnapshot({
                  x: at(event.clientX - rect.left, rect.width, snapshot.width),
                  y: at(event.clientY - rect.top, rect.height, snapshot.height),
                });
              }}
            >
              <img
                src={
                  snapshot.base64.startsWith('data:')
                    ? snapshot.base64
                    : `data:${snapshot.mimeType || (isDesktop ? 'image/jpeg' : 'image/png')};base64,${snapshot.base64}`
                }
                alt={
                  isDesktop
                    ? `Computer screen for ${dotName}`
                    : `Browser screen for ${dotName}`
                }
              />
            </button>
          </div>
        ) : (
          <div className="cp-placeholder" role="status">
            {gaveUp ? (
              <MonitorOff size={22} aria-hidden="true" />
            ) : (
              <LoaderCircle className="cp-spin" size={22} aria-hidden="true" />
            )}
            <p>
              {gaveUp
                ? 'The live screen is not available.'
                : 'Connecting to the screen…'}
            </p>
          </div>
        )}
      </div>
      {allowed && (gaveUp || snapshotError) && (
        <div className="cp-notice" role="status">
          <span>{over ? over.message : snapshotError}</span>
          {over && (
            <button type="button" className="cp-link" onClick={onRetryStream}>
              {over.phase === 'ended' ? 'Watch here' : 'Retry live view'}
            </button>
          )}
        </div>
      )}
    </>
  );
}
