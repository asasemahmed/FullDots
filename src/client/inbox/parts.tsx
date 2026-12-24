// What the cards of the Inbox share: who it is from, and a button that shows it is working.
import { useState, type ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';
import type { Dot } from '../../shared/types';
import { relativeTime } from '../ApprovalsView';
import { Mascot, dotLook } from '../Mascot';

function When({ at }: { at: number }) {
  const label = relativeTime(at);
  if (!label) return null;
  const date = new Date(at);
  const valid = Number.isFinite(date.getTime());
  return (
    <time
      dateTime={valid ? date.toISOString() : undefined}
      title={valid ? date.toLocaleString() : undefined}
    >
      {label}
    </time>
  );
}

/** "Scout · in Morning news · 5 min ago", with the Dot's character. */
export function Who({
  dot,
  where,
  at,
  state = 'idle',
}: {
  dot?: Dot;
  where: string;
  at: number;
  state?: string;
}) {
  return (
    <div className="inbox-who">
      <span className="inbox-who-face">
        <Mascot
          small
          identity={dot?.id}
          {...dotLook(dot)}
          name={dot?.name}
          state={state}
          decorative
        />
      </span>
      <span className="inbox-who-text">
        <strong>{dot?.name ?? 'A Dot'}</strong>
        <span className="approval-meta">
          <span className="approval-where">in {where}</span>
          <span aria-hidden="true">·</span>
          <When at={at} />
        </span>
      </span>
    </div>
  );
}

/** Runs what a card does, and keeps the reason when it fails. */
export function useAttempt() {
  const [error, setError] = useState('');
  const attempt = (action: () => Promise<void>) => async () => {
    setError('');
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not do that.');
    }
  };
  return { error, attempt };
}

/** A button that shows a spinner while its action runs and reports a failure next to it. */
export function ActionButton({
  label,
  busyLabel,
  icon,
  tone = 'secondary',
  onAction,
  disabled,
}: {
  label: string;
  busyLabel: string;
  icon?: ReactNode;
  tone?: 'primary' | 'secondary' | 'link';
  onAction: () => Promise<void>;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={
        tone === 'link' ? 'approval-link has-icon' : `approval-btn is-${tone}`
      }
      disabled={busy || disabled}
      onClick={() => {
        setBusy(true);
        void onAction().finally(() => setBusy(false));
      }}
    >
      {busy ? (
        <LoaderCircle size={14} className="approval-spin" aria-hidden="true" />
      ) : (
        icon
      )}
      {busy ? busyLabel : label}
    </button>
  );
}
