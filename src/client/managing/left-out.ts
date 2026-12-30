// The pieces that the owner unticked on a card and did not answer yet. The card in the chat and the one in the
// Inbox share them, and they are still there after a reload, as phones do it when another app was open.
import { useMemo, useSyncExternalStore } from 'react';

const keyOf = (approvalId: string) => `fulldots.left-out.${approvalId}`;
/** What is stored, as text. It works for this page also where the browser stores nothing. */
const known = new Map<string, string>();
const listeners = new Set<() => void>();

function stored(approvalId: string): string {
  let text = known.get(approvalId);
  if (text === undefined) {
    try {
      text = sessionStorage.getItem(keyOf(approvalId)) ?? '';
    } catch {
      text = '';
    }
    known.set(approvalId, text);
  }
  return text;
}

const idsIn = (text: string): string[] => {
  try {
    const ids: unknown = JSON.parse(text || '[]');
    return Array.isArray(ids)
      ? ids.filter((id): id is string => typeof id === 'string')
      : [];
  } catch {
    return [];
  }
};

/** Without ids nothing is left out, and nothing is kept. */
export function setLeftOut(approvalId: string, ids: readonly string[]) {
  const text = ids.length ? JSON.stringify(ids) : '';
  if (text === stored(approvalId)) return;
  known.set(approvalId, text);
  try {
    if (text) sessionStorage.setItem(keyOf(approvalId), text);
    else sessionStorage.removeItem(keyOf(approvalId));
  } catch {
    // Then it lasts until the page is loaded again.
  }
  for (const listener of listeners) listener();
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export function useLeftOut(approvalId: string): string[] {
  const read = () => stored(approvalId);
  const text = useSyncExternalStore(subscribe, read, read);
  return useMemo(() => idsIn(text), [text]);
}
