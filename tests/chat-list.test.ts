import { describe, expect, it } from 'vitest';
import { chatPreview } from '../src/server/chat-preview.js';
import { momentText, turnMoments } from '../src/client/chat-moments.js';
import { chatsOf, tabChats } from '../src/client/chat-tabs/ChatTabs.js';
import { openTab } from '../src/client/chat-tabs/useOpenTabs.js';
import { unreadChats } from '../src/client/sidebar/useUnread.js';
import type { ConversationSummary } from '../src/shared/types.js';

const chat = (id: string, at: number, more: object = {}) =>
  ({
    id,
    dotId: 'dot',
    title: id,
    createdAt: at,
    updatedAt: at,
    empty: false,
    ...more,
  }) as ConversationSummary;

describe('the last line of a chat', () => {
  it('is plain text, and says when the owner wrote it', () => {
    const preview = (role: string, content: string) =>
      chatPreview([{ id: '1', role, content } as never]);
    expect(
      preview('assistant', '## Plan\n\n- **Pick** a [date](https://x.y)'),
    ).toBe('Plan Pick a date');
    expect(preview('user', 'hello')).toBe('You: hello');
    expect(preview('tool', 'secret output')).toBe('');
    expect(preview('assistant', 'a'.repeat(500))).toHaveLength(140);
  });

  it('is not a prompt that FullDots wrote itself', () => {
    const after = (source: string) =>
      chatPreview([
        { id: '1', role: 'assistant', content: 'All quiet.' },
        {
          id: '2',
          role: 'user',
          content: 'Check the mailbox.',
          metadata: { source },
        },
      ] as never);
    // Scheduled work that failed leaves its prompt as the last message.
    expect(after('task')).toBe('All quiet.');
    expect(after('approval')).toBe('All quiet.');
    expect(after('channel')).toBe('You: Check the mailbox.');
    expect(after('chat')).toBe('You: Check the mailbox.');
  });
});

describe('unread chats', () => {
  it('are the ones with activity since they were last open', () => {
    const chats = [
      chat('old', 5),
      chat('new', 20),
      chat('read', 20),
      chat('again', 30),
      chat('blank', 30, { empty: true }),
      chat('teammate', 30, { handedBy: { threadId: 'new' } }),
    ];
    const seen = { since: 10, chats: { read: 20, again: 25 } };
    expect([...unreadChats(chats, seen)]).toEqual(['new', 'again']);
    // Nothing is unread the first time.
    expect(unreadChats(chats, undefined).size).toBe(0);
  });
});

describe('chat tabs', () => {
  it('are only the chats the owner opened, in that order', () => {
    const chats = [1, 2, 3, 4].map((at) => chat(`c${at}`, at));
    chats.push(chat('other', 9, { dotId: 'x' }));
    const ids = (open: string[], selected?: string) =>
      tabChats(chats, 'dot', open, selected).map(({ id }) => id);
    expect(ids([])).toEqual([]);
    expect(ids(['c3', 'other', 'deleted', 'c1'])).toEqual(['c3', 'c1']);
    expect(ids(['c3'], 'c2')).toEqual(['c3', 'c2']);
  });
  it('open once, and the oldest closes when there are too many', () => {
    expect(openTab(['a', 'b'], 'a')).toEqual(['a', 'b']);
    expect(openTab(['a', 'b'], 'c', 2)).toEqual(['b', 'c']);
  });
  it('list no chats of other Dots or teammates in the menu', () => {
    const mixed = [
      chat('mine', 1),
      chat('other', 2, { dotId: 'x' }),
      chat('handed', 3, { handedBy: { threadId: 'z' } }),
    ];
    expect(chatsOf(mixed, 'dot').map(({ id }) => id)).toEqual(['mine']);
    expect(chatsOf(mixed, 'dot', 'handed')).toHaveLength(2);
  });
});

describe('dates between messages', () => {
  it('show first, after a quiet hour and on a new day', () => {
    const at = (day: number, hour: number, minute = 0) =>
      new Date(2026, 11, day, hour, minute).getTime();
    const times = [
      at(24, 9),
      at(24, 9, 30),
      undefined,
      at(24, 11),
      at(24, 23, 50),
      at(25, 0, 10),
    ];
    expect(turnMoments(times)).toEqual([
      times[0],
      undefined,
      undefined,
      times[3],
      times[4],
      times[5],
    ]);
    expect(momentText(at(25, 9), at(25, 10))).toMatch(/^Today /);
    expect(momentText(at(24, 9), at(25, 10))).toMatch(/^Yesterday /);
  });
});
