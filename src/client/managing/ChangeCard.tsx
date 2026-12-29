// What a Dot wants to change in FullDots, for the owner to decide: every line, and for a whole set-up a tick
// for each piece. What they untick is not made.
import {
  CHANGES_KEPT_DAYS,
  keptParts,
  type ChangePart,
  type ProposedChange,
  type TryableRole,
} from '../../shared/managing';
import type { Approval } from '../../shared/types';
import { ConnectorLogo } from '../connector-logos';
import { escapePreviewText } from '../visible-text';
import { ChangeRows } from './ChangeRows';
import { TryRole } from './TryRole';

/** The pieces that the owner unticked, while they can still decide. */
export interface LeaveOut {
  ids: readonly string[];
  set: (ids: string[]) => void;
}

function Piece({
  part,
  parts,
  keptIds,
  leaveOut,
  fold,
  children,
}: {
  part: ChangePart;
  parts: readonly ChangePart[];
  keptIds: ReadonlySet<string>;
  leaveOut?: LeaveOut;
  fold: boolean;
  children?: React.ReactNode;
}) {
  const kept = keptIds.has(part.id);
  // Out because of another piece, not because of its own tick.
  const lost = !kept && !leaveOut?.ids.includes(part.id);
  const missing =
    parts.find(({ id }) => part.needs?.includes(id) && !keptIds.has(id))
      ?.title ??
    part.needsOne?.find(({ of }) => !of.some((id) => keptIds.has(id)))?.what;
  const title = escapePreviewText(part.title);
  return (
    <li data-out={!kept || undefined}>
      {leaveOut ? (
        <label>
          <input
            type="checkbox"
            checked={kept}
            disabled={lost}
            onChange={() =>
              leaveOut.set(
                kept
                  ? [...leaveOut.ids, part.id]
                  : leaveOut.ids.filter((id) => id !== part.id),
              )
            }
          />
          <strong>{title}</strong>
          {lost && missing && (
            <span>{`Not without ${escapePreviewText(missing)}`}</span>
          )}
        </label>
      ) : (
        <p>
          <strong>{title}</strong>
          {!kept && <span>Left out</span>}
        </p>
      )}
      {kept && <ChangeRows rows={part.rows} fold={fold} />}
      {kept && children}
    </li>
  );
}

/** A service of the Store needs no check of its address, so its card is short. */
function ServiceOffer({
  summary,
  connect,
  rows,
}: {
  summary: string;
  connect: NonNullable<ProposedChange['connect']>;
  rows: ProposedChange['rows'];
}) {
  const who = rows.find(({ label }) => label === 'Who gets it')?.after;
  return (
    <div className="connect-offer">
      <ConnectorLogo presetId={connect.presetId} size={36} />
      <div>
        <p className="approval-summary">{summary}</p>
        <span>{connect.host}</span>
        {who && <span>For {escapePreviewText(who)}</span>}
      </div>
      <details className="managed-details">
        <summary>Details</summary>
        <ChangeRows rows={rows} />
      </details>
    </div>
  );
}

export function ChangeCard({
  summary,
  change,
  approval,
  leaveOut,
}: {
  summary: string;
  change: ProposedChange;
  /** Missing until it is loaded, and in lists that only tell. */
  approval?: Approval;
  leaveOut?: LeaveOut;
}) {
  const { parts, common, rows, note, later, undo, tryable = [] } = change;
  const { connect } = change;
  // After text from outside, the owner has every line in front of them.
  const short = !!connect?.presetId && !approval?.outside?.length;
  const kept =
    parts && keptParts(parts, leaveOut ? leaveOut.ids : (change.leftOut ?? []));
  const tryIt = (role: TryableRole | undefined) =>
    role && approval?.status === 'pending' ? (
      <TryRole key={role.id} approval={approval} role={role} />
    ) : null;
  return (
    <>
      {!short && <p className="approval-summary">{summary}</p>}
      {short ? (
        <ServiceOffer summary={summary} connect={connect!} rows={rows} />
      ) : parts && kept ? (
        <>
          <ul className="change-parts">
            {parts.map((part) => (
              <Piece
                key={part.id}
                part={part}
                parts={parts}
                keptIds={kept}
                leaveOut={leaveOut}
                // After text from outside, the owner has every word in front of them.
                fold={!!approval && !approval.outside?.length}
              >
                {tryIt(tryable.find(({ id }) => id === part.id))}
              </Piece>
            ))}
          </ul>
          {common && <ChangeRows rows={common} />}
        </>
      ) : (
        <>
          <ChangeRows rows={rows} />
          {tryIt(tryable[0])}
        </>
      )}
      {note && <p className="approval-final">{note}</p>}
      {!!later?.length && (
        <div className="change-later">
          <strong>Then it is your turn</strong>
          <ul>
            {later.map((step) => (
              <li key={step}>{escapePreviewText(step)}</li>
            ))}
          </ul>
        </div>
      )}
      {undo && (
        <p className="approval-final">
          You can undo it for {CHANGES_KEPT_DAYS} days, in Settings under
          Changed by Dots.
        </p>
      )}
    </>
  );
}
