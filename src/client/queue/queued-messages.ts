// Messages the owner sent while the Dot was working, by conversation id. They wait here, also when
// another chat is opened, and are sent once the turn ends. A reload keeps them; closing the tab
// does not.
import { useSyncExternalStore } from 'react';

export interface QueuedMessage {
  id: string;
  text: string;
  /** Send now was pressed: it goes first, alone, as soon as the stopped turn has ended. */
  now?: boolean;
  /** It answers this reply by a click: it goes alone, to the Dot that wrote the reply. */
  reply?: AnsweredReply;
}
export interface AnsweredReply {
  id: string;
  /** Not the Dot whose chat it is, but another one in it. */
  dotId?: string;
}

export const QUEUE_MAX = 10;
const KEY = 'fulldots.queued-messages';
const none: readonly QueuedMessage[] = [];

const queues = new Map<string, readonly QueuedMessage[]>();
/** Chats whose queue waits for Send now: the owner pressed Stop, so nothing starts by itself. */
const held = new Set<string>();
const listeners = new Set<() => void>();

function put(threadId: string, items: readonly QueuedMessage[]) {
  if (items.length) queues.set(threadId, items);
  else {
    queues.delete(threadId);
    held.delete(threadId);
  }
  for (const listener of listeners) listener();
}

export const queued = (threadId: string) => queues.get(threadId) ?? none;
export const isHeld = (threadId: string) => held.has(threadId);

/** False when the queue is full; the text stays in the message box then. */
export function queueMessage(
  threadId: string,
  text: string,
  reply?: AnsweredReply,
): boolean {
  const items = queued(threadId);
  if (!text.trim() || items.length >= QUEUE_MAX) return false;
  put(threadId, [
    ...items,
    { id: crypto.randomUUID(), text, ...(reply ? { reply } : {}) },
  ]);
  return true;
}

export function sendNext(threadId: string, id: string) {
  const items = queued(threadId);
  const chosen = items.find((item) => item.id === id);
  if (!chosen) return;
  put(threadId, [
    ...items.filter((item) => item.now && item.id !== id),
    { ...chosen, now: true },
    ...items.filter((item) => !item.now && item.id !== id),
  ]);
}

/** Takes messages out, so nothing can send them twice. Returns the ones that were still there. */
export function takeQueued(
  threadId: string,
  ids: readonly string[],
): readonly QueuedMessage[] {
  const items = queued(threadId);
  const taken = items.filter((item) => ids.includes(item.id));
  if (taken.length)
    put(
      threadId,
      items.filter((item) => !ids.includes(item.id)),
    );
  return taken;
}

export function holdQueue(threadId: string, hold: boolean) {
  if (hold === held.has(threadId) || (hold && !queues.has(threadId))) return;
  if (hold) held.add(threadId);
  else held.delete(threadId);
  for (const listener of listeners) listener();
}

/**
 * What to send next: one chosen message alone, or else everything in one message, because one turn
 * that knows all of it is better than a turn for each. A message that mentions another Dot goes by
 * itself, or the others would go to that Dot too, and so does the answer to a question.
 */
export function nextQueued(
  items: readonly QueuedMessage[],
  waits: boolean,
  mentions: (text: string) => boolean,
): readonly QueuedMessage[] {
  const first = items[0];
  if (!first || (waits && !first.now)) return none;
  const alone = (item: QueuedMessage) => !!item.reply || mentions(item.text);
  if (first.now || alone(first)) return [first];
  const other = items.findIndex(alone);
  return other < 0 ? items : items.slice(0, other);
}

/** The store as React sees it. */
export function useQueued(threadId: string) {
  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  return {
    items: useSyncExternalStore(
      subscribe,
      () => queued(threadId),
      () => none,
    ),
    held: useSyncExternalStore(
      subscribe,
      () => isHeld(threadId),
      () => false,
    ),
  };
}

/**
 * Written when the page goes away and removed as soon as it is read, so a copied tab, which also
 * copies this storage, never sends the same messages again.
 */
export function saveQueues(storage: Pick<Storage, 'setItem'>) {
  if (queues.size)
    storage.setItem(
      KEY,
      JSON.stringify(
        [...queues].map(([id, items]) => [id, items, held.has(id)]),
      ),
    );
}
export function restoreQueues(
  storage: Pick<Storage, 'getItem' | 'removeItem'>,
) {
  const saved = storage.getItem(KEY);
  if (!saved) return;
  storage.removeItem(KEY);
  for (const [id, items, hold] of JSON.parse(saved) as [
    string,
    QueuedMessage[],
    boolean,
  ][]) {
    queues.set(id, [...items, ...queued(id)]);
    if (hold) held.add(id);
  }
  for (const listener of listeners) listener();
}
if (typeof window !== 'undefined' && window.addEventListener) {
  // Storage can be blocked; the queue then lives in this page only.
  const safely = (work: () => void) => () => {
    try {
      work();
    } catch {
      // Nothing to do: there is no other place to keep it.
    }
  };
  safely(() => restoreQueues(window.sessionStorage))();
  window.addEventListener(
    'pagehide',
    safely(() => saveQueues(window.sessionStorage)),
  );
  // The browser kept the whole page and shows it again: the queue is still here.
  window.addEventListener(
    'pageshow',
    safely(() => window.sessionStorage.removeItem(KEY)),
  );
}
