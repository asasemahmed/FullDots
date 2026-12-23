// The owner's answers to the guesses in one chat, shared with the cards in its transcript.
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import type { Assumption } from '../../shared/assumptions';
import { api } from '../api';
import { useLiveEvent } from '../useLiveEvents';
import { AssumptionList, type ShownAssumption } from './AssumptionList';

interface ChatAssumptions {
  threadId: string;
  /** Undefined until the first answer of the server. */
  rows?: ReadonlyMap<string, Assumption>;
  /** The Dot this chat belongs to; a guess of another one is corrected with a mention. */
  hostId: string;
  nameOf(dotId: string): string | undefined;
  refresh(): void;
}

export const AssumptionsContext = createContext<ChatAssumptions | undefined>(
  undefined,
);

/** `key` changes when the transcript shows new guesses; empty when it has none. */
export function useAssumptions(
  threadId: string,
  key: string,
  hostId: string,
  nameOf: (dotId: string) => string | undefined,
): ChatAssumptions {
  const [rows, setRows] = useState<ReadonlyMap<string, Assumption>>();
  const refresh = useCallback(async () => {
    try {
      const data = await api<{ assumptions: Assumption[] }>(
        `/conversations/${encodeURIComponent(threadId)}/assumptions`,
      );
      setRows(new Map(data.assumptions.map((row) => [row.id, row])));
    } catch {
      // The cards keep their last known answers.
    }
  }, [threadId]);
  useEffect(() => {
    if (key) void refresh();
  }, [key, refresh]);
  // An answer given in the inbox or another tab.
  useLiveEvent('inbox.changed', () => {
    if (key) void refresh();
  });
  return { threadId, rows, hostId, nameOf, refresh: () => void refresh() };
}

export function AssumptionCard({
  items,
  dotName,
}: {
  items: readonly ShownAssumption[];
  dotName: string;
}) {
  const chat = useContext(AssumptionsContext);
  if (!chat) return null;
  const rows = items.map((item) => ({ ...item, ...chat.rows?.get(item.id) }));
  const dotId = items
    .map((item) => chat.rows?.get(item.id)?.dotId)
    .find((id) => id);
  const other = dotId && dotId !== chat.hostId ? chat.nameOf(dotId) : undefined;
  return (
    <AssumptionList
      items={rows}
      threadId={chat.threadId}
      dotName={other ?? dotName}
      mention={other ? `@${other} ` : ''}
      canConfirm={!chat.rows || items.some((item) => chat.rows!.has(item.id))}
      onChanged={chat.refresh}
    />
  );
}
