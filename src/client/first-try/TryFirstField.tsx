// Settings → General: what the owner wants to stay good at.
import { useId } from 'react';
import './first-try.css';

export function TryFirstField({
  value,
  onChange,
}: {
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <div className="try-first-field">
      <label htmlFor={id}>What you want to stay good at</label>
      <input
        id={id}
        value={value}
        placeholder="pricing, writing offers"
        autoComplete="off"
        aria-describedby={`${id}-note`}
        onChange={(event) => onChange(event.target.value)}
      />
      <small id={`${id}-note`}>
        A Dot asks for your own try at these before it helps, and you can always
        skip it. Put commas between them. Empty means off.
      </small>
    </div>
  );
}
