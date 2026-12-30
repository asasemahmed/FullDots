import { useCallback, useEffect, useState } from 'react';
import { useOtherWindows } from '../useOtherWindows';

const KEY = 'fulldots.chats.tabs';
/** For all Dots together: past this the tab opened longest ago closes by itself. */
const LIMIT = 60;

export function openTab(tabs: string[], id: string, limit = LIMIT): string[] {
  return tabs.includes(id) ? tabs : [...tabs, id].slice(-limit);
}

function read(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(saved)
      ? saved.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
}

/**
 * The chats the owner opened and did not close, in the order they were opened.
 * shortcut: kept in this browser only, move it to the server when tabs should follow the owner.
 */
export function useOpenTabs(
  selectedId?: string,
): [string[], (id: string) => void] {
  const [tabs, setTabs] = useState(read);
  useEffect(() => {
    if (selectedId) setTabs((current) => openTab(current, selectedId));
  }, [selectedId]);
  useOtherWindows(KEY, () => setTabs(read()));
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(tabs));
    } catch {
      // Without storage the tabs last until the page is reloaded.
    }
  }, [tabs]);
  const close = useCallback(
    (id: string) => setTabs((current) => current.filter((tab) => tab !== id)),
    [],
  );
  return [tabs, close];
}
