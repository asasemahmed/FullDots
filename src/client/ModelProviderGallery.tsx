import { useId, useState } from 'react';
import { Check, Star } from 'lucide-react';
import { authHeaders } from './api';
import {
  GalleryItem,
  GalleryRow,
  GallerySearch,
  type Tone,
} from './gallery-parts';
import { ModelLogo } from './model-logos';
import { ModelPicker, type ModelChoice } from './ModelPicker';
import type { ModelPreset, ModelProviderView } from '../shared/model-presets';
import './model-providers.css';

// ---- Data ------------------------------------------------------------------------

export interface DefaultModel {
  providerId: string;
  model: string;
}

/** `GET /api/model-providers`. */
export interface ModelProvidersData {
  providers: ModelProviderView[];
  presets: ModelPreset[];
  defaultModel: DefaultModel | null;
  modelImages?: Record<string, boolean>;
}

// ---- Requests --------------------------------------------------------------------

export class ModelProviderRequestError extends Error {
  constructor(
    message: string,
    public status = 0,
    /** On a 409 (provider still in use): the Dots, or "default model", that use it. */
    public dots: string[] = [],
  ) {
    super(message);
  }
}

/** Like `api()`, but keeps the status and the `dots` list of a 409 and tolerates a 204. */
export async function providerRequest<T>(
  path: string,
  method = 'GET',
  body?: unknown,
): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      ...authHeaders(),
      // The server wants it on everything but a GET, a DELETE without a body too.
      ...(method === 'GET' ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (response.status === 204) return undefined as T;
  const data = (await response.json().catch(() => ({}))) as {
    error?: string;
    dots?: unknown;
  };
  if (!response.ok)
    throw new ModelProviderRequestError(
      data.error ?? `Request failed (${response.status}).`,
      response.status,
      Array.isArray(data.dots)
        ? data.dots.filter((dot): dot is string => typeof dot === 'string')
        : [],
    );
  return data as T;
}

// ---- Names and captions -----------------------------------------------------------

/** "https://api.groq.com/openai/v1/" -> "api.groq.com/openai/v1". */
export function hostPath(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/+$/, '');
}

export function presetOf(
  presets: ModelPreset[],
  view: Pick<ModelProviderView, 'presetId'>,
): ModelPreset | undefined {
  return presets.find((preset) => preset.id === view.presetId);
}

/** One muted line on a provider's own page: what it is and its address. */
export function providerSubtitle(
  view: ModelProviderView,
  preset: ModelPreset | undefined,
): string {
  const address = hostPath(view.baseUrl);
  return preset && preset.name !== view.name
    ? `${preset.name} at ${address}`
    : address;
}

/** One muted line in the list: how FullDots gets in. A server of your own shows where it is. */
export function providerNote(
  view: ModelProviderView,
  preset: ModelPreset | undefined,
): string {
  if (view.builtIn) return `From .env, ${hostPath(view.baseUrl)}`;
  const { key } = view;
  const access =
    preset?.local || view.presetId === 'custom'
      ? hostPath(view.baseUrl)
      : key.signedIn
        ? key.account
          ? `Signed in as ${key.account}`
          : 'Signed in'
        : key.kind === 'env'
          ? `Key from ${key.envName ?? '.env'}`
          : key.last4
            ? `Key ending in ${key.last4}`
            : 'API key';
  return preset && preset.name !== view.name
    ? `${preset.name}: ${access}`
    : access;
}

/** What is unusual about adding a provider. Its group already says how you connect. */
export function presetTag(preset: ModelPreset): string | undefined {
  return preset.signIn === 'or-key' ? 'or API key' : undefined;
}

export interface PresetGroup {
  id: 'sign-in' | 'key' | 'own';
  title: string;
  presets: ModelPreset[];
}

/** Presets by what you need for them, the easiest first. */
export function groupPresets(presets: ModelPreset[]): PresetGroup[] {
  const own = (preset: ModelPreset) => !!preset.local || preset.id === 'custom';
  const groups: PresetGroup[] = [
    {
      id: 'sign-in',
      title: 'Sign in with your account',
      presets: presets.filter((preset) => !!preset.signIn),
    },
    {
      id: 'key',
      title: 'Paste an API key',
      presets: presets.filter((preset) => !preset.signIn && !own(preset)),
    },
    {
      id: 'own',
      title: 'Your own computer or server',
      presets: presets.filter(own),
    },
  ];
  return groups.filter((group) => group.presets.length > 0);
}

// ---- Status -----------------------------------------------------------------------

export interface ProviderStatus {
  tone: Tone;
  label: string;
  /** The reason, shown on its own line under the name. */
  detail?: string;
}

/**
 * The state of a provider. `count` is the number of models, once known.
 * Order matters: a provider that is off says so before anything else.
 */
export function providerStatus(
  view: ModelProviderView,
  preset: ModelPreset | undefined,
  count?: number,
): ProviderStatus {
  if (!view.enabled) return { tone: 'neutral', label: 'Disabled' };
  if ((preset?.signIn === 'only' || view.key.signedIn) && !view.key.set)
    return {
      tone: 'warn',
      label: 'Signed out',
      detail: 'Your sign-in has ended. Sign in again.',
    };
  if (view.key.kind !== 'none' && !view.key.set)
    return {
      tone: 'warn',
      label: 'Key missing',
      detail:
        view.key.kind === 'env' && view.key.envName
          ? `Set ${view.key.envName} in the server .env and restart.`
          : 'The saved key could not be used. Paste it again.',
    };
  if (view.lastError)
    return preset?.local
      ? {
          tone: 'warn',
          label: 'Not running',
          detail: `${preset.name} did not answer. Start it, then test again.`,
        }
      : { tone: 'bad', label: 'Error', detail: view.lastError };
  if (count !== undefined)
    return {
      tone: 'ok',
      label: `${count} ${count === 1 ? 'model' : 'models'} ready`,
    };
  // Ready only after a test (or a model list) succeeded, the built-in .env provider included.
  if (view.lastTestedAt === null)
    return { tone: 'neutral', label: 'Not tested yet' };
  return { tone: 'ok', label: 'Ready' };
}

/** The state on an open provider page. `live` makes it a status region. */
export function StatusPill({
  status,
  live = false,
}: {
  status: ProviderStatus;
  live?: boolean;
}) {
  return (
    <span className="cn-status" role={live ? 'status' : undefined}>
      <span
        className={`cn-pill cn-pill-${status.tone}`}
        data-tone={status.tone}
      >
        {status.tone === 'ok' && (
          <Check size={12} strokeWidth={2.4} aria-hidden="true" />
        )}
        {status.label}
      </span>
    </span>
  );
}

// ---- Filtering ---------------------------------------------------------------------

const norm = (text: string) => text.trim().toLowerCase();

export function filterProviders(
  providers: ModelProviderView[],
  presets: ModelPreset[],
  query: string,
): ModelProviderView[] {
  const needle = norm(query);
  if (!needle) return providers;
  return providers.filter((view) =>
    [
      view.name,
      presetOf(presets, view)?.name ?? '',
      view.baseUrl,
      view.presetId,
    ].some((text) => norm(text).includes(needle)),
  );
}

export function filterPresets(
  presets: ModelPreset[],
  query: string,
): ModelPreset[] {
  const needle = norm(query);
  if (!needle) return presets;
  return presets.filter((preset) =>
    [preset.id, preset.name, preset.description].some((text) =>
      norm(text).includes(needle),
    ),
  );
}

/** Where the default model comes from, for the line under its name. */
export function defaultModelSource(
  defaultModel: DefaultModel,
  providers: ModelProviderView[],
): string {
  const provider = providers.find(
    (item) => item.id === defaultModel.providerId,
  );
  return provider?.builtIn
    ? 'the provider in .env'
    : (provider?.name ?? defaultModel.providerId);
}

// ---- Gallery -----------------------------------------------------------------------

export interface ModelGalleryProps {
  providers: ModelProviderView[];
  presets: ModelPreset[];
  defaultModel: DefaultModel | null;
  /** Model counts, for the cards whose list has been fetched. */
  counts?: Record<string, number>;
  /** A failed attempt to change the default model. */
  defaultError?: string;
  onOpenProvider: (provider: ModelProviderView) => void;
  onOpenPreset: (preset: ModelPreset) => void;
  onChangeDefault: (choice: ModelChoice) => void;
  initialQuery?: string;
}

function ProviderRow({
  view,
  preset,
  count,
  isDefault,
  onOpen,
}: {
  view: ModelProviderView;
  preset: ModelPreset | undefined;
  count: number | undefined;
  isDefault: boolean;
  onOpen: () => void;
}) {
  const status = providerStatus(view, preset, count);
  return (
    <GalleryRow
      logo={<ModelLogo presetId={view.presetId} />}
      name={view.name}
      mark={
        isDefault && (
          <span className="mp-is-default">
            <Star size={14} strokeWidth={1.5} aria-hidden="true" />
            Default
          </span>
        )
      }
      note={status.detail ?? providerNote(view, preset)}
      problem={!!status.detail}
      state={status.label}
      tone={status.tone}
      onOpen={onOpen}
      data={{ 'data-provider': view.id }}
    />
  );
}

export function ModelProviderGallery({
  providers,
  presets,
  defaultModel,
  counts = {},
  defaultError,
  onOpenProvider,
  onOpenPreset,
  onChangeDefault,
  initialQuery = '',
}: ModelGalleryProps) {
  const [query, setQuery] = useState(initialQuery);
  const searchId = useId();
  const mine = filterProviders(providers, presets, query);
  const groups = groupPresets(filterPresets(presets, query));
  const addedCount = (presetId: string) =>
    providers.filter((view) => view.presetId === presetId && !view.builtIn)
      .length;
  const userProviders = providers.filter((view) => !view.builtIn);
  const defaultProvider = defaultModel
    ? providers.find((view) => view.id === defaultModel.providerId)
    : undefined;
  return (
    <div className="cg-root mp-root">
      <header className="cg-header cg-header-line">
        <p className="cg-subtitle">
          Sign in, or bring your own keys. Keys are encrypted on this computer
          and never shown again.
        </p>
        <GallerySearch
          id={searchId}
          label="Search providers"
          value={query}
          onChange={setQuery}
        />
      </header>

      <section className="mp-default" aria-label="Default model">
        {defaultModel ? (
          <ModelLogo
            presetId={defaultProvider?.presetId}
            model={defaultModel.model}
          />
        ) : (
          <span className="mp-default-icon" aria-hidden="true">
            <Star size={18} strokeWidth={1.5} />
          </span>
        )}
        <div className="mp-default-text">
          <strong className="mp-default-name">
            {defaultModel?.model ?? 'No default model yet'}
          </strong>
          <span className="mp-default-note">
            {defaultModel
              ? `Default model from ${defaultModelSource(defaultModel, providers)}. Dots without a model of their own use it.`
              : 'Add a provider, then choose the model your Dots start with.'}
          </span>
          {defaultError && (
            <span className="mp-default-error" role="alert">
              {defaultError}
            </span>
          )}
        </div>
        {providers.length > 0 && (
          <ModelPicker
            variant="button"
            buttonLabel={defaultModel ? 'Change' : 'Choose'}
            allowDefault={false}
            value={{
              providerId: defaultModel?.providerId ?? null,
              model: defaultModel?.model ?? '',
            }}
            onChange={onChangeDefault}
          />
        )}
      </section>

      {/* A search that finds none of yours goes straight to what you can add. */}
      {mine.length > 0 && (
        <section className="cg-section" aria-labelledby={`${searchId}-mine`}>
          <h3 className="cg-heading" id={`${searchId}-mine`}>
            Your providers{' '}
            <span className="cg-heading-count">{mine.length}</span>
          </h3>
          <ul className="cg-list">
            {mine.map((view) => (
              <ProviderRow
                key={view.id}
                view={view}
                preset={presetOf(presets, view)}
                count={counts[view.id]}
                isDefault={defaultModel?.providerId === view.id}
                onOpen={() => onOpenProvider(view)}
              />
            ))}
          </ul>
        </section>
      )}

      <section className="cg-section" aria-labelledby={`${searchId}-add`}>
        <h3 className="cg-heading" id={`${searchId}-add`}>
          Add a provider
        </h3>
        {userProviders.length === 0 && !norm(query) && (
          <p className="cg-lead">
            {providers.length === 0
              ? 'No providers yet. Pick one below to give your Dots a model.'
              : 'Only the .env provider so far. Pick another below to use more models.'}
          </p>
        )}
        {groups.map((group) => (
          <div className="cg-group" key={group.id}>
            <h4 className="cg-group-title">{group.title}</h4>
            <ul className="cg-items">
              {group.presets.map((preset) => {
                const added = addedCount(preset.id);
                return (
                  <GalleryItem
                    key={preset.id}
                    logo={<ModelLogo presetId={preset.id} />}
                    name={preset.name}
                    text={preset.description.replace(/\.$/, '')}
                    added={
                      added > 1 ? `${added} added` : added ? 'Added' : undefined
                    }
                    tag={presetTag(preset)}
                    onOpen={() => onOpenPreset(preset)}
                    data={{ 'data-preset': preset.id }}
                  />
                );
              })}
            </ul>
          </div>
        ))}
        {groups.length === 0 && (
          <p className="cg-empty">No provider to add matches.</p>
        )}
        <p className="cg-footnote" role="note">
          Looking for Perplexity? Add OpenRouter and use its perplexity/ models.
        </p>
      </section>
    </div>
  );
}
