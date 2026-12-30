import './signing.css';

/** The switch of a task: what goes out waits for the owner's signature. */
export function HoldOutgoing({
  checked,
  disabled = false,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: (hold: boolean) => void;
}) {
  return (
    <label className="hold-outgoing">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        <strong>Hold what goes out</strong>
        <small>
          Works to the end without stopping for you. Messages and changes
          outside FullDots wait in your Inbox until you sign them.
        </small>
      </span>
    </label>
  );
}
