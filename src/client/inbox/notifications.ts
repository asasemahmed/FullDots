// Desktop notifications for what needs the owner: a new approval, a handoff, a question or a reminder. Also
// for what the owner asked to hear: the news of a check, and the morning brief.
// Off until the owner clicks "Enable desktop notifications". A notification carries a title made of the
// Dot's name and the kind of request only: never the prompt, the action's arguments, the question, a
// result or what a reminder says. Nothing is shown while the owner is looking at that very chat.
import { useEffect, useRef } from 'react';
import type { InboxResponse } from '../../shared/inbox';
import { readIds } from '../sidebar/hooks';

export type NeedsYouKind =
  | 'reminder'
  | 'approval'
  | 'signing'
  | 'handoff'
  | 'question'
  | 'news'
  | 'brief';

/** A new thing that needs the owner, reduced to ids: the text never reaches this module. */
export interface NeedsYouEvent {
  kind: NeedsYouKind;
  id: string;
  /** Not on a reminder: the owner may have set it, and no chat waits for it. */
  dotId?: string;
  threadId?: string;
}

/** The kinds the owner turned off in Settings → Notifications, saved per browser. */
export const MUTED_KEY = 'fulldots.notify.muted';

export type NotifyPermission = NotificationPermission | 'unsupported';

export interface NotificationState {
  permission: NotifyPermission;
  /** The tab is visible and has focus. */
  focused: boolean;
  /** The chat on screen, when the chat view is open. */
  openThreadId?: string;
  /** The Inbox is on screen. */
  inboxOpen?: boolean;
  dotName: (dotId: string) => string | undefined;
  muted?: ReadonlySet<string>;
}

export interface DesktopNotification {
  title: string;
  /** Replaces an older notification of the same item instead of stacking. */
  tag: string;
  /** Where a click goes. */
  hash: string;
}

/** The needs-you items of an inbox snapshot, ids only. */
export function needsYouEvents(inbox: InboxResponse): NeedsYouEvent[] {
  return [
    ...inbox.reminders.due.map(({ id }) => ({ kind: 'reminder' as const, id })),
    ...inbox.approvals.map(({ id, dotId, threadId }) => ({
      kind: 'approval' as const,
      id,
      dotId,
      threadId,
    })),
    ...inbox.folders.map(({ runId, dotId, threadId }) => ({
      kind: 'signing' as const,
      id: runId,
      dotId,
      threadId,
    })),
    ...inbox.handoffs.map(({ id, dotId, threadId }) => ({
      kind: 'handoff' as const,
      id,
      dotId,
      threadId,
    })),
    ...inbox.questions.map(({ id, dotId, threadId }) => ({
      kind: 'question' as const,
      id,
      dotId,
      threadId,
    })),
    ...inbox.results
      .filter(({ news, readAt }) => news && readAt === null)
      .map(({ id, dotId, threadId }) => ({
        kind: 'news' as const,
        id,
        dotId,
        threadId,
      })),
    ...(inbox.brief.latest
      ? [{ kind: 'brief' as const, id: String(inbox.brief.latest.at) }]
      : []),
  ];
}

const keyOf = (event: NeedsYouEvent) => `${event.kind}:${event.id}`;

/** The notification for one new needs-you item, or null when none should be shown. */
export function notificationFor(
  event: NeedsYouEvent,
  state: NotificationState,
): DesktopNotification | null {
  if (state.permission !== 'granted' || state.muted?.has(event.kind))
    return null;
  if (event.threadId && state.focused && state.openThreadId === event.threadId)
    return null;
  // It is at the top of the Inbox, and it comes at once when it is switched on there.
  if (event.kind === 'brief' && state.focused && state.inboxOpen) return null;
  const name = (event.dotId && state.dotName(event.dotId)?.trim()) || 'A Dot';
  const titles: Record<NeedsYouKind, string> = {
    reminder: 'You have a reminder',
    approval: `${name} needs your approval`,
    signing: `${name} has something for you to sign`,
    handoff: `Your turn on the computer: ${name}`,
    question: `${name} has a question`,
    news: `${name} has something to tell you`,
    brief: 'Your morning brief is here',
  };
  return {
    title: titles[event.kind],
    tag: `fulldots-${keyOf(event)}`,
    hash: event.kind === 'approval' ? '#/approvals' : '#/inbox',
  };
}

/** The items of `next` that were not in `seen`. Without `seen` (the first load) nothing is new. */
export function newSince(
  seen: ReadonlySet<string> | undefined,
  next: NeedsYouEvent[],
): NeedsYouEvent[] {
  return seen ? next.filter((event) => !seen.has(keyOf(event))) : [];
}

export function notificationPermission(): NotifyPermission {
  return typeof Notification === 'undefined'
    ? 'unsupported'
    : Notification.permission;
}

function show(notification: DesktopNotification) {
  try {
    const shown = new Notification(notification.title, {
      tag: notification.tag,
    });
    shown.onclick = () => {
      window.focus();
      location.hash = notification.hash;
      shown.close();
    };
  } catch {
    // Some browsers only allow notifications from a service worker; the badge still counts.
  }
}

/**
 * Shows a desktop notification for each needs-you item that appears after the first load, when the
 * owner allowed them. Items already waiting when the page opened are not announced.
 */
export function useDesktopNotifications(
  inbox: InboxResponse | undefined,
  context: Pick<NotificationState, 'openThreadId' | 'inboxOpen' | 'dotName'>,
) {
  const seen = useRef<Set<string> | undefined>(undefined);
  const latest = useRef(context);
  useEffect(() => {
    latest.current = context;
  });
  useEffect(() => {
    if (!inbox) return;
    const events = needsYouEvents(inbox);
    const state: NotificationState = {
      permission: notificationPermission(),
      focused:
        document.visibilityState === 'visible' &&
        (typeof document.hasFocus !== 'function' || document.hasFocus()),
      muted: readIds(MUTED_KEY),
      ...latest.current,
    };
    for (const event of newSince(seen.current, events)) {
      const notification = notificationFor(event, state);
      if (notification) show(notification);
    }
    seen.current = new Set(events.map(keyOf));
  }, [inbox]);
}
