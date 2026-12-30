import { useCallback, useEffect, useState } from 'react';
import { useOtherWindows } from '../useOtherWindows';

/** Remembers a yes/no preference in localStorage; works without storage. */
export function readFlag(key: string, fallback: boolean): boolean {
  try {
    const value = localStorage.getItem(key);
    return value === null ? fallback : value === '1';
  } catch {
    return fallback;
  }
}

export function writeFlag(key: string, value: boolean) {
  try {
    localStorage.setItem(key, value ? '1' : '0');
  } catch {
    // Private windows or blocked storage: the preference simply is not kept.
  }
}

export function useStoredFlag(
  key: string,
  fallback: boolean,
): [boolean, (value: boolean) => void] {
  const [value, setValue] = useState(() => readFlag(key, fallback));
  const update = useCallback(
    (next: boolean) => {
      setValue(next);
      writeFlag(key, next);
    },
    [key],
  );
  return [value, update];
}

export function readIds(key: string): ReadonlySet<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(key) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
}

/** A short list of ids kept in localStorage, such as what the owner put out of sight. */
export function useStoredIds(
  key: string,
): [ReadonlySet<string>, (id: string, on: boolean) => void] {
  const [ids, setIds] = useState(() => readIds(key));
  useOtherWindows(key, () => setIds(readIds(key)));
  const toggle = (id: string, on: boolean) => {
    const next = new Set(ids);
    if (on) next.add(id);
    else next.delete(id);
    setIds(next);
    try {
      localStorage.setItem(key, JSON.stringify([...next]));
    } catch {
      // Without storage the choice lasts until the page is closed.
    }
  };
  return [ids, toggle];
}

/** The height of the window, for a column that must not scroll. */
export function useWindowHeight(): number {
  const [height, setHeight] = useState(() =>
    typeof innerHeight === 'number' ? innerHeight : Infinity,
  );
  useEffect(() => {
    const update = () => setHeight(innerHeight);
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return height;
}

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(
    () => typeof matchMedia === 'function' && matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof matchMedia !== 'function') return;
    const list = matchMedia(query);
    const update = () => setMatches(list.matches);
    update();
    list.addEventListener('change', update);
    return () => list.removeEventListener('change', update);
  }, [query]);
  return matches;
}

/** Phone-sized screens use the drawer instead of the collapsible rail. */
export const MOBILE_QUERY = '(max-width: 700px)';
