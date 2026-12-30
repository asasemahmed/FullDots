import { useCallback, useEffect, useState } from 'react';
import type { ConversationSummary } from '../../shared/types';
import { useOtherWindows } from '../useOtherWindows';

const KEY = 'fulldots.chats.seen';

/** What the owner has seen: each chat's last activity when it was open, by the server's clock. */
export interface Seen {
  /** Activity up to here counts as seen, so nothing is unread the first time FullDots opens. */
  since: number;
  chats: Record<string, number>;
}

/** Chats with a reply the owner has not seen. A teammate's chat reports to the one that asked. */
export function unreadChats(
  chats: readonly ConversationSummary[],
  seen: Seen | undefined,
): ReadonlySet<string> {
  return new Set(
    chats
      .filter(
        (chat) =>
          seen &&
          !chat.empty &&
          !chat.handedBy &&
          (chat.updatedAt ?? 0) > (seen.chats[chat.id] ?? seen.since),
      )
      .map((chat) => chat.id),
  );
}

/** The marks after the owner says a chat is read, or is to be read again. */
export function withMarks(
  seen: Seen,
  chats: readonly ConversationSummary[],
  ids: Iterable<string>,
  read: boolean,
): Seen {
  const marked = new Set(ids);
  return {
    since: seen.since,
    chats: {
      ...seen.chats,
      ...Object.fromEntries(
        chats
          .filter((chat) => marked.has(chat.id) && chat.updatedAt)
          .map((chat) => [chat.id, chat.updatedAt! - (read ? 0 : 1)]),
      ),
    },
  };
}

function readSeen(): Seen | undefined {
  try {
    const seen = JSON.parse(localStorage.getItem(KEY) ?? '') as Seen;
    return typeof seen.since === 'number' && seen.chats ? seen : undefined;
  } catch {
    return undefined;
  }
}

/**
 * The unread chats, and how to mark some by hand. `openId` is the chat on screen, which is read as it changes.
 * shortcut: kept per browser, move it to the server when a phone should know what a PC has read.
 */
export function useUnread(
  chats: readonly ConversationSummary[] | undefined,
  openId: string | undefined,
): {
  unread: ReadonlySet<string>;
  mark: (ids: Iterable<string>, read: boolean) => void;
} {
  const [seen, setSeen] = useState(readSeen);
  const keep = useCallback((next: Seen) => {
    setSeen(next);
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {
      // Without storage the marks last until the page is closed.
    }
  }, []);
  // What was read in another window is read here too, and not undone by the next mark.
  useOtherWindows(KEY, () => setSeen(readSeen()));
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const change = () => setVisible(!document.hidden);
    change();
    document.addEventListener('visibilitychange', change);
    return () => document.removeEventListener('visibilitychange', change);
  }, []);
  const loaded = !!chats;
  const openAt =
    (visible && chats?.find((chat) => chat.id === openId)?.updatedAt) || 0;
  useEffect(() => {
    if (!chats) return;
    const current = seen ?? {
      since: Math.max(0, ...chats.map((chat) => chat.updatedAt ?? 0)),
      chats: {},
    };
    if (seen && (!openId || !openAt || current.chats[openId] === openAt))
      return;
    const known = new Set(chats.map((chat) => chat.id));
    keep({
      since: current.since,
      chats: Object.fromEntries(
        Object.entries({
          ...current.chats,
          ...(openId && openAt ? { [openId]: openAt } : {}),
        }).filter(([id]) => known.has(id)),
      ),
    });
    // Only a first load and activity in the open chat change what was seen.
  }, [loaded, openId, openAt]);
  return {
    unread: unreadChats(chats ?? [], seen),
    mark: (ids, read) =>
      chats && seen && keep(withMarks(seen, chats, ids, read)),
  };
}
