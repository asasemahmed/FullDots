// The mark at the top of a request: what in it the owner has not approved before. A request without the
// mark is not called safe, and says nothing.
import { Sparkle } from 'lucide-react';
import {
  WHATS_NEW_TITLE,
  factText,
  type NewFact,
} from '../../shared/whats-new';
import './whats-new.css';

/** More would push the action itself out of sight. */
const SHOWN = 6;

export function WhatsNew({ facts }: { facts?: NewFact[] }) {
  if (!facts?.length) return null;
  const more = facts.length - SHOWN;
  return (
    <div className="whats-new" role="note">
      <strong>
        <Sparkle size={14} aria-hidden="true" />
        {WHATS_NEW_TITLE}
      </strong>
      <ul>
        {facts.slice(0, SHOWN).map((fact) => (
          <li key={`${fact.kind} ${fact.text}`}>{factText(fact)}</li>
        ))}
        {more > 0 && <li>And {more} more in the action</li>}
      </ul>
    </div>
  );
}
