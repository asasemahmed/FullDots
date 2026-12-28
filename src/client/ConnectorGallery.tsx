import { useId, useState } from 'react';
import { Check, LoaderCircle } from 'lucide-react';
import { ConnectorLogo } from './connector-logos';
import {
  GalleryItem,
  GalleryRow,
  GallerySearch,
  type Tone,
} from './gallery-parts';
import { RegistryDiscover } from './RegistryDiscover';
import type { ConnectorDraft } from './ConnectorSheet';
import type {
  ConnectorPreset,
  ConnectorPresetCategory,
} from '../shared/connector-presets';
import type { ConnectorStatus, ConnectorView } from '../shared/types';

export const STDIO_OFF_NOTE =
  'Local program connectors are off. Set CONNECTORS_ALLOW_STDIO=true on the server to allow them.';

// ---- Names and captions ----------------------------------------------------

const PRETTY: Record<string, string> = {
  github: 'GitHub',
  paypal: 'PayPal',
  huggingface: 'Hugging Face',
  'google-drive': 'Google Drive',
  'google-calendar': 'Google Calendar',
  gmail: 'Gmail',
  monday: 'monday.com',
  deepwiki: 'DeepWiki',
  'cloudflare-docs': 'Cloudflare Docs',
  filesystem: 'Files',
  fetch: 'Web pages',
};

/** "github" -> "GitHub", "my-tool" -> "My Tool". */
export function prettyName(id: string): string {
  return (
    PRETTY[id] ??
    id
      .split(/[-_\s]+/)
      .filter(Boolean)
      .map((word) => word[0]!.toUpperCase() + word.slice(1))
      .join(' ')
  );
}

/** Presets show their friendly name; a connector keeps its own name unless it is the preset's default. */
export function connectorTitle(connector: ConnectorView): string {
  return connector.presetId && connector.name === connector.presetId
    ? prettyName(connector.presetId)
    : connector.name;
}

/** One muted line: the URL without its scheme, or the command. */
export function connectorSubtitle(connector: {
  transport: 'http' | 'stdio';
  url: string | null;
  command: string | null;
  args: string[];
}): string {
  if (connector.transport === 'stdio')
    return [connector.command ?? '', ...connector.args].join(' ').trim();
  return (connector.url ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
}

/** What is unusual about adding a connector. Most ask for a browser sign-in, and say nothing. */
export function presetTag(preset: ConnectorPreset): string | undefined {
  if (preset.transport === 'stdio') return 'Local program';
  if (preset.auth === 'oauth') return undefined;
  return preset.auth === 'token' ? 'Needs a token' : 'No sign-in';
}

export const CATEGORY_LABEL: Record<ConnectorPresetCategory, string> = {
  work: 'Work',
  dev: 'Developer tools',
  data: 'Data',
  files: 'Files',
  web: 'Web',
};
const CATEGORY_ORDER: ConnectorPresetCategory[] = [
  'work',
  'dev',
  'data',
  'files',
  'web',
];

export const categoryLabel = (category: string | undefined): string =>
  CATEGORY_LABEL[category as ConnectorPresetCategory] ?? 'Other';

export interface PresetGroup {
  category: ConnectorPresetCategory | 'other';
  presets: ConnectorPreset[];
}

/** Presets by category, in a fixed order; one without a known category goes last under Other. */
export function groupPresets(presets: ConnectorPreset[]): PresetGroup[] {
  const groups: PresetGroup[] = CATEGORY_ORDER.map((category) => ({
    category,
    presets: presets.filter((preset) => preset.category === category),
  }));
  groups.push({
    category: 'other',
    presets: presets.filter(
      (preset) => !CATEGORY_ORDER.includes(preset.category),
    ),
  });
  return groups.filter((group) => group.presets.length > 0);
}

// ---- Status ----------------------------------------------------------------

const STATE_LABEL: Record<ConnectorStatus['state'], string> = {
  connected: 'Connected',
  error: 'Error',
  missing_env: 'Setup needed',
  needs_auth: 'Not connected',
  disabled: 'Off',
  connecting: 'Connecting…',
};
const STATE_TONE: Record<ConnectorStatus['state'], Tone> = {
  connected: 'ok',
  error: 'bad',
  missing_env: 'warn',
  needs_auth: 'warn',
  disabled: 'neutral',
  connecting: 'neutral',
};

export const needsAttention = (connector: ConnectorView) =>
  connector.enabled &&
  ['needs_auth', 'missing_env', 'error'].includes(connector.status.state);

/**
 * The state on an open connector page. `detail` adds the reason next to it (an error text, the
 * missing variables). `live` makes it a status region, so a change (Connecting… to Connected) is
 * read out; the rows of the gallery never are.
 */
export function StatusPill({
  status,
  detail = true,
  live = false,
}: {
  status: ConnectorStatus;
  detail?: boolean;
  live?: boolean;
}) {
  return (
    <span className="cn-status" role={live ? 'status' : undefined}>
      <span
        className={`cn-pill cn-pill-${STATE_TONE[status.state]}`}
        data-state={status.state}
      >
        {status.state === 'connected' && (
          <Check size={12} strokeWidth={2.4} aria-hidden="true" />
        )}
        {status.state === 'connecting' && (
          <LoaderCircle
            size={12}
            strokeWidth={2.4}
            className="cx-spin"
            aria-hidden="true"
          />
        )}
        {STATE_LABEL[status.state]}
      </span>
      {detail && <StatusDetail status={status} />}
    </span>
  );
}

export function StatusDetail({ status }: { status: ConnectorStatus }) {
  if (status.state === 'error' && status.error)
    return <span className="cn-detail cn-detail-bad">{status.error}</span>;
  if (status.pasteAgain)
    return (
      <span className="cn-detail cn-detail-warn">
        Needs its key again: open it and paste it
      </span>
    );
  if (status.state === 'missing_env')
    return (
      <span className="cn-detail cn-detail-warn">
        Needs a key: paste it, or set{' '}
        {(status.missing ?? []).map((name, index) => (
          <span key={name}>
            {index > 0 && ', '}
            <code>{name}</code>
          </span>
        ))}{' '}
        in .env
      </span>
    );
  return null;
}

/** Which env variables are known to be set, from existing connectors' references. */
export function knownEnv(connectors: ConnectorView[]): Map<string, boolean> {
  const known = new Map<string, boolean>();
  for (const connector of connectors)
    for (const record of [connector.headers, connector.env])
      for (const value of Object.values(record ?? {}))
        // A pasted key is for one connector and says nothing about .env.
        if ('env' in value && !value.pasted) known.set(value.env, value.set);
  return known;
}

// ---- Filtering ---------------------------------------------------------------

export type GalleryFilter = 'all' | 'connected' | 'attention';
const FILTERS: { id: GalleryFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'connected', label: 'Connected' },
  { id: 'attention', label: 'Needs attention' },
];

const norm = (text: string) => text.trim().toLowerCase();
/** Every word somewhere: "mail google" finds what "google mail" finds. */
const hasWords = (needle: string, texts: string[]) => {
  const text = norm(texts.join(' '));
  return needle.split(/\s+/).every((word) => text.includes(word));
};

export function filterConnectors(
  connectors: ConnectorView[],
  query: string,
  filter: GalleryFilter,
): ConnectorView[] {
  const needle = norm(query);
  return connectors.filter((connector) => {
    if (filter === 'connected' && connector.status.state !== 'connected')
      return false;
    if (filter === 'attention' && !needsAttention(connector)) return false;
    if (!needle) return true;
    return hasWords(needle, [
      connector.name,
      connectorTitle(connector),
      connectorSubtitle(connector),
    ]);
  });
}

export function filterPresets(
  presets: ConnectorPreset[],
  query: string,
): ConnectorPreset[] {
  const needle = norm(query);
  if (!needle) return presets;
  return presets.filter((preset) =>
    hasWords(needle, [
      preset.id,
      preset.name,
      prettyName(preset.id),
      preset.description,
      preset.url ?? '',
      categoryLabel(preset.category),
    ]),
  );
}

export const isPresetBlocked = (preset: ConnectorPreset, allowStdio: boolean) =>
  !allowStdio && (preset.requiresStdio || preset.transport === 'stdio');

// ---- Gallery -------------------------------------------------------------------

export interface GalleryProps {
  connectors: ConnectorView[];
  presets: ConnectorPreset[];
  allowStdio: boolean;
  /** CONNECTORS_REGISTRY_SEARCH: lets the Discover tab search the public registry. */
  registrySearch?: boolean;
  /** Opens the connector form prefilled from a Discover result. Nothing is saved by it. */
  onAddRegistry?: ((draft: ConnectorDraft) => void) | undefined;
  /** The connector whose browser sign-in is in progress. */
  connectingId?: string;
  onOpenConnector: (connector: ConnectorView) => void;
  /** The row's "Connect": starts the browser sign-in. */
  onConnect: (connector: ConnectorView) => void;
  onOpenPreset: (preset: ConnectorPreset) => void;
  onCustom: () => void;
  initialQuery?: string;
  initialFilter?: GalleryFilter;
  initialTab?: GalleryTab;
}

function ConnectorRow({
  connector,
  preset,
  connecting,
  onOpen,
  onConnect,
}: {
  connector: ConnectorView;
  preset: ConnectorPreset | undefined;
  connecting: boolean;
  onOpen: () => void;
  onConnect: () => void;
}) {
  const { status } = connector;
  const tools = status.tools.length;
  const problem = status.state === 'error' || status.state === 'missing_env';
  const canConnect =
    connector.enabled &&
    status.state === 'needs_auth' &&
    connector.auth === 'oauth';
  const action = canConnect ? (
    <button
      type="button"
      className="cg-action"
      disabled={connecting}
      onClick={onConnect}
    >
      {connecting ? (
        <>
          <LoaderCircle size={14} className="cx-spin" aria-hidden="true" />
          Waiting…
        </>
      ) : (
        'Connect'
      )}
    </button>
  ) : (
    connector.enabled &&
    status.state === 'missing_env' && (
      <button type="button" className="cg-action" onClick={onOpen}>
        Set up
      </button>
    )
  );
  return (
    <GalleryRow
      logo={
        <ConnectorLogo
          presetId={connector.presetId}
          name={connector.name}
          url={connector.url}
          transport={connector.transport}
        />
      }
      name={connectorTitle(connector)}
      note={
        problem ? (
          <StatusDetail status={status} />
        ) : (
          (preset?.description ?? connectorSubtitle(connector))
        )
      }
      problem={problem}
      count={
        tools > 0 ? `${tools} ${tools === 1 ? 'tool' : 'tools'}` : undefined
      }
      state={STATE_LABEL[status.state]}
      tone={STATE_TONE[status.state]}
      busy={status.state === 'connecting'}
      action={action || undefined}
      onOpen={onOpen}
      data={{ 'data-connector': connector.name, 'data-state': status.state }}
    />
  );
}

export type GalleryTab = 'connectors' | 'discover';
const TABS: { id: GalleryTab; label: string }[] = [
  { id: 'connectors', label: 'Connectors' },
  { id: 'discover', label: 'Discover' },
];

/**
 * The tab a key moves to from `current`, following the WAI-ARIA tabs pattern: Left and Right
 * step (and wrap), Home and End jump. Undefined for any other key.
 */
export function galleryTabKey(
  current: GalleryTab,
  key: string,
): GalleryTab | undefined {
  const count = TABS.length;
  const index = TABS.findIndex((item) => item.id === current);
  if (key === 'ArrowRight') return TABS[(index + 1) % count]!.id;
  if (key === 'ArrowLeft') return TABS[(index - 1 + count) % count]!.id;
  if (key === 'Home') return TABS[0]!.id;
  if (key === 'End') return TABS[count - 1]!.id;
  return undefined;
}

export function ConnectorGallery({
  connectors,
  presets,
  allowStdio,
  registrySearch,
  onAddRegistry,
  connectingId,
  onOpenConnector,
  onConnect,
  onOpenPreset,
  onCustom,
  initialQuery = '',
  initialFilter = 'all',
  initialTab = 'connectors',
}: GalleryProps) {
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState<GalleryFilter>(initialFilter);
  const [tab, setTab] = useState<GalleryTab>(initialTab);
  const searchId = useId();
  const mine = filterConnectors(connectors, query, filter);
  const available = filterPresets(presets, query);
  const groups = groupPresets(available);
  const anyBlocked =
    !allowStdio && available.some((preset) => isPresetBlocked(preset, false));
  const showCustom = !norm(query) || 'custom connector'.includes(norm(query));
  const attention = connectors.filter(needsAttention).length;
  return (
    <div className="cg-root">
      <header className="cg-header">
        <p className="cg-subtitle">
          Give your Dots access to the tools you use. You sign in with your
          browser, and secrets stay on this computer.
        </p>
        <div className="cg-tools">
          <div
            className="cg-filter"
            role="tablist"
            aria-label="Connectors sections"
            onKeyDown={(event) => {
              const next = galleryTabKey(tab, event.key);
              if (!next) return;
              event.preventDefault();
              setTab(next);
              document.getElementById(`cg-tab-${next}`)?.focus();
            }}
          >
            {TABS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                id={`cg-tab-${item.id}`}
                className="cg-filter-btn"
                aria-selected={tab === item.id}
                aria-controls={
                  tab === item.id ? `cg-panel-${item.id}` : undefined
                }
                tabIndex={tab === item.id ? 0 : -1}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {tab === 'connectors' && (
            <GallerySearch
              id={searchId}
              label="Search connectors"
              value={query}
              onChange={setQuery}
            />
          )}
        </div>
      </header>

      {tab === 'discover' ? (
        <div
          role="tabpanel"
          id="cg-panel-discover"
          aria-labelledby="cg-tab-discover"
        >
          <RegistryDiscover
            enabled={!!registrySearch}
            allowStdio={allowStdio}
            onAdd={onAddRegistry}
            connectors={connectors}
            initialText={query.trim()}
          />
        </div>
      ) : (
        <div
          role="tabpanel"
          id="cg-panel-connectors"
          aria-labelledby="cg-tab-connectors"
        >
          {/* A search that finds none of yours goes straight to what you can add. */}
          {connectors.length > 0 && (mine.length > 0 || !norm(query)) && (
            <section
              className="cg-section"
              aria-labelledby={`${searchId}-mine`}
            >
              <div className="cg-section-head">
                <h3 className="cg-heading" id={`${searchId}-mine`}>
                  Your connectors{' '}
                  <span className="cg-heading-count">{mine.length}</span>
                </h3>
                <div className="cg-show" role="group" aria-label="Show">
                  {FILTERS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="cg-show-btn"
                      aria-pressed={filter === item.id}
                      onClick={() => setFilter(item.id)}
                    >
                      {item.label}
                      {item.id === 'attention' && attention > 0 && (
                        <span className="cg-badge">{attention}</span>
                      )}
                    </button>
                  ))}
                </div>
              </div>
              {mine.length > 0 ? (
                <ul className="cg-list">
                  {mine.map((connector) => (
                    <ConnectorRow
                      key={connector.id}
                      connector={connector}
                      preset={presets.find(
                        (preset) => preset.id === connector.presetId,
                      )}
                      connecting={connectingId === connector.id}
                      onOpen={() => onOpenConnector(connector)}
                      onConnect={() => onConnect(connector)}
                    />
                  ))}
                </ul>
              ) : (
                <p className="cg-empty">
                  {filter === 'attention'
                    ? 'Nothing needs attention.'
                    : 'None is connected yet.'}
                </p>
              )}
            </section>
          )}

          <section className="cg-section" aria-labelledby={`${searchId}-add`}>
            <h3 className="cg-heading" id={`${searchId}-add`}>
              Add a connector
            </h3>
            {connectors.length === 0 && !norm(query) && (
              <p className="cg-lead">
                No connectors yet. Pick one below to let a Dot use another
                service.
              </p>
            )}
            {groups.map((group) => (
              <div className="cg-group" key={group.category}>
                <h4 className="cg-group-title">
                  {categoryLabel(group.category)}
                </h4>
                <ul className="cg-items">
                  {group.presets.map((preset) => {
                    const existing = connectors.find(
                      (connector) => connector.presetId === preset.id,
                    );
                    const blocked = isPresetBlocked(preset, allowStdio);
                    return (
                      <GalleryItem
                        key={preset.id}
                        logo={
                          <ConnectorLogo
                            presetId={preset.id}
                            name={preset.name}
                            url={preset.url}
                            transport={preset.transport}
                          />
                        }
                        name={prettyName(preset.id)}
                        text={preset.description}
                        added={existing && !blocked ? 'Added' : undefined}
                        tag={blocked ? 'Off on this server' : presetTag(preset)}
                        blocked={blocked}
                        onOpen={() =>
                          existing
                            ? onOpenConnector(existing)
                            : onOpenPreset(preset)
                        }
                        data={{ 'data-preset': preset.id }}
                      />
                    );
                  })}
                </ul>
              </div>
            ))}
            {showCustom && (
              <div className="cg-group">
                {groups.length > 0 && (
                  <h4 className="cg-group-title">Your own server</h4>
                )}
                <ul className="cg-items">
                  <GalleryItem
                    logo={<ConnectorLogo />}
                    name="Custom connector"
                    text="Any MCP server, by its URL or as a local program"
                    onOpen={onCustom}
                    data={{ 'data-preset': 'custom' }}
                  />
                </ul>
              </div>
            )}
            {groups.length === 0 && (
              <p className="cg-empty">
                No connector here matches.{' '}
                <button
                  type="button"
                  className="cs-btn cs-btn-sm"
                  onClick={() => setTab('discover')}
                >
                  Look for “{query.trim()}” in Discover
                </button>
              </p>
            )}
            {/* Local programs are greyed out above; say why once, after them. */}
            {anyBlocked && (
              <p className="cg-note" role="note">
                {STDIO_OFF_NOTE}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
