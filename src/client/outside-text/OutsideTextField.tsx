// In the form of a Dot: whether it asks before it sends something out after reading text from outside, and
// which sources its owner trusts. A change is saved at once.
import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import {
  sourceText,
  type OutsideTextSettings,
} from '../../shared/outside-text';
import type { ApprovalMode } from '../../shared/types';
import { api } from '../api';
import './outside-text.css';

export function OutsideTextField({
  dotId,
  mode,
}: {
  dotId: string;
  mode: ApprovalMode;
}) {
  const [settings, setSettings] = useState<OutsideTextSettings>();
  const [error, setError] = useState('');
  const path = `/dots/${dotId}/outside-text`;
  useEffect(() => {
    const controller = new AbortController();
    api<OutsideTextSettings>(path, 'GET', undefined, controller.signal)
      .then(setSettings)
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Could not load this setting. Open the Dot again.');
      });
    return () => controller.abort();
  }, [path]);
  const change = async (body: {
    alarm?: boolean;
    distrust?: OutsideTextSettings['trusted'];
  }) => {
    setError('');
    try {
      setSettings(await api<OutsideTextSettings>(path, 'PATCH', body));
    } catch {
      setError('Could not save that. Try again.');
    }
  };
  return (
    <div className="outside-field">
      <label>
        <input
          type="checkbox"
          checked={settings?.alarm ?? true}
          disabled={!settings}
          onChange={(event) => void change({ alarm: event.target.checked })}
        />
        <span>
          <strong>
            Ask me before it sends something out after reading text from outside
          </strong>
          <small>
            A web page or an email can hold words written to steer a Dot. This
            is stronger than Allow.
            {mode === 'off' &&
              ' With approvals switched off it has no effect.'}{' '}
            A change here is saved at once.
          </small>
        </span>
      </label>
      {!!settings?.trusted.length && settings.alarm && (
        <>
          <p id="outside-trusted">
            Sources you trust, which do not make it ask:
          </p>
          <ul aria-labelledby="outside-trusted">
            {settings.trusted.map((source) => (
              <li key={`${source.kind} ${source.name}`}>
                {sourceText(source)}
                <button
                  type="button"
                  aria-label={`Stop trusting ${sourceText(source)}`}
                  onClick={() => void change({ distrust: [source] })}
                >
                  <X size={13} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
