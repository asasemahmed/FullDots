// In the form of a Dot: whether it asks before it sends something out after reading text from outside, and
// which sources its owner trusts. A change is saved at once.
import { useEffect, useState } from 'react';
import {
  sourceText,
  type OutsideTextSettings,
} from '../../shared/outside-text';
import type { ApprovalMode } from '../../shared/types';
import { api } from '../api';
import { DotSwitchRow } from '../dot-form';
import '../dot-list.css';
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
      <div className="dot-list">
        <DotSwitchRow
          title="Ask after it has read a web page or an email"
          description={
            mode === 'off'
              ? 'No effect while it never asks. This switch is saved at once.'
              : 'Before it sends anything out, also under Allow. This switch is saved at once.'
          }
          checked={settings?.alarm ?? true}
          disabled={!settings}
          onChange={(alarm) => void change({ alarm })}
        />
        {!!settings?.trusted.length && settings.alarm && (
          <div className="outside-trusted">
            <p className="dot-list-note" id="outside-trusted">
              Sources you trust, which do not make it ask
            </p>
            <ul aria-labelledby="outside-trusted">
              {settings.trusted.map((source) => (
                <li key={`${source.kind} ${source.name}`}>
                  <span>{sourceText(source)}</span>
                  <button
                    type="button"
                    className="dot-quiet"
                    aria-label={`Stop trusting ${sourceText(source)}`}
                    onClick={() => void change({ distrust: [source] })}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
      {error && (
        <p className="dot-list-note is-problem" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
