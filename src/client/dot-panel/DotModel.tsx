import { useId } from 'react';
import type { Dot } from '../../shared/types';
import { ModelPicker, modelFields } from '../ModelPicker';
import { ReasoningEffortField } from '../ReasoningEffortField';

/** Changes some of a Dot's settings; null clears one. */
export type SaveDot = (patch: {
  [K in keyof Dot]?: Dot[K] | null;
}) => Promise<boolean>;

/** The model of a Dot and how long it may think, saved at once. The next turn uses them. */
export function DotModel({
  dot,
  defaultLabel,
  onSave,
  short,
  row,
}: {
  dot: Dot;
  defaultLabel: string | null;
  onSave: SaveDot;
  short?: boolean;
  row?: boolean;
}) {
  const id = useId();
  const providerId = dot.modelProviderId ?? null;
  return (
    <ModelPicker
      value={{ providerId, model: dot.model ?? '' }}
      onChange={(choice) => void onSave(modelFields(choice))}
      defaultLabel={defaultLabel}
      short={short}
      row={row}
      chosenOnly
      name={`Model of ${dot.name}`}
      footer={
        <ReasoningEffortField
          id={id}
          value={dot.reasoningEffort ?? null}
          onChange={(reasoningEffort) => void onSave({ reasoningEffort })}
          providerId={providerId}
        />
      }
    />
  );
}
