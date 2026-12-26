// The first thing someone new sees: connecting a model, here and now. Sign in, use a program that
// already runs on this computer, or paste a key; then choose a model and start.
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ExternalLink,
  LoaderCircle,
} from 'lucide-react';
import {
  modelPreset,
  starterModel,
  type ModelInfo,
  type ModelPreset,
  type ModelProviderView,
} from '../../shared/model-presets';
import type { Dot } from '../../shared/types';
import { dotLook, Mascot } from '../Mascot';
import { ModelLogo } from '../model-logos';
import {
  providerRequest,
  type ModelProvidersData,
} from '../ModelProviderGallery';
import {
  keyValueProblem,
  type ModelsListResult,
  type TestResult,
} from '../ModelProviderPage';
import {
  FIRST_KEYS,
  keyPresets,
  modelChoices,
  providerOfKey,
  waitingProvider,
} from './connect-model';
import { useModelSignIn } from './useModelSignIn';
import './start.css';

const MODELS_SHOWN = 60;
const textOf = (error: unknown) =>
  error instanceof Error ? error.message : 'That did not work. Try again.';

/** `models` is not known of a program that FullDots has to start first. */
type Nearby = { presetId: string; models?: number };
type KeyInput = { kind: 'stored'; value: string } | { kind: 'none' };

export function ConnectStart({
  dot,
  onReady,
  onSettings,
}: {
  dot: Dot;
  /** A model is chosen: the chat can begin. */
  onReady: () => void | Promise<void>;
  onSettings: () => void;
}) {
  const [data, setData] = useState<ModelProvidersData>();
  const [nearby, setNearby] = useState<Nearby[]>([]);
  const [providerId, setProviderId] = useState<string>();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const next = await providerRequest<ModelProvidersData>('/model-providers');
    setData(next);
    return next;
  }, []);
  const lookNearby = useCallback(
    () =>
      providerRequest<{ nearby: Nearby[] }>('/model-providers/nearby')
        .then((result) => setNearby(result.nearby))
        .catch(() => undefined),
    [],
  );
  useEffect(() => {
    load()
      .then((next) => setProviderId(waitingProvider(next)?.id))
      .catch((reason) => setError(textOf(reason)));
    void lookNearby();
  }, [load, lookNearby]);

  const connected = async (id: string) => {
    await load().catch(() => undefined);
    setProviderId(id);
  };
  const signIn = useModelSignIn(connected);
  const own = (presetId: string) =>
    data?.providers.find((view) => view.presetId === presetId && !view.builtIn);

  /** Saves the key, tries it, and takes back a new provider that did not work. */
  const connect = async (preset: ModelPreset, key: KeyInput) => {
    setBusy(preset.id);
    setError('');
    try {
      const had = own(preset.id);
      const view = had
        ? await providerRequest<ModelProviderView>(
            `/model-providers/${encodeURIComponent(had.id)}`,
            'PATCH',
            { key, enabled: true },
          )
        : await providerRequest<ModelProviderView>('/model-providers', 'POST', {
            presetId: preset.id,
            key,
          });
      const path = `/model-providers/${encodeURIComponent(view.id)}`;
      const result = await providerRequest<TestResult>(
        `${path}/test`,
        'POST',
        {},
      );
      if (result.ok) await connected(view.id);
      else {
        if (!had) await providerRequest(path, 'DELETE');
        setError(
          `${preset.name} did not accept that. ${result.error ?? ''}`.trim(),
        );
      }
    } catch (reason) {
      setError(textOf(reason));
    }
    setBusy('');
  };

  const provider = data?.providers.find((view) => view.id === providerId);
  const waiting = signIn.state.phase === 'waiting' ? signIn.state : undefined;
  const problem = signIn.state.phase === 'failed' ? signIn.state.error : error;

  return (
    <section className="connect" aria-label="Connect a model">
      <div className="connect-dot">
        <Mascot
          identity={dot.id}
          {...dotLook(dot)}
          name={dot.name}
          state={waiting || busy ? 'thinking' : provider ? 'complete' : 'idle'}
          hero
        />
      </div>
      {provider ? (
        <ModelStep
          key={provider.id}
          dotName={dot.name}
          provider={provider}
          onBack={() => setProviderId(undefined)}
          onReady={onReady}
        />
      ) : waiting ? (
        <div className="connect-wait">
          <h1>Finish in the {modelPreset(waiting.presetId)?.name} window</h1>
          {waiting.code && (
            <p className="connect-code">
              That page has to show this code
              <strong>{waiting.code}</strong>
            </p>
          )}
          <p className="connect-note" role="status">
            <LoaderCircle size={15} className="cx-spin" aria-hidden="true" />
            Waiting for you to sign in. This page goes on by itself.
          </p>
          <div className="connect-row">
            {waiting.url && (
              <a
                className="connect-quiet"
                href={waiting.url}
                target="_blank"
                rel="noreferrer noopener"
              >
                No window? Open it here
                <ExternalLink size={13} aria-hidden="true" />
              </a>
            )}
            <button
              type="button"
              className="connect-quiet"
              onClick={signIn.cancel}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <>
          <header className="connect-head">
            <p>Welcome to FullDots</p>
            <h1>Connect a model and {dot.name} is ready.</h1>
          </header>
          {problem && (
            <p className="connect-problem" role="alert">
              {problem}
            </p>
          )}
          <div className="connect-ways">
            {(data?.presets ?? [])
              .filter((preset) => preset.signInText)
              .map((preset) => (
                <WayButton
                  key={preset.id}
                  presetId={preset.id}
                  title={`Continue with ${preset.name}`}
                  text={preset.signInText!}
                  disabled={!!busy}
                  onClick={() => {
                    setError('');
                    void signIn.start(preset.id, own(preset.id)?.id);
                  }}
                />
              ))}
            {nearby.map(({ presetId, models }) => {
              const preset = modelPreset(presetId)!;
              return (
                <WayButton
                  key={presetId}
                  presetId={presetId}
                  title={`Use ${preset.name}`}
                  text={
                    models === undefined
                      ? 'Found on this computer. No account, no key.'
                      : models
                        ? `Found on this computer, with ${models} ${models === 1 ? 'model' : 'models'}.`
                        : 'Found on this computer. Download a model in it first.'
                  }
                  busy={busy === presetId}
                  disabled={!!busy || models === 0}
                  onClick={() => void connect(preset, { kind: 'none' })}
                />
              );
            })}
          </div>
          <KeyForm
            presets={keyPresets(data?.presets ?? [])}
            busy={busy}
            onConnect={(preset, value) =>
              void connect(preset, { kind: 'stored', value })
            }
          />
          <p className="connect-foot">
            {nearby.length === 0 && (
              <button type="button" onClick={() => void lookNearby()}>
                Look for Ollama, LM Studio or OpenCode on this computer
              </button>
            )}
            <button type="button" onClick={onSettings}>
              Another server or a .env key
            </button>
          </p>
        </>
      )}
    </section>
  );
}

function WayButton({
  presetId,
  title,
  text,
  busy = false,
  disabled,
  onClick,
}: {
  presetId: string;
  title: string;
  text: string;
  busy?: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="connect-way"
      disabled={disabled}
      onClick={onClick}
    >
      <ModelLogo presetId={presetId} size={40} />
      <span>
        <strong>{title}</strong>
        <small>{text}</small>
      </span>
      {busy ? (
        <LoaderCircle size={16} className="cx-spin" aria-label="Connecting" />
      ) : (
        <ArrowRight size={16} aria-hidden="true" />
      )}
    </button>
  );
}

function KeyForm({
  presets,
  busy,
  onConnect,
}: {
  presets: ModelPreset[];
  busy: string;
  onConnect: (preset: ModelPreset, value: string) => void;
}) {
  const uid = useId();
  const [chosen, setChosen] = useState('openai');
  const [value, setValue] = useState('');
  const [more, setMore] = useState(false);
  const [tried, setTried] = useState(false);
  const preset = presets.find(({ id }) => id === chosen);
  const shown = presets.filter(
    ({ id }) => more || FIRST_KEYS.includes(id) || id === chosen,
  );
  const problem = tried ? keyValueProblem(value) : '';
  return (
    <form
      className="connect-key"
      onSubmit={(event) => {
        event.preventDefault();
        setTried(true);
        if (preset && !keyValueProblem(value)) onConnect(preset, value.trim());
      }}
    >
      <fieldset>
        <legend>Or paste an API key</legend>
        <div className="connect-chips">
          {shown.map(({ id, name }) => (
            <label key={id} className="connect-chip">
              <input
                type="radio"
                name={`${uid}-provider`}
                checked={id === chosen}
                onChange={() => setChosen(id)}
              />
              <ModelLogo presetId={id} size={20} />
              {name}
            </label>
          ))}
          {!more && (
            <button
              type="button"
              className="connect-chip"
              onClick={() => setMore(true)}
            >
              More
            </button>
          )}
        </div>
      </fieldset>
      <div className="connect-field">
        <input
          type="password"
          aria-label={`${preset?.name ?? ''} API key`}
          aria-invalid={!!problem || undefined}
          aria-describedby={`${uid}-hint`}
          placeholder={
            preset?.keyHint
              ? `${preset.keyHint.prefix.at(-1)}…`
              : 'Paste your key'
          }
          value={value}
          autoComplete="off"
          spellCheck={false}
          data-lpignore="true"
          data-1p-ignore="true"
          onChange={(event) => {
            setValue(event.target.value);
            setTried(false);
            setChosen(providerOfKey(event.target.value, chosen, presets));
          }}
        />
        <button
          type="submit"
          className="connect-go"
          disabled={!!busy || !preset || !value.trim()}
        >
          {busy && busy === chosen ? 'Checking…' : 'Connect'}
        </button>
      </div>
      <p className="connect-hint" id={`${uid}-hint`}>
        {problem || (
          <>
            Encrypted on your FullDots, never shown again.{' '}
            {preset?.keysUrl && (
              <a
                href={preset.keysUrl}
                target="_blank"
                rel="noreferrer noopener"
              >
                Get a key from {preset.name}
                <ExternalLink size={12} aria-hidden="true" />
              </a>
            )}
          </>
        )}
      </p>
    </form>
  );
}

function ModelStep({
  dotName,
  provider,
  onBack,
  onReady,
}: {
  dotName: string;
  provider: ModelProviderView;
  onBack: () => void;
  onReady: () => void | Promise<void>;
}) {
  const [models, setModels] = useState<ModelInfo[]>();
  const [chosen, setChosen] = useState('');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const uid = useId();
  useEffect(() => {
    heading.current?.focus();
    let active = true;
    providerRequest<ModelsListResult>(
      `/model-providers/${encodeURIComponent(provider.id)}/models`,
    )
      .then((result) => {
        if (!active) return;
        setModels(result.models);
        setChosen(
          starterModel(modelPreset(provider.presetId), result.models) ?? '',
        );
        setError(result.error ?? '');
      })
      .catch((reason) => {
        if (!active) return;
        setModels([]);
        setError(textOf(reason));
      });
    return () => {
      active = false;
    };
  }, [provider.id, provider.presetId]);

  const program = modelPreset(provider.presetId)?.program;
  const typed = query.trim();
  const found = modelChoices(models ?? [], query);
  // The chosen one is at the top, however long the list is.
  const picked = found.find(({ id }) => id === chosen);
  const shown = (
    picked ? [picked, ...found.filter((model) => model !== picked)] : found
  ).slice(0, MODELS_SHOWN);

  const start = async () => {
    setSaving(true);
    setError('');
    try {
      await providerRequest('/model-providers/default', 'PUT', {
        providerId: provider.id,
        model: chosen,
      });
      await onReady();
    } catch (reason) {
      setError(textOf(reason));
      setSaving(false);
    }
  };

  return (
    <form
      className="connect-models"
      onSubmit={(event) => {
        event.preventDefault();
        if (chosen && !saving) void start();
      }}
    >
      <header className="connect-head">
        <p className="connect-ok">
          <Check size={14} aria-hidden="true" />
          {provider.name} is connected
          {provider.key.account ? ` as ${provider.key.account}` : ''}
        </p>
        <h1 ref={heading} tabIndex={-1}>
          Choose a model for {dotName}.
        </h1>
      </header>
      {error && (
        <p className="connect-problem" role="alert">
          {error}
        </p>
      )}
      {program && (
        <p className="connect-hint">
          {program.notice}{' '}
          <a href={program.noticeUrl} target="_blank" rel="noreferrer noopener">
            What each model keeps
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        </p>
      )}
      {!models ? (
        <p className="connect-note" role="status">
          <LoaderCircle size={15} className="cx-spin" aria-hidden="true" />
          Looking at what {provider.name} has…
        </p>
      ) : (
        <>
          {(models.length > 6 || models.length === 0) && (
            <input
              type="search"
              className="connect-search"
              aria-label="Find a model"
              placeholder={
                models.length
                  ? `Find one of ${models.length} models`
                  : 'Type the name of a model'
              }
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          )}
          <div className="connect-list" role="radiogroup" aria-label="Models">
            {shown.map(({ id, name, tools }) => (
              <label key={id} className="connect-model">
                <input
                  type="radio"
                  name={`${uid}-model`}
                  checked={id === chosen}
                  onChange={() => setChosen(id)}
                />
                <span>
                  <strong>{name ?? id}</strong>
                  {name && <small>{id}</small>}
                </span>
                {tools === false && (
                  <em title="A Dot can chat with it, but not use tools.">
                    Chat only
                  </em>
                )}
              </label>
            ))}
            {typed && shown.length === 0 && (
              <label className="connect-model">
                <input
                  type="radio"
                  name={`${uid}-model`}
                  checked={chosen === typed}
                  onChange={() => setChosen(typed)}
                />
                <span>
                  <strong>Use “{typed}”</strong>
                  <small>Not in the list</small>
                </span>
              </label>
            )}
          </div>
        </>
      )}
      <div className="connect-row">
        <button type="button" className="connect-quiet" onClick={onBack}>
          <ArrowLeft size={14} aria-hidden="true" />
          Connect something else
        </button>
        <button
          type="submit"
          className="connect-go"
          disabled={!chosen || saving}
        >
          {saving ? 'Starting…' : 'Start chatting'}
        </button>
      </div>
    </form>
  );
}
