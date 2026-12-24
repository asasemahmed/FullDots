// A long chat: tells the owner that the Dot works from a summary of the older messages, and shows it.
import { useCallback, useEffect, useState } from 'react';
import type { ChatSummary } from '../../shared/types';
import { api } from '../api';
import { useLiveEvent } from '../useLiveEvents';
import './chat-summary.css';

export function ChatSummaryNote({
  threadId,
  dotName,
}: {
  threadId: string;
  dotName: string;
}) {
  const [summary, setSummary] = useState<ChatSummary | null>(null);
  const refresh = useCallback(
    () =>
      void api<{ summary?: ChatSummary | null }>(
        `/conversations/${encodeURIComponent(threadId)}/summary`,
      )
        .then((data) => setSummary(data.summary ?? null))
        // The note only informs. The chat works without it.
        .catch(() => {}),
    [threadId],
  );
  useEffect(refresh, [refresh]);
  useLiveEvent('workspace.changed', refresh);
  if (!summary) return null;
  return (
    <details className="chat-summary">
      <summary>
        This chat is long, so {dotName} now gets a summary of the first{' '}
        {summary.messages} messages. Nothing was deleted. <span>Read it</span>
      </summary>
      <p>{summary.text}</p>
    </details>
  );
}
