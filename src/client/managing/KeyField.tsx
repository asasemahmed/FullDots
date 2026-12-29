// The field for the key of a service, on every card that connects one.
import { ExternalLink } from 'lucide-react';
import { useId } from 'react';
import type { ConnectKey } from '../../shared/connect';

export function KeyField({
  keyOf: { label, page, hint },
  host,
  value,
  disabled,
  autoFocus,
  onChange,
}: {
  keyOf: Pick<ConnectKey, 'label' | 'page' | 'hint'>;
  host: string;
  value: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="connect-key">
      <div>
        <label htmlFor={id}>{label}</label>
        {page && (
          <a href={page} target="_blank" rel="noreferrer noopener">
            Get one
            <ExternalLink size={12} aria-hidden="true" />
          </a>
        )}
      </div>
      <input
        id={id}
        type="password"
        autoComplete="new-password"
        spellCheck={false}
        placeholder="Paste it here"
        aria-describedby={`${id}-note`}
        value={value}
        disabled={disabled}
        autoFocus={autoFocus}
        onChange={(event) => onChange(event.target.value)}
      />
      <small id={`${id}-note`}>
        {hint ? `${hint} ` : ''}
        {`It is saved encrypted and goes only to ${host}, never into the chat or to the model.`}
      </small>
    </div>
  );
}
