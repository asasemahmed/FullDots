// In the Inbox, a request to connect something leaves the page with the owner's yes. When there is still something
// to do for it, this says so and leads to the chat, where the card is.
import { MessageSquare } from 'lucide-react';
import { useContext, useRef } from 'react';
import type { Approval } from '../../shared/types';
import { ConnectingContext } from './connecting';
import { RunNote } from './ConnectCard';
import './managing.css';

export function ConnectNews({
  approvals,
  onOpenThread,
}: {
  approvals: readonly Approval[];
  onOpenThread: (threadId: string) => void;
}) {
  const connecting = useContext(ConnectingContext);
  /** The chat of every request that stood on this page. */
  const chats = useRef(new Map<string, string>());
  for (const { id, threadId, change } of approvals)
    if (change?.connect) chats.current.set(id, threadId);
  const run = connecting?.run;
  const threadId = run && chats.current.get(run.ref);
  if (
    !threadId ||
    run.phase === 'connected' ||
    approvals.some(({ id }) => id === run.ref)
  )
    return null;
  return (
    <section className="connect-card" aria-label="Connect a service">
      {run.phase === 'failed' && !run.message ? (
        <p className="connect-none" role="alert">
          It is not connected yet. A card in the chat shows what is missing.
        </p>
      ) : (
        <RunNote run={run} />
      )}
      <div className="connect-more">
        <button
          type="button"
          className="connect-link"
          onClick={() => onOpenThread(threadId)}
        >
          <MessageSquare size={13} aria-hidden="true" />
          Open conversation
        </button>
      </div>
    </section>
  );
}
