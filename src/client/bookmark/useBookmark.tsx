// Parking one chat: the button in its header and the bookmark at its top.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Bookmark as BookmarkIcon } from 'lucide-react';
import {
  continueMessage,
  type Bookmark,
  type BookmarkLines,
} from '../../shared/bookmarks';
import { api } from '../api';
import { queueMessage } from '../queue/queued-messages';
import { useLiveEvent } from '../useLiveEvents';
import { BookmarkBar } from './BookmarkBar';

/** How often the page looks whether the Dot has written the lines. */
const WRITING_POLL_MS = 2000;

export function useBookmark({
  threadId,
  dotName,
  hasMessages,
  onError,
  focusBox,
}: {
  threadId: string;
  dotName: string;
  hasMessages: boolean;
  onError(message: string): void;
  focusBox(): void;
}) {
  const [bookmark, setBookmark] = useState<Bookmark | null>(null);
  const [parking, setParking] = useState(false);
  // Only the newest answer counts: a slow one must not bring back what was removed.
  const asked = useRef(0);
  const call = useCallback(
    async (method: string, body?: unknown) => {
      const turn = ++asked.current;
      const data = await api<{ bookmark?: Bookmark | null }>(
        `/conversations/${encodeURIComponent(threadId)}/bookmark`,
        method,
        body,
      );
      if (turn === asked.current) setBookmark(data.bookmark ?? null);
    },
    [threadId],
  );
  const refresh = useCallback(() => void call('GET').catch(() => {}), [call]);
  useEffect(() => {
    refresh();
  }, [refresh]);
  useLiveEvent('workspace.changed', refresh);
  const writing = !!bookmark?.writing;
  useEffect(() => {
    if (!writing) return;
    const timer = setInterval(refresh, WRITING_POLL_MS);
    return () => clearInterval(timer);
  }, [writing, refresh]);

  const park = async () => {
    setParking(true);
    try {
      await call('POST', {});
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not park this chat.');
    } finally {
      setParking(false);
    }
  };
  const remove = async () => {
    await call('DELETE', {});
    focusBox();
  };
  return {
    button: (
      <button
        className="icon-button"
        aria-label="Park this chat"
        title={
          bookmark
            ? 'This chat is parked'
            : `Park this: ${dotName} writes down where you stopped`
        }
        disabled={!hasMessages || !!bookmark || parking}
        onClick={() => void park()}
      >
        <BookmarkIcon size={18} />
      </button>
    ),
    bar: bookmark && (
      <BookmarkBar
        key={bookmark.parkedAt}
        bookmark={bookmark}
        dotName={dotName}
        onSave={(lines: BookmarkLines) => call('PUT', lines)}
        onContinue={async () => {
          const message = continueMessage(bookmark);
          await remove();
          queueMessage(threadId, message);
        }}
        onDone={remove}
      />
    ),
  };
}
