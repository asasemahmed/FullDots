// The line at the top right after a Dot was deleted: one click brings back the wrong one.
import { useEffect, useState } from 'react';
import type { Dot } from '../../shared/types';
import { ApiError } from '../api';
import { restoreDot } from './restore';
import './dots.css';

const SHOWN_MS = 15_000;

export function JustDeleted({
  dot,
  there,
  onRestored,
  onClose,
}: {
  dot: Dot;
  /** It is in the list: not taken out yet, or brought back in Settings. */
  there: boolean;
  onRestored: () => void;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  /** What came of Restore, when the owner has to know it. */
  const [told, setTold] = useState('');
  const waiting = !busy && !told;
  useEffect(() => {
    if (!waiting) return;
    // Afterwards it is still in Settings, under Deleted Dots.
    const timer = setTimeout(onClose, SHOWN_MS);
    return () => clearTimeout(timer);
  }, [waiting]);
  const restore = async () => {
    setBusy(true);
    try {
      const text = await restoreDot(dot);
      onRestored();
      if (text) setTold(text);
      else onClose();
    } catch (e) {
      setTold(
        e instanceof ApiError
          ? e.message
          : `${dot.name} could not be restored. Try again in Settings under Deleted Dots.`,
      );
    }
  };
  if (there && waiting) return null;
  return (
    <div className="notice just-deleted" role="status">
      <span>{told || `${dot.name} is deleted.`}</span>{' '}
      <button
        type="button"
        className="link-button"
        disabled={busy && !told}
        onClick={() => (told ? onClose() : void restore())}
      >
        {told ? 'OK' : 'Restore'}
      </button>
    </div>
  );
}
