// When the owner wants to connect something and has not said what: they choose a service here, or give the address
// of a server of their own. Their click is the yes, so there is no second card.
import { ChevronRight, Search } from 'lucide-react';
import { useContext, useEffect, useId, useRef, useState } from 'react';
import {
  connectorPresets,
  prettyName,
  type ConnectorPreset,
} from '../../shared/connector-presets';
import type { AskedConnector } from '../../shared/types';
import { api } from '../api';
import { BrandLogo } from '../brands/BrandLogo';
import { filterPresets } from '../ConnectorGallery';
import { ConnectorLogo, CUSTOM_MARK } from '../connector-logos';
import { useLiveEvent } from '../useLiveEvents';
import { ConnectingContext } from './connecting';
import { ConnectCard, ConnectorsContext, RunNote } from './ConnectCard';
import './managing.css';

const SERVICES = connectorPresets.filter(
  ({ transport }) => transport === 'http',
);
/** Services that need a program on the computer of the owner, and setup by hand in the Store. */
const BY_HAND = connectorPresets.filter(
  ({ transport, env }) => transport === 'stdio' && env,
);
/** What most people look for, before they type. */
const FIRST = ['notion', 'linear', 'github', 'atlassian', 'stripe', 'airtable'];
const rank = ({ id }: ConnectorPreset) =>
  FIRST.includes(id) ? FIRST.indexOf(id) : FIRST.length;
const ORDERED = [...SERVICES].sort((a, b) => rank(a) - rank(b));
/** "mcp.example.com/mcp" is what people copy, too. */
const withScheme = (address: string) =>
  /^https?:\/\//i.test(address) ? address : `https://${address}`;

export function ChooseCard({
  card,
  service = '',
  old = false,
  onShow,
}: {
  /** Which one it is, as `callRef` names it. */
  card: string;
  /** What the Dot looks for, when it knows a word. */
  service?: string;
  /** The owner has written something else since. */
  old?: boolean;
  /** It has become longer, and the end of the chat may need to follow. */
  onShow?: () => void;
}) {
  const chat = useContext(ConnectorsContext);
  const connecting = useContext(ConnectingContext);
  const uid = useId();
  const [query, setQuery] = useState(() =>
    filterPresets(SERVICES, service).length ? service : '',
  );
  const [folded, setFolded] = useState(old);
  const [all, setAll] = useState(false);
  const [own, setOwn] = useState(false);
  const [address, setAddress] = useState('');
  /** What was chosen on this card, also before the page was loaded again. */
  const [chosen, setChosen] = useState<AskedConnector | null>();
  /** They look for another one here, and what they chose before still stands on the server. */
  const [again, setAgain] = useState(false);
  const section = useRef<HTMLElement>(null);
  /** What they click goes away with the click, so the focus has to go somewhere. */
  const clicked = useRef(false);
  const dotId = chat?.dotId;
  const run = connecting?.run?.ref === card ? connecting.run : undefined;
  useEffect(() => setFolded(old), [old]);
  useEffect(() => {
    onShow?.();
    if (clicked.current && document.activeElement === document.body)
      section.current?.focus();
  }, [own, folded, chosen]);
  const latest = useRef('');
  latest.current = `${dotId} ${card} ${again || !!run}`;
  const look = () => {
    const asked = latest.current;
    api<{ connector: AskedConnector | null }>(
      `/dots/${dotId}/asked/${encodeURIComponent(card)}`,
    ).then(
      // Something may have been clicked here in the meantime.
      ({ connector }) => latest.current === asked && setChosen(connector),
      () => setChosen((now) => now ?? null),
    );
  };
  useEffect(() => {
    if (dotId) look();
  }, [dotId, card]);
  // They can choose on another screen, too.
  useLiveEvent('workspace.changed', () => {
    if (dotId && !again && !run) look();
  });
  if (!chat || !connecting || chosen === undefined) return null;
  if (chosen)
    return (
      <ConnectCard
        key={chosen.id}
        id={chosen.id}
        name={chosen.name}
        initial={chosen}
        clicked={clicked.current}
        onChooseAnother={() => {
          clicked.current = true;
          connecting.cancel();
          setAgain(true);
          setChosen(null);
        }}
        onGone={look}
      />
    );

  if (folded && !run)
    return (
      <section
        ref={section}
        className="connect-card"
        aria-label="Connect a service"
        tabIndex={-1}
      >
        <div className="connect-head">
          <BrandLogo mark={CUSTOM_MARK} size={32} />
          <div>
            <strong>Connect a service</strong>
            <span>Nothing is chosen yet.</span>
          </div>
          <button
            type="button"
            className="connect-button"
            onClick={() => {
              clicked.current = true;
              setFolded(false);
            }}
          >
            Choose
          </button>
        </div>
      </section>
    );

  const choose = (what: Record<string, string>) => async () => {
    const { connector } = await api<{ connector: AskedConnector }>(
      `/dots/${chat.dotId}/connect`,
      'POST',
      { threadId: chat.threadId, card, ...what },
    );
    setAgain(false);
    setChosen(connector);
    return connector;
  };
  const busy = run?.phase === 'starting' || run?.phase === 'waiting';
  const pick = (preset: ConnectorPreset) => {
    clicked.current = true;
    setOwn(false);
    const find = choose({ preset: preset.id });
    // A service that takes a key can have it already. If not, the next card asks for it.
    if (preset.auth === 'oauth') connecting.signIn(card, find);
    else connecting.connect(card, find);
  };
  const found = query.trim() ? filterPresets(ORDERED, query) : ORDERED;
  const byHand = query.trim() ? filterPresets(BY_HAND, query) : [];
  const list = all || query.trim() ? found : found.slice(0, FIRST.length);
  return (
    <section
      ref={section}
      className="connect-card"
      aria-label="Connect a service"
      tabIndex={-1}
    >
      <div className="connect-title">
        <strong>Connect a service</strong>
        <label className="connect-search">
          <Search size={14} aria-hidden="true" />
          <span className="cx-sr">Search services</span>
          <input
            type="search"
            placeholder="Search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
      </div>
      {list.length ? (
        <ul className="connect-services">
          {list.map((preset) => (
            <li key={preset.id}>
              <button
                type="button"
                disabled={busy}
                title={preset.description}
                onClick={() => pick(preset)}
              >
                <ConnectorLogo presetId={preset.id} size={24} />
                <span>{prettyName(preset.id)}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : (
        !byHand.length && (
          <p className="connect-none">
            No service here has that name. If it has an MCP server, give its
            address.
          </p>
        )
      )}
      {!!byHand.length && (
        <p className="connect-none">
          {byHand.map(({ id }) => prettyName(id)).join(' and ')}{' '}
          {byHand.length === 1 ? 'needs' : 'need'} some setup by hand.{' '}
          <a href="#/store">Open the Store</a>
        </p>
      )}
      {own && !busy && (
        <form
          className="connect-form"
          onSubmit={(event) => {
            event.preventDefault();
            if (!address.trim()) return;
            clicked.current = true;
            connecting.connect(
              card,
              choose({ url: withScheme(address.trim()) }),
            );
          }}
        >
          <div className="connect-key">
            <label htmlFor={`${uid}-url`}>Address of the MCP server</label>
            <input
              id={`${uid}-url`}
              type="text"
              inputMode="url"
              autoComplete="off"
              autoCapitalize="off"
              spellCheck={false}
              autoFocus
              placeholder="https://mcp.example.com/mcp"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
            <small>
              If it needs a sign-in or a key, you are asked for it right here.
            </small>
          </div>
          <div className="connect-actions">
            <button
              type="submit"
              className="connect-button"
              disabled={!address.trim()}
            >
              Connect
            </button>
          </div>
        </form>
      )}
      {run && <RunNote run={run} onCancel={() => connecting.cancel()} />}
      <div className="connect-more">
        {!all && !query.trim() && ORDERED.length > FIRST.length && (
          <button
            type="button"
            className="connect-link"
            onClick={() => setAll(true)}
          >
            Show all {ORDERED.length}
          </button>
        )}
        {!own && (
          <button
            type="button"
            className="connect-link"
            disabled={busy}
            onClick={() => setOwn(true)}
          >
            <BrandLogo mark={CUSTOM_MARK} size={14} />
            Your own server
            <ChevronRight size={13} aria-hidden="true" />
          </button>
        )}
      </div>
    </section>
  );
}
