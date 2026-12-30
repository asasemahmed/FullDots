// The parts of a settings page: a heading over a card of rows, each with its control at the end.
import type { ReactNode } from 'react';
import './settings.css';

export const SettingsGroup = ({
  title,
  note,
  children,
}: {
  title: string;
  note?: ReactNode;
  children: ReactNode;
}) => (
  <section className="set-group">
    <h3>{title}</h3>
    {note && <p>{note}</p>}
    <div className="set-card">{children}</div>
  </section>
);

export const SettingRow = ({
  title,
  note,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  children?: ReactNode;
}) => (
  <div className="set-row">
    <div className="set-text">
      <strong>{title}</strong>
      {note && <small>{note}</small>}
    </div>
    {children}
  </div>
);

export const SwitchRow = ({
  title,
  note,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  note?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) => (
  <label className="set-row">
    <span className="set-text">
      <strong>{title}</strong>
      {note && <small>{note}</small>}
    </span>
    <input
      type="checkbox"
      role="switch"
      className="set-switch"
      aria-label={title}
      checked={checked}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  </label>
);

/** One choice of a few, side by side. */
export function Segments<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="set-segments" role="radiogroup" aria-label={label}>
      {options.map((option) => (
        <label key={option.value}>
          <input
            type="radio"
            name={`set-${label}`}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
          />
          <span>{option.label}</span>
        </label>
      ))}
    </div>
  );
}
