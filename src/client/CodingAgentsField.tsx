import { useId } from 'react';
import { DotChoiceRow } from './dot-form';

export type CodingProviderChoice = 'claude' | 'codex';
const providerLabels: Record<CodingProviderChoice, string> = {
  claude: 'Claude Code',
  codex: 'Codex',
};

export interface CodingAgentsFieldProps {
  enabled: boolean;
  onChange: (value: boolean) => void;
  provider?: CodingProviderChoice;
  onProviderChange?: (value: CodingProviderChoice) => void;
  loading?: boolean;
  error?: string | null;
  disabled?: boolean;
  onRetry?: () => void;
}

export function CodingAgentsField({
  enabled,
  onChange,
  provider = 'claude',
  onProviderChange,
  loading = false,
  error = null,
  disabled = false,
  onRetry,
}: CodingAgentsFieldProps) {
  const inputId = useId();
  const descId = useId();
  const selectId = useId();
  const isDisabled = disabled || loading || Boolean(error);

  return (
    <>
      <label className="dlg-switch-row" htmlFor={inputId}>
        <span className="dlg-switch-text">
          <strong>Coding agents</strong>
          <small id={descId}>
            Claude Code or Codex writes code for it, while its computer is on
          </small>
        </span>
        <input
          id={inputId}
          type="checkbox"
          role="switch"
          className="dlg-sr"
          checked={enabled}
          disabled={isDisabled}
          aria-checked={enabled}
          aria-busy={loading}
          aria-describedby={descId}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="dlg-switch-track" aria-hidden="true" />
      </label>
      {enabled && onProviderChange && (
        <DotChoiceRow
          id={selectId}
          title="Coding agent"
          description="You sign in to it on that computer"
          value={provider}
          disabled={isDisabled}
          onChange={(id) => onProviderChange(id as CodingProviderChoice)}
        >
          {(Object.keys(providerLabels) as CodingProviderChoice[]).map((id) => (
            <option key={id} value={id}>
              {providerLabels[id]}
            </option>
          ))}
        </DotChoiceRow>
      )}
      {loading && (
        <p className="dlg-hint" role="status" aria-live="polite">
          Loading coding agent settings…
        </p>
      )}
      {error && (
        <div className="dlg-error" role="alert">
          <span>Could not load this. {error}</span>
          {onRetry && (
            <button type="button" className="dlg-btn" onClick={onRetry}>
              Retry
            </button>
          )}
        </div>
      )}
    </>
  );
}
