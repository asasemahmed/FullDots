// The mark on a request that could send something out of a chat that has read text from outside.
import { useState } from 'react';
import { MailWarning } from 'lucide-react';
import {
  sourcesText,
  type OutsideSource,
  type OutsideTextSettings,
} from '../../shared/outside-text';
import { api } from '../api';
import './outside-text.css';

export function OutsideNote({
  sources,
  dotId,
  canTrust = true,
}: {
  sources?: OutsideSource[];
  dotId: string;
  /** False where trust changes nothing: a change of FullDots itself always shows what was read. */
  canTrust?: boolean;
}) {
  const [state, setState] = useState<'open' | 'busy' | 'trusted' | 'failed'>(
    'open',
  );
  if (!sources?.length) return null;
  const trust = async () => {
    setState('busy');
    try {
      await api<OutsideTextSettings>(`/dots/${dotId}/outside-text`, 'PATCH', {
        trust: sources,
      });
      setState('trusted');
    } catch {
      setState('failed');
    }
  };
  return (
    <div className="approval-unseen outside-note" role="note">
      <strong>
        <MailWarning size={14} aria-hidden="true" />
        This chat has read text from outside
      </strong>
      <p>
        From {sourcesText(sources)}. Such text can try to steer a Dot. Check
        that this is what you asked for.
      </p>
      {!canTrust ? null : state === 'trusted' ? (
        <p role="status">
          Trusted. This Dot will not ask because of{' '}
          {sources.length === 1 ? 'it' : 'them'} again. This request still needs
          your answer.
        </p>
      ) : (
        <button
          type="button"
          className="approval-link"
          disabled={state === 'busy'}
          onClick={() => void trust()}
        >
          Trust {sources.length === 1 ? 'this source' : 'these sources'} from
          now on
        </button>
      )}
      {state === 'failed' && (
        <p role="alert">Could not save that. Try again.</p>
      )}
    </div>
  );
}
