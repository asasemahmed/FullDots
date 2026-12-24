import { useEffect, useState } from 'react';
import { modelPreset } from '../shared/model-presets';
import {
  effortNames,
  reasoningEfforts,
  type ReasoningEffort,
} from '../shared/reasoning-effort';
import { api } from './api';

interface Providers {
  providers: { id: string; name: string; presetId: string }[];
  defaultModel: { providerId: string } | null;
}

/** How long the model of a Dot may think. Offered where the provider of that model takes it. */
export function ReasoningEffortField({
  value,
  onChange,
  providerId,
}: {
  value: ReasoningEffort | null;
  onChange: (value: ReasoningEffort | null) => void;
  /** The provider of the chosen model; null is the default one. */
  providerId: string | null;
}) {
  const [data, setData] = useState<Providers>();
  useEffect(() => {
    // Without a readable list the setting is offered: the provider then says what it does not take.
    api<Partial<Providers>>('/model-providers').then(
      ({ providers, defaultModel = null }) => {
        if (Array.isArray(providers)) setData({ providers, defaultModel });
      },
      () => undefined,
    );
  }, []);
  const id = providerId ?? data?.defaultModel?.providerId;
  const provider = data?.providers.find((one) => one.id === id);
  const unavailable =
    !!provider && !modelPreset(provider.presetId)?.effortField;
  return (
    <>
      <label className="dlg-label" htmlFor="dot-effort">
        Thinking effort
      </label>
      <select
        id="dot-effort"
        className="dlg-input dlg-select"
        value={unavailable ? '' : (value ?? '')}
        disabled={unavailable}
        aria-describedby="dot-effort-help"
        onChange={(event) =>
          onChange((event.target.value || null) as ReasoningEffort | null)
        }
      >
        <option value="">Model default</option>
        {reasoningEfforts.map((effort) => (
          <option key={effort} value={effort}>
            {effortNames[effort]}
          </option>
        ))}
      </select>
      <p className="dlg-hint" id="dot-effort-help">
        {unavailable
          ? `FullDots cannot set this for ${provider.name}. The model decides itself how long it thinks.`
          : 'Low answers sooner and costs less; High takes longer and suits hard problems. Only for models that think before they answer.'}
      </p>
    </>
  );
}
