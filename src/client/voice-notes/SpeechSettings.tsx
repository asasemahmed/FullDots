// Settings → Channels → Voice messages: which provider turns recordings into text.
import { useEffect, useId, useState } from 'react';
import { Mic } from 'lucide-react';
import type {
  ModelPreset,
  ModelProviderView,
} from '../../shared/model-presets';
import type { SpeechModel } from '../../shared/voice-notes';
import { api } from '../api';
import '../channels.css';

const DOCS_URL =
  'https://github.com/asasemahmed/FullDots/blob/main/docs/CHANNELS.md#voice-messages';

export function SpeechSettings({
  value,
  onSave,
}: {
  value: SpeechModel | null | undefined;
  /** False when it could not be saved. */
  onSave: (speech: SpeechModel | null) => Promise<boolean>;
}) {
  const [providers, setProviders] = useState<ModelProviderView[]>([]);
  const [presets, setPresets] = useState<ModelPreset[]>([]);
  const [providerId, setProviderId] = useState(value?.providerId ?? '');
  const [model, setModel] = useState(value?.model ?? '');
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ ok: boolean; text: string }>();
  const field = useId();

  useEffect(() => {
    let active = true;
    api<{ providers: ModelProviderView[]; presets: ModelPreset[] }>(
      '/model-providers',
    )
      .then((answer) => {
        if (!active || !Array.isArray(answer.providers)) return;
        setProviders(answer.providers);
        setPresets(answer.presets ?? []);
      })
      .catch(() => {
        if (active)
          setSaid({ ok: false, text: 'Could not load your providers.' });
      });
    return () => {
      active = false;
    };
  }, []);

  const presetOf = (provider: ModelProviderView) =>
    presets.find(({ id }) => id === provider.presetId);
  const modelOf = (provider: ModelProviderView) =>
    presetOf(provider)?.speechModel;
  // A custom or local provider can be a Whisper server at home. The others are known to do it or not.
  const choices = providers.filter(
    (provider) =>
      provider.id === value?.providerId ||
      (provider.enabled &&
        (provider.presetId === 'custom' ||
          presetOf(provider)?.local ||
          modelOf(provider))),
  );
  const choose = (id: string) => {
    setProviderId(id);
    const provider = providers.find((one) => one.id === id);
    setModel((provider && modelOf(provider)) ?? '');
    setSaid(undefined);
  };
  const save = async () => {
    setBusy(true);
    const saved = await onSave(
      providerId ? { providerId, model: model.trim() } : null,
    );
    setBusy(false);
    setSaid(
      saved
        ? { ok: true, text: 'Saved' }
        : { ok: false, text: 'Could not save that.' },
    );
  };

  return (
    <section className="ch-root" aria-labelledby={`${field}-title`}>
      <div className="ch-card">
        <div className="ch-card-header">
          <div className="ch-card-title-group">
            <Mic size={16} aria-hidden="true" />
            <h4 className="ch-card-title" id={`${field}-title`}>
              Voice messages
            </h4>
          </div>
        </div>
        <p className="dlg-hint">
          Send your Telegram bot a voice message, and your Inbox shows what is
          in it: reminders, notes and drafts to keep or discard. The recording
          goes to the provider you choose here. FullDots does not store it.
        </p>
        <div className="ch-field-group">
          <label className="dlg-label" htmlFor={`${field}-provider`}>
            Turn speech into text with
          </label>
          <select
            id={`${field}-provider`}
            className="dlg-input dlg-select"
            value={providerId}
            disabled={busy}
            onChange={(event) => choose(event.target.value)}
          >
            <option value="">Off</option>
            {choices.map(({ id, name }) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <p className="dlg-hint">
            Works with OpenAI, Groq and Mistral from Settings → Models. To keep
            recordings on your own computer, run a Whisper server and add it
            there as a custom provider.{' '}
            <a href={DOCS_URL} target="_blank" rel="noreferrer">
              How to set it up
            </a>
          </p>
        </div>
        {providerId && (
          <div className="ch-field-group">
            <label className="dlg-label" htmlFor={`${field}-model`}>
              Speech model
            </label>
            <input
              id={`${field}-model`}
              type="text"
              className="dlg-input"
              value={model}
              maxLength={200}
              disabled={busy}
              placeholder="The name of the model on that server"
              onChange={(event) => {
                setModel(event.target.value);
                setSaid(undefined);
              }}
            />
          </div>
        )}
        <div className="ch-card-footer">
          <div className="ch-feedback" aria-live="polite">
            {said && (
              <span className={said.ok ? 'ch-success-text' : 'ch-error-text'}>
                {said.text}
              </span>
            )}
          </div>
          <button
            type="button"
            className="dlg-btn dlg-primary"
            disabled={busy || (!!providerId && !model.trim())}
            onClick={() => void save()}
          >
            {busy ? 'Saving…' : 'Save voice messages'}
          </button>
        </div>
      </div>
    </section>
  );
}
