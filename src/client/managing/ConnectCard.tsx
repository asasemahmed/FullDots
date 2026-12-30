// Under the reply of a Dot that added a connector: what is left for the owner to do before the Dot can use it,
// and all of it can be done here.
import { LoaderCircle } from 'lucide-react';
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { connectorPresets } from '../../shared/connector-presets';
import type { AskedConnector } from '../../shared/types';
import { api } from '../api';
import { connectorHash } from '../app-hash';
import { ConnectorLogo } from '../connector-logos';
import { useShown } from '../pages/shown';
import { useLiveEvent } from '../useLiveEvents';
import { ConnectingContext, type ConnectRun } from './connecting';
import { KeyField } from './KeyField';
import './managing.css';

export interface ChatConnectors {
  dotId: string;
  threadId: string;
  /** Opens the settings of the Dot where its tools are chosen. */
  chooseTools(): void;
}
export const ConnectorsContext = createContext<ChatConnectors | undefined>(
  undefined,
);

const LOOK_MS = 4000;
const GOES_ON = 'and your Dot goes on here by itself.';

/** What the owner can do about it here. */
type Way = 'browser' | 'key' | 'either' | 'page' | undefined;

/** False for a service that only takes a key. Of any other server nobody knows. */
const mayHaveSignIn = (presetId: string | null) =>
  !presetId ||
  connectorPresets.find(({ id }) => id === presetId)?.auth === 'oauth';

/** What the card says, and what is left to do. */
export function leftToDo(asked: AskedConnector): [text: string, way: Way] {
  const { state, error, refused, signIn, presetId } = asked;
  if (state === 'needs_auth') return [`Sign in, ${GOES_ON}`, 'browser'];
  if (state === 'missing_env') return [`Paste its key, ${GOES_ON}`, 'key'];
  if (state === 'connecting') return ['Connecting…', undefined];
  if (state === 'connected')
    return [
      'It is connected. Your Dot goes on when it is free, or when you resume it.',
      undefined,
    ];
  if (state === 'disabled') return ['It is turned off.', 'page'];
  if (refused && signIn === 'key')
    return mayHaveSignIn(presetId)
      ? [
          'The service did not accept the key. Paste it again, or sign in.',
          'either',
        ]
      : ['The service did not accept the key. Paste it again.', 'key'];
  if (refused)
    return ['It wants to know who you are. Sign in, or use a key.', 'either'];
  return [error ?? 'It could not connect.', 'page'];
}

/** What goes on after a click on any of the cards. */
export function RunNote({
  run,
  onCancel,
}: {
  run: ConnectRun;
  /** Missing where nothing can be taken back. */
  onCancel?: () => void;
}) {
  if (run.phase === 'failed')
    return run.message ? (
      <p className="connect-error" role="alert">
        {run.message}
      </p>
    ) : null;
  if (run.phase === 'connected') return null;
  return (
    <p className="connect-run" role="status">
      <LoaderCircle size={15} className="cx-spin" aria-hidden="true" />
      {run.phase === 'waiting' ? (
        <>
          <span>
            {run.blocked
              ? 'Your browser did not open the window.'
              : 'Finish the sign-in in the other window.'}
          </span>
          {run.link && (
            <a href={run.link} target="_blank" rel="noopener">
              Open the sign-in page
            </a>
          )}
        </>
      ) : (
        <span>Connecting…</span>
      )}
      {onCancel && (
        <button type="button" className="connect-link" onClick={onCancel}>
          Cancel
        </button>
      )}
    </p>
  );
}

/** The key and its button. The key is gone from the page once it is sent. */
export function KeyForm({
  keyOf,
  host,
  busy,
  autoFocus,
  onKey,
  children,
}: {
  keyOf: Parameters<typeof KeyField>[0]['keyOf'];
  host: string;
  busy: boolean;
  autoFocus?: boolean;
  onKey: (key: string) => void;
  children?: ReactNode;
}) {
  const [key, setKey] = useState('');
  return (
    <form
      className="connect-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (!key.trim()) return;
        onKey(key.trim());
        setKey('');
      }}
    >
      <KeyField
        keyOf={keyOf}
        host={host}
        value={key}
        disabled={busy}
        autoFocus={autoFocus}
        onChange={setKey}
      />
      <div className="connect-actions">
        {children}
        <button
          type="submit"
          className="connect-button"
          disabled={busy || !key.trim()}
        >
          Connect
        </button>
      </div>
    </form>
  );
}

export function ConnectCard({
  id,
  name,
  initial,
  clicked = false,
  onChooseAnother,
  onGone,
}: {
  id: string;
  name: string;
  /** It is here because of a click, whose button is gone now. */
  clicked?: boolean;
  /** How it is, when that is known already. */
  initial?: AskedConnector;
  /** Only on a card where the owner chose it themselves. */
  onChooseAnother?: () => void;
  /** The connector was deleted, here or on another screen. */
  onGone?: () => void;
}) {
  const chat = useContext(ConnectorsContext);
  const connecting = useContext(ConnectingContext);
  const shown = useShown();
  /** null once the connector is gone. */
  const [asked, setAsked] = useState<AskedConnector | null | undefined>(
    initial,
  );
  const [withKey, setWithKey] = useState(false);
  const waiting = asked === undefined || !!asked?.waiting;
  const toChoose =
    !!asked && !waiting && asked.state === 'connected' && asked.noneRead;
  const { dotId, threadId } = chat ?? {};
  const card = useRef<HTMLElement>(null);
  useEffect(() => {
    if (clicked && document.activeElement === document.body)
      card.current?.focus();
  }, []);
  const run =
    connecting?.run?.connectorId === id || connecting?.run?.ref === id
      ? connecting.run
      : undefined;
  const look = () => {
    if (!dotId || document.visibilityState === 'hidden') return;
    api<{ connector: AskedConnector | null }>(
      `/dots/${dotId}/connectors/${id}?threadId=${encodeURIComponent(threadId!)}`,
    ).then(
      ({ connector }) => {
        setAsked(connector);
        if (!connector) onGone?.();
      },
      () => {
        /* the next look tries again */
      },
    );
  };
  useEffect(() => {
    if (!waiting || !shown) return;
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
    // What was done here shows at once.
  }, [id, dotId, threadId, waiting, shown, run?.phase]);
  // The owner chooses the tools in the form of the Dot.
  useLiveEvent('workspace.changed', () => {
    if (toChoose) look();
  });
  if (!chat || !asked || !(waiting || toChoose)) return null;

  const [text, way] = leftToDo(asked);
  const busy = run?.phase === 'starting' || run?.phase === 'waiting';
  const find = async () => asked;
  const showKey =
    !!asked.key &&
    !toChoose &&
    (way === 'key' ||
      (way === 'either' && asked.signIn === 'key') ||
      ((way === 'browser' || way === 'either') && (withKey || !!run?.tryKey)));
  const canSignIn = way === 'browser' || way === 'either';
  const other =
    onChooseAnother && asked.state !== 'connected' && !busy ? (
      <button type="button" className="connect-link" onClick={onChooseAnother}>
        Choose another
      </button>
    ) : null;
  return (
    <section
      ref={card}
      className="connect-card"
      aria-label={`Connect ${name}`}
      tabIndex={-1}
    >
      <div className="connect-head">
        {/* Not by its name: a Dot can have named it like a service that it is not. */}
        <ConnectorLogo presetId={asked.presetId} size={32} />
        <div role="status">
          <strong>{name}</strong>
          {!asked.presetId && (
            <span className="connect-host">{asked.host}</span>
          )}
          <span>
            {toChoose
              ? 'It is connected, but it does not say which of its tools only read. Choose what your Dot may use.'
              : text}
          </span>
        </div>
        {toChoose ? (
          <button
            type="button"
            className="connect-button"
            onClick={chat.chooseTools}
          >
            Choose tools
          </button>
        ) : way === 'page' ? (
          <a className="connect-button" href={connectorHash(id)}>
            Open it
          </a>
        ) : (
          canSignIn &&
          !showKey &&
          !busy && (
            <button
              type="button"
              className="connect-button"
              onClick={() => connecting?.signIn(id, find)}
            >
              Sign in
            </button>
          )
        )}
      </div>
      {showKey && !busy && (
        <KeyForm
          keyOf={asked.key!}
          host={asked.host}
          busy={busy}
          autoFocus={withKey || clicked}
          onKey={(key) => connecting?.connect(id, find, key)}
        >
          {canSignIn && (
            <button
              type="button"
              className="connect-link"
              onClick={() => connecting?.signIn(id, find)}
            >
              Sign in instead
            </button>
          )}
          {other}
        </KeyForm>
      )}
      {run && <RunNote run={run} onCancel={() => connecting?.cancel()} />}
      {!showKey &&
        !busy &&
        !toChoose &&
        (other || (canSignIn && asked.key)) && (
          <div className="connect-more">
            {canSignIn && asked.key && (
              <button
                type="button"
                className="connect-link"
                onClick={() => setWithKey(true)}
              >
                Use a key instead
              </button>
            )}
            {other}
          </div>
        )}
    </section>
  );
}
