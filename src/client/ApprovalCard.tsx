import {
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Clock,
  Hand,
  ExternalLink,
  KeyRound,
  LoaderCircle,
  MonitorSmartphone,
  SearchX,
  ShieldAlert,
  ShieldCheck,
  ShieldX,
  type LucideIcon,
} from 'lucide-react';
import type {
  Approval,
  ApprovalStatus,
  HandoffKind,
  HandoffResult,
  PendingApprovalResult,
  UnseenFact,
} from '../shared/types';
import { prettyName } from '../shared/connector-presets';
import { keptParts, type ProposedChange } from '../shared/managing';
import { TAKE_BACK_TOOLS } from '../shared/take-back';
import type { ApprovalToolResult } from './chat-turns';
import { api } from './api';
import { ConnectorLogo } from './connector-logos';
import { ChangeCard, type LeaveOut } from './managing/ChangeCard';
import { RunNote } from './managing/ConnectCard';
import { afterApproval, ConnectingContext } from './managing/connecting';
import { KeyField } from './managing/KeyField';
import { setLeftOut, useLeftOut } from './managing/left-out';
import { OutsideNote } from './outside-text/OutsideNote';
import { escapePreviewText } from './visible-text';
import { WhatsNew } from './whats-new/WhatsNew';
import './approvals.css';

export { escapePreviewText };
export const NOTE_LIMIT = 1000;
export const EXACT_PREVIEW = 600;

export const HANDOFF_HINT =
  'Type the password or code on the live screen; never paste it into the chat.';
export const ADVISORY_NOTE = 'This approval does not unlock a specific action.';

export type DecideApproval = (
  id: string,
  decision: 'approve' | 'deny',
  note?: string,
  /** The pieces of a change that the owner unticked. */
  leaveOut?: readonly string[],
) => Promise<void>;

/** An answer as the server takes it. */
export const answerBody = (
  decision: 'approve' | 'deny',
  note?: string,
  leaveOut: readonly string[] = [],
) => ({
  decision,
  ...(note ? { note } : {}),
  ...(decision === 'approve' && leaveOut.length ? { leaveOut } : {}),
});

const STATUS_LABELS: Record<Exclude<ApprovalStatus, 'pending'>, string> = {
  approved: 'Approved',
  consumed: 'Done',
  denied: 'Denied',
  expired: 'Expired',
};

const STATUS_ICONS: Record<ApprovalStatus, LucideIcon> = {
  pending: ShieldAlert,
  approved: ShieldCheck,
  consumed: ShieldCheck,
  denied: ShieldX,
  expired: Clock,
};

export type ApprovalTone = 'pending' | 'done' | 'denied' | 'expired';

/** The visual tone of a status: amber waiting, green done, red denied, grey expired. */
export function statusTone(status: ApprovalStatus): ApprovalTone {
  if (status === 'approved' || status === 'consumed') return 'done';
  return status;
}

export function statusLabel(status: ApprovalStatus): string {
  return status === 'pending' ? 'Waiting for you' : STATUS_LABELS[status];
}

export function approvalTitle(status: ApprovalStatus): string {
  return status === 'pending' ? 'Needs your approval' : STATUS_LABELS[status];
}

export function statusIcon(status: ApprovalStatus): LucideIcon {
  return STATUS_ICONS[status];
}

/** `mcp__github__create_issue` becomes { connector: 'github', tool: 'create_issue' }. */
export function parseConnectorTool(
  tool: string | undefined,
): { connector: string; tool: string } | undefined {
  const match = /^mcp__(.+?)__(.+)$/.exec(tool ?? '');
  return match ? { connector: match[1], tool: match[2] } : undefined;
}

/** Shell commands and anything multi-line read better in a monospace block. */
export function looksLikeCommand(exact: string): boolean {
  const text = exact.trim();
  if (text.includes('\n')) return true;
  // JSON arguments are shown inline; anything else is treated as a command.
  return !!text && !/^[{["]/.test(text);
}

/** The rounded icon tile at the start of every card header. */
export function ApprovalTile({
  tone,
  icon: Icon,
}: {
  tone: ApprovalTone | 'handoff';
  icon: LucideIcon;
}) {
  return (
    <span className={`approval-tile is-${tone}`} aria-hidden="true">
      <Icon size={18} strokeWidth={1.9} />
    </span>
  );
}

/** Addresses and links the Dot never read: it may have made them up. The owner decides. */
export function UnseenFacts({ facts }: { facts?: UnseenFact[] }) {
  if (!facts?.length) return null;
  return (
    <div className="approval-unseen" role="note">
      <strong>
        <SearchX size={14} aria-hidden="true" />
        Not in anything your Dot read
      </strong>
      <ul>
        {facts.map((fact) => (
          <li key={fact.text}>
            <code>{fact.text}</code>
            {fact.closest && (
              <span>
                Closest match: <code>{fact.closest}</code>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** True for an action whose effect is outside the Spaces, where nothing can be put back. */
const isFinal = (tool: string | undefined) =>
  !!tool && tool !== 'request_approval' && !TAKE_BACK_TOOLS.has(tool);

/** The two labelled parts every approval shows: what the Dot says, and what will run. */
export function ApprovalParts({
  summary,
  exact,
  tool,
  change,
  approval,
  leaveOut,
}: {
  summary: string;
  exact: string;
  /** What the action changes in FullDots itself: shown as before and after. */
  change?: ProposedChange;
  approval?: Approval;
  /** Lets the owner untick pieces of the change. */
  leaveOut?: LeaveOut;
  /** The gated tool name; MCP connector tools get a logo line above the exact action. */
  tool?: string;
}) {
  const [more, setMore] = useState(false);
  const long = exact.length > EXACT_PREVIEW;
  const shown = long && !more ? `${exact.slice(0, EXACT_PREVIEW)}…` : exact;
  const connector = parseConnectorTool(tool);
  if (change)
    return (
      <ChangeCard
        summary={summary}
        change={change}
        approval={approval}
        leaveOut={leaveOut}
      />
    );
  return (
    <dl className="approval-parts">
      <div>
        <dt>Dot&apos;s description</dt>
        <dd className="approval-summary">
          {summary || 'No description given.'}
        </dd>
      </div>
      <div>
        <dt>Exact action</dt>
        <dd>
          {connector && (
            <div className="approval-connector">
              <ConnectorLogo
                presetId={connector.connector}
                name={connector.connector}
                size={20}
              />
              <span>
                {connector.connector} · {connector.tool}
              </span>
            </div>
          )}
          {exact ? (
            looksLikeCommand(exact) ? (
              <pre className="approval-exact">{shown}</pre>
            ) : (
              <code className="approval-exact inline">{shown}</code>
            )
          ) : (
            <span className="approval-none">Nothing specific to run.</span>
          )}
          {long && (
            <button
              type="button"
              className="approval-link"
              aria-expanded={more}
              onClick={() => setMore(!more)}
            >
              {more ? 'Show less' : 'Show more'}
            </button>
          )}
          {isFinal(tool) && (
            <p className="approval-final">
              Once it is done, FullDots cannot take it back.
            </p>
          )}
        </dd>
      </div>
    </dl>
  );
}

/** Deny / Approve with an optional note. Used by the chat card and the approvals view. */
export function ApprovalDecision({
  id,
  onDecide,
  idPrefix = 'approval',
  leading,
  defaultNoteOpen = false,
  change,
  leaveOut = [],
  dotId,
}: {
  id: string;
  onDecide: DecideApproval;
  /** The Dot that asked. A connector is connected with the same click when it is known. */
  dotId?: string;
  idPrefix?: string;
  /** Extra content at the start of the button row (for example "Open conversation"). */
  leading?: ReactNode;
  defaultNoteOpen?: boolean;
  /** A change with pieces, and the ones the owner unticked. */
  change?: ProposedChange;
  leaveOut?: readonly string[];
}) {
  const [note, setNote] = useState('');
  const [noteOpen, setNoteOpen] = useState(defaultNoteOpen);
  const [busy, setBusy] = useState<'approve' | 'deny'>();
  const [error, setError] = useState('');
  const [key, setKey] = useState('');
  const connecting = useContext(ConnectingContext);
  const offer = connecting && dotId ? change?.connect : undefined;
  const uid = useId();
  // "Add a note" disappears when pressed: the field it opens takes the focus.
  const noteField = useRef<HTMLTextAreaElement>(null);
  const focusNote = useRef(false);
  useEffect(() => {
    if (!noteOpen || !focusNote.current) return;
    focusNote.current = false;
    noteField.current?.focus();
  }, [noteOpen]);
  const answer = (decision: 'approve' | 'deny') =>
    onDecide(
      id,
      decision,
      note.trim() || undefined,
      leaveOut.length ? leaveOut : undefined,
    );
  /** The yes and what comes after it, in one click. It goes on when this card has lost its buttons. */
  const connect = () => {
    if (!offer || !connecting || !dotId) return;
    setBusy('approve');
    setError('');
    const find = async () => {
      try {
        await answer('approve');
      } finally {
        setBusy(undefined);
      }
      return afterApproval(dotId, id);
    };
    if (offer.signIn === 'browser') connecting.signIn(id, find);
    else connecting.connect(id, find, key.trim() || undefined);
    setKey('');
  };
  const decide = async (decision: 'approve' | 'deny') => {
    setBusy(decision);
    setError('');
    try {
      await answer(decision);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your answer.');
    } finally {
      setBusy(undefined);
    }
  };
  const field = `${idPrefix}-note-${id}-${uid}`;
  const parts = change?.parts ?? [];
  const kept = keptParts(parts, leaveOut).size;
  const some = kept < parts.length;
  const yes = offer
    ? offer.signIn === 'browser'
      ? `Sign in${offer.presetId ? ` to ${prettyName(offer.presetId)}` : ''}`
      : 'Connect'
    : some && kept
      ? `Approve ${kept} of ${parts.length}`
      : 'Approve';
  return (
    <div className="approval-decision" aria-busy={!!busy}>
      {offer?.key && (
        <KeyField
          keyOf={offer.key}
          host={offer.host}
          value={key}
          disabled={!!busy}
          onChange={setKey}
        />
      )}
      {noteOpen && (
        <div className="approval-note-field">
          <label htmlFor={field} className="approval-note-label">
            Note for the Dot (optional)
          </label>
          <textarea
            ref={noteField}
            id={field}
            rows={2}
            maxLength={NOTE_LIMIT}
            value={note}
            disabled={!!busy}
            placeholder="Tell the Dot why, or what to do next"
            onChange={(event) => setNote(event.target.value)}
          />
          <span className="approval-counter">
            {note.length}/{NOTE_LIMIT}
          </span>
        </div>
      )}
      <div className="approval-footer">
        <div className="approval-footer-start">
          {leading}
          {!noteOpen && (
            <button
              type="button"
              className="approval-link"
              aria-expanded={false}
              disabled={!!busy}
              onClick={() => {
                focusNote.current = true;
                setNoteOpen(true);
              }}
            >
              Add a note
            </button>
          )}
          {offer?.key && (
            <button
              type="button"
              className="approval-link"
              disabled={!!busy}
              onClick={() => void decide('approve')}
            >
              Add it, paste the key later
            </button>
          )}
        </div>
        <div className="approval-buttons">
          <button
            type="button"
            className="approval-btn is-secondary"
            disabled={!!busy}
            onClick={() => void decide('deny')}
          >
            {busy === 'deny' && (
              <LoaderCircle
                size={14}
                className="approval-spin"
                aria-hidden="true"
              />
            )}
            {busy === 'deny' ? 'Denying…' : 'Deny'}
          </button>
          <button
            type="button"
            className="approval-btn is-primary"
            disabled={
              !!busy || (some && !kept) || (!!offer?.key && !key.trim())
            }
            onClick={() => (offer ? connect() : void decide('approve'))}
          >
            {busy === 'approve' && (
              <LoaderCircle
                size={14}
                className="approval-spin"
                aria-hidden="true"
              />
            )}
            {busy === 'approve' ? (offer ? 'Connecting…' : 'Approving…') : yes}
          </button>
        </div>
      </div>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

/** The status chip at the end of a card header; a status region, so a decision is read out. */
export function ApprovalBadge({ status }: { status: ApprovalStatus }) {
  return (
    <span className={`approval-badge is-${statusTone(status)}`} role="status">
      {statusLabel(status)}
    </span>
  );
}

/** Small chip for summary-only requests that unlock nothing. */
export function AdvisoryChip() {
  return (
    <span className="approval-advisory" title={ADVISORY_NOTE}>
      Advisory
    </span>
  );
}

export function handoffIcon(kind: HandoffKind): LucideIcon {
  return kind === 'credential' || kind === 'two_factor'
    ? KeyRound
    : MonitorSmartphone;
}

function withoutSecrets(text: string, values: Record<string, string>): string {
  let out = text;
  for (const value of Object.values(values)) {
    if (value.length >= 4) out = out.split(value).join('[hidden]');
  }
  return out.slice(0, 300);
}

function HandoffCard({
  result,
  onViewComputer,
  onTakeOver,
}: {
  result: HandoffResult;
  onViewComputer?: () => void;
  onTakeOver?: () => Promise<void>;
}) {
  const [taking, setTaking] = useState(false);
  const [error, setError] = useState('');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});
  const [connectState, setConnectState] = useState<
    'idle' | 'sending' | 'connected'
  >('idle');
  const [connectError, setConnectError] = useState('');
  const submitFields = async () => {
    if (!result.toolkit || !result.fields) return;
    const values: Record<string, string> = {};
    for (const field of result.fields) {
      const value = fieldValues[field.name] ?? '';
      if (value) values[field.name] = value;
    }
    setConnectState('sending');
    setConnectError('');
    try {
      await api('/composio/connect', 'POST', {
        toolkit: result.toolkit,
        values,
      });
      setFieldValues({});
      setConnectState('connected');
    } catch (caught) {
      const message =
        caught instanceof Error
          ? caught.message
          : 'Could not connect this app.';
      setConnectError(withoutSecrets(message, values));
      setConnectState('idle');
    }
  };
  if (result.fields?.length && result.toolkit) {
    return (
      <section
        className="approval-card is-handoff"
        aria-label="Connect this app with a key"
      >
        <header className="approval-head">
          <ApprovalTile tone="handoff" icon={KeyRound} />
          <div className="approval-title">
            <strong>Connect this app</strong>
          </div>
          <span className="approval-badge is-pending">Waiting for you</span>
        </header>
        <p className="approval-reason">{result.reason}</p>
        {connectState === 'connected' ? (
          <p className="approval-hint">
            Connected. Tell the Dot to try again. Nothing ran yet.
          </p>
        ) : (
          <form
            className="approval-fields"
            onSubmit={(event) => {
              event.preventDefault();
              void submitFields();
            }}
          >
            {result.fields.map((field) => (
              <label key={field.name} className="approval-note-field">
                <span className="approval-note-label">
                  {field.label}
                  {field.required ? '' : ' (optional)'}
                </span>
                <input
                  type={field.secret ? 'password' : 'text'}
                  autoComplete={field.secret ? 'new-password' : 'off'}
                  spellCheck={false}
                  required={field.required}
                  value={fieldValues[field.name] ?? ''}
                  onChange={(event) =>
                    setFieldValues((current) => ({
                      ...current,
                      [field.name]: event.target.value,
                    }))
                  }
                />
                {field.help ? <small>{field.help}</small> : null}
              </label>
            ))}
            {connectError ? (
              <p className="approval-hint">{connectError}</p>
            ) : (
              <p className="approval-hint">
                This is sent to Composio and is not saved here. Then tell the
                Dot the app is connected.
              </p>
            )}
            <div className="approval-footer">
              <div className="approval-buttons">
                <button
                  type="submit"
                  className="approval-btn is-primary"
                  disabled={connectState === 'sending'}
                >
                  Connect
                </button>
              </div>
            </div>
          </form>
        )}
      </section>
    );
  }
  if (result.url) {
    return (
      <section
        className="approval-card is-handoff"
        aria-label="Connect this app"
      >
        <header className="approval-head">
          <ApprovalTile tone="handoff" icon={KeyRound} />
          <div className="approval-title">
            <strong>Connect this app</strong>
          </div>
          <span className="approval-badge is-pending">Waiting for you</span>
        </header>
        <p className="approval-reason">{result.reason}</p>
        <p className="approval-hint">
          Open the link, sign in, then tell the Dot it is connected. Nothing ran
          yet.
        </p>
        <div className="approval-footer">
          <div className="approval-buttons">
            <a
              className="approval-btn is-primary"
              href={result.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              <ExternalLink size={14} aria-hidden="true" />
              Open the Connect link
            </a>
          </div>
        </div>
      </section>
    );
  }
  const takeOver = async () => {
    if (!onTakeOver) return;
    setTaking(true);
    setError('');
    try {
      await onTakeOver();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : 'Could not take control.',
      );
    } finally {
      setTaking(false);
    }
  };
  return (
    <section
      className="approval-card is-handoff"
      aria-label="Your turn on the computer"
    >
      <header className="approval-head">
        <ApprovalTile tone="handoff" icon={handoffIcon(result.kind)} />
        <div className="approval-title">
          <strong>Your turn on the computer</strong>
        </div>
        <span className="approval-badge is-pending">Waiting for you</span>
      </header>
      <p className="approval-reason">{result.reason}</p>
      <p className="approval-hint">{HANDOFF_HINT}</p>
      {(onViewComputer || onTakeOver) && (
        <div className="approval-footer">
          <div className="approval-buttons">
            {onViewComputer && (
              <button
                type="button"
                className={`approval-btn ${onTakeOver ? 'is-secondary' : 'is-primary'}`}
                onClick={onViewComputer}
              >
                <MonitorSmartphone size={14} aria-hidden="true" />
                Open live computer
              </button>
            )}
            {onTakeOver && (
              <button
                type="button"
                className="approval-btn is-primary"
                disabled={taking}
                onClick={() => void takeOver()}
              >
                {taking ? (
                  <LoaderCircle
                    size={14}
                    className="approval-spin"
                    aria-hidden="true"
                  />
                ) : (
                  <Hand size={14} aria-hidden="true" />
                )}
                {taking ? 'Taking over…' : 'Take over here'}
              </button>
            )}
          </div>
        </div>
      )}
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function formatPreviewCount(totalLength: number): string {
  return `${totalLength.toLocaleString('en-US')} characters`;
}

interface FetchedPreviewState {
  approvalId: string;
  expiresAt: number;
  preview: string | null;
  error: boolean;
}

/**
 * Shows a desktop_type pending approval's exact proposed text in a monospace pre,
 * with character count. Uses argsPreview if present or fetches /approvals/{id}.
 */
export function DesktopTypePreview({
  approval,
}: {
  approval?: Approval | null;
}) {
  const [expired, setExpired] = useState(false);
  const [fetched, setFetched] = useState<FetchedPreviewState | null>(null);

  // Expiry timer: trigger expiry state and clear fetched text when expiresAt passes
  useEffect(() => {
    setExpired(false);
    if (
      !approval ||
      approval.tool !== 'desktop_type' ||
      approval.status !== 'pending' ||
      typeof approval.expiresAt !== 'number' ||
      !Number.isFinite(approval.expiresAt)
    ) {
      return;
    }
    const remaining = approval.expiresAt - Date.now();
    if (remaining <= 0) {
      setExpired(true);
      setFetched(null);
      return;
    }
    const timer = setTimeout(() => {
      setExpired(true);
      setFetched(null);
    }, remaining);
    return () => {
      clearTimeout(timer);
    };
  }, [approval?.id, approval?.tool, approval?.status, approval?.expiresAt]);

  // Fetch pending preview via owner approval API if absent
  useEffect(() => {
    setFetched(null);

    if (
      !approval ||
      approval.tool !== 'desktop_type' ||
      approval.status !== 'pending' ||
      typeof approval.expiresAt !== 'number' ||
      !Number.isFinite(approval.expiresAt) ||
      approval.expiresAt <= Date.now() ||
      typeof approval.argsPreview === 'string'
    ) {
      return;
    }

    const currentApprovalId = approval.id;
    const currentExpiresAt = approval.expiresAt;
    const controller = new AbortController();

    api<Approval>(
      `/approvals/${encodeURIComponent(currentApprovalId)}`,
      'GET',
      undefined,
      controller.signal,
    )
      .then((data) => {
        if (controller.signal.aborted) return;
        if (approval.status !== 'pending') return;
        if (Date.now() >= currentExpiresAt) {
          setFetched(null);
          return;
        }
        if (
          data &&
          data.id === currentApprovalId &&
          data.tool === 'desktop_type' &&
          data.status === 'pending' &&
          typeof data.expiresAt === 'number' &&
          Number.isFinite(data.expiresAt) &&
          data.expiresAt > Date.now() &&
          typeof data.argsPreview === 'string'
        ) {
          setFetched({
            approvalId: currentApprovalId,
            expiresAt: currentExpiresAt,
            preview: data.argsPreview,
            error: false,
          });
        } else {
          setFetched({
            approvalId: currentApprovalId,
            expiresAt: currentExpiresAt,
            preview: null,
            error: true,
          });
        }
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        if (approval.status !== 'pending') return;
        if (Date.now() >= currentExpiresAt) {
          setFetched(null);
          return;
        }
        setFetched({
          approvalId: currentApprovalId,
          expiresAt: currentExpiresAt,
          preview: null,
          error: true,
        });
      });

    return () => {
      controller.abort();
      setFetched(null);
    };
  }, [
    approval?.id,
    approval?.tool,
    approval?.status,
    approval?.expiresAt,
    approval?.argsPreview,
  ]);

  // Must be pending desktop_type
  if (
    !approval ||
    approval.tool !== 'desktop_type' ||
    approval.status !== 'pending'
  ) {
    return null;
  }

  // Fail closed for missing/nonfinite expiresAt or past expiry
  const hasValidFutureExpiry =
    typeof approval.expiresAt === 'number' &&
    Number.isFinite(approval.expiresAt) &&
    approval.expiresAt > Date.now();

  if (!hasValidFutureExpiry || expired) {
    return null;
  }

  // Key fetched state to render identity: must match approval id and expiry
  const isMatchingFetched =
    fetched !== null &&
    fetched.approvalId === approval.id &&
    fetched.expiresAt === approval.expiresAt;

  if (isMatchingFetched && fetched.error) {
    return <p className="approval-hint">Could not load preview.</p>;
  }

  const previewText =
    typeof approval.argsPreview === 'string'
      ? approval.argsPreview
      : isMatchingFetched
        ? fetched.preview
        : null;

  if (typeof previewText !== 'string') {
    return null;
  }

  const escaped = escapePreviewText(previewText);
  const countLabel = formatPreviewCount(previewText.length);

  return (
    <div className="approval-desktop-preview">
      <pre className="approval-exact">{escaped}</pre>
      <p className="approval-hint">{countLabel}</p>
    </div>
  );
}

/**
 * The card the owner answers in the chat. `result` is what the tool returned
 * when it paused; `approval` is the live row (absent until the first poll, in
 * which case the card assumes the request is still waiting).
 */
export function ApprovalCard({
  result,
  approval,
  onDecide,
  onViewComputer,
  onTakeOver,
}: {
  result: ApprovalToolResult;
  approval?: Approval;
  onDecide?: DecideApproval;
  onViewComputer?: () => void;
  /** Opens the computer and takes control in one click, for a handoff. */
  onTakeOver?: () => Promise<void>;
}) {
  const status: ApprovalStatus =
    result.status === 'handoff' ? 'pending' : (approval?.status ?? 'pending');
  const approvalId = result.status === 'handoff' ? '' : result.approvalId;
  const leftOut = useLeftOut(approvalId);
  const connecting = useContext(ConnectingContext);
  // Until the Dot has made the connector; then the card under its reply tells how it goes on.
  const run =
    approvalId && connecting?.run?.ref === approvalId
      ? connecting.run
      : undefined;
  useEffect(() => {
    if (status !== 'pending') setLeftOut(approvalId, []);
  }, [status, approvalId]);
  const card = useRef<HTMLElement>(null);
  const answered = useRef(status !== 'pending');
  useEffect(() => {
    const before = answered.current;
    answered.current = status !== 'pending';
    // Answering removes the buttons that had focus; keep it on this card, not the page body.
    if (
      !before &&
      answered.current &&
      typeof document !== 'undefined' &&
      document.activeElement === document.body
    )
      card.current?.focus();
  }, [status]);
  if (result.status === 'handoff')
    return (
      <HandoffCard
        result={result}
        onViewComputer={onViewComputer}
        onTakeOver={onTakeOver}
      />
    );
  const asked: PendingApprovalResult = result;
  const advisory = asked.advisory === true || approval?.argsHash === null;
  // The result holds only the start of a long action. Nobody decides before all of it is here.
  const loading = asked.partial === true && !approval;
  return (
    <section
      ref={card}
      className={`approval-card is-${statusTone(status)}`}
      aria-label="Approval request"
      tabIndex={-1}
    >
      <header className="approval-head">
        <ApprovalTile tone={statusTone(status)} icon={statusIcon(status)} />
        <div className="approval-title">
          <strong>{approvalTitle(status)}</strong>
          {advisory && <AdvisoryChip />}
        </div>
        <ApprovalBadge status={status} />
      </header>
      {status === 'pending' && <WhatsNew facts={approval?.whatsNew} />}
      <ApprovalParts
        summary={approval?.summary || asked.summary}
        exact={approval?.argsRedacted || asked.exact}
        tool={approval?.tool}
        change={approval?.change}
        approval={approval}
        {...(status === 'pending' && onDecide
          ? {
              leaveOut: {
                ids: leftOut,
                set: (ids) => setLeftOut(approvalId, ids),
              },
            }
          : {})}
      />
      {status === 'pending' && approval && (
        <>
          <OutsideNote
            sources={approval.outside}
            dotId={approval.dotId}
            canTrust={!approval.change}
          />
          <UnseenFacts facts={approval.unseen} />
        </>
      )}
      <DesktopTypePreview approval={approval} />
      {advisory && <p className="approval-hint">{ADVISORY_NOTE}</p>}
      {approval?.note && status !== 'pending' && (
        <p className="approval-note">Your note: {approval.note}</p>
      )}
      {loading && (
        <p className="approval-hint" role="status">
          Loading the whole action…
        </p>
      )}
      {status === 'pending' && onDecide && asked.approvalId && !loading && (
        <ApprovalDecision
          id={asked.approvalId}
          onDecide={onDecide}
          change={approval?.change}
          leaveOut={leftOut}
          dotId={approval?.dotId}
        />
      )}
      {run && !run.connectorId && (
        // The yes is given, so only the sign-in can be left.
        <RunNote
          run={run}
          onCancel={
            run.phase === 'waiting' ? () => connecting?.cancel() : undefined
          }
        />
      )}
    </section>
  );
}
