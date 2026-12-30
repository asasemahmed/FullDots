// Every chat of every Dot in one list: first what waits for the owner, then what is new, then what a
// Dot is working on, then the rest by day.
import type { InboxResponse } from '../../shared/inbox';
import type { ConversationSummary } from '../../shared/types';
import {
  chatGroupFor,
  chatRecency,
  newestFirst,
  type ChatGroupId,
} from '../sidebar/chat-groups';

export type ThreadState = 'needs' | 'new' | 'working' | 'read';
type GroupId = Exclude<ThreadState, 'read'> | ChatGroupId;

const LABELS: Record<GroupId, string> = {
  needs: 'Needs you',
  new: 'New replies',
  working: 'Working now',
  today: 'Today',
  yesterday: 'Yesterday',
  week: 'Last 7 days',
  month: 'Last 30 days',
  older: 'Older',
};

export interface ThreadGroup {
  id: GroupId;
  label: string;
  chats: ConversationSummary[];
}

/** The chats an approval, a computer step, an action to sign or a question waits in. */
export const waitingThreads = (
  inbox:
    | Pick<InboxResponse, 'approvals' | 'handoffs' | 'questions' | 'folders'>
    | undefined,
): ReadonlySet<string> =>
  new Set(
    inbox
      ? [
          ...inbox.approvals,
          ...inbox.handoffs,
          ...inbox.questions.filter((item) => !item.answeredAt),
          ...inbox.folders,
        ].flatMap(({ threadId }) => threadId ?? [])
      : [],
  );

export function threadState(
  chat: ConversationSummary,
  waiting: ReadonlySet<string>,
  unread: ReadonlySet<string>,
): ThreadState {
  if (waiting.has(chat.id)) return 'needs';
  // Its new reply is not complete yet.
  if (chat.running) return 'working';
  return unread.has(chat.id) ? 'new' : 'read';
}

/** A teammate's chat reports to the one that asked, so it is listed only when it needs the owner. */
export function threadGroups(
  chats: readonly ConversationSummary[],
  waiting: ReadonlySet<string>,
  unread: ReadonlySet<string>,
  now = Date.now(),
): ThreadGroup[] {
  const groups = new Map<GroupId, ConversationSummary[]>();
  for (const chat of newestFirst(chats)) {
    const state = threadState(chat, waiting, unread);
    if (state !== 'needs' && (chat.empty || chat.handedBy)) continue;
    const id = state === 'read' ? chatGroupFor(chatRecency(chat), now) : state;
    groups.set(id, [...(groups.get(id) ?? []), chat]);
  }
  return (Object.keys(LABELS) as GroupId[]).flatMap((id) => {
    const found = groups.get(id);
    return found ? [{ id, label: LABELS[id], chats: found }] : [];
  });
}

/** The unread chat to read next: the newest one that is not open. */
export const nextUnread = (
  chats: readonly ConversationSummary[],
  unread: ReadonlySet<string>,
  openId?: string,
): ConversationSummary | undefined =>
  newestFirst(chats).find((chat) => unread.has(chat.id) && chat.id !== openId);
