import { useEffect } from 'react';

/** Runs `changed` when another window of this browser wrote `key` in localStorage. */
export function useOtherWindows(key: string, changed: () => void) {
  useEffect(() => {
    const listen = (event: StorageEvent) => {
      if (event.key === key) changed();
    };
    globalThis.addEventListener?.('storage', listen);
    return () => globalThis.removeEventListener?.('storage', listen);
  }, [key]);
}
