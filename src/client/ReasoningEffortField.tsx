import { useEffect, useState } from 'react';
import { modelPreset } from '../shared/model-presets';
import {
  effortNames,
  reasoningEfforts,
  type ReasoningEffort,
} from '../shared/reasoning-effort';
import { api } from './api';
import { DotChoiceRow } from './dot-form';

interface Providers {
  providers: { id: string; name: string; presetId: string }[];
  defaultModel: { providerId: string } | null;
}

/** How long the model of a Dot may think. Offered where the provider of that model takes it. */
export function ReasoningEffortField({
  value,
  onChange,
  providerId,
  id: fieldId = 'dot-effort',
}: {
  value: ReasoningEffort | null;
  onChange: (value: ReasoningEffort | null) => void;
  /** The provider of the chosen model; null is the default one. */
  providerId: string | null;
  id?: string;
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
    <DotChoiceRow
      id={fieldId}
      title="Thinking effort"
      description={
        unavailable
          ? `${provider.name} does not take this. The model decides itself.`
          : 'Low is faster and costs less, High suits hard problems'
      }
      value={unavailable ? '' : (value ?? '')}
      disabled={unavailable}
      onChange={(next) => onChange((next || null) as ReasoningEffort | null)}
    >
      <option value="">Model default</option>
      {reasoningEfforts.map((effort) => (
        <option key={effort} value={effort}>
          {effortNames[effort]}
        </option>
      ))}
    </DotChoiceRow>
  );
}
