import { describe, expect, it } from 'vitest';
import {
  nextUnread,
  threadGroups,
  waitingThreads,
} from '../src/client/threads/thread-model.js';
import { unreadChats, withMarks } from '../src/client/sidebar/useUnread.js';
import {
  nextUp,
  untilText,
  weekDays,
  weekEntries,
} from '../src/client/schedule/week-model.js';
import type {
  ConversationSummary,
  ListedTask,
  RunMark,
} from '../src/shared/types.js';

// Wednesday 2026-10-14, 15:30 local time.
const now = new Date(2026, 9, 14, 15, 30).getTime();
const HOUR = 3_600_000;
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

describe('threads', () => {
  const chats = [
    chat('read', now - HOUR),
    chat('news', now - 2 * HOUR),
    chat('works', now - 3 * HOUR, { running: true }),
    chat('asks', now - 200 * HOUR),
    chat('blank', now, { empty: true }),
    chat('mate', now, { handedBy: { threadId: 'read', dotId: 'dot' } }),
    chat('mate-asks', now, { handedBy: { threadId: 'read', dotId: 'dot' } }),
  ];
  const waiting = waitingThreads({
    approvals: [{ threadId: 'asks' }],
    handoffs: [{ threadId: 'mate-asks' }],
    questions: [{ threadId: 'read', answeredAt: 5 }],
    folders: [],
  } as never);

  it('lists what needs the owner first, then news, then work, then the rest by day', () => {
    const groups = threadGroups(
      chats,
      waiting,
      new Set(['news', 'works', 'asks']),
      now,
    );
    expect(groups.map(({ id, chats }) => [id, chats.map((c) => c.id)])).toEqual(
      [
        ['needs', ['mate-asks', 'asks']],
        ['new', ['news']],
        ['working', ['works']],
        ['today', ['read']],
      ],
    );
  });

  it('goes to the newest unread chat that is not open', () => {
    const unread = new Set(['news', 'read']);
    expect(nextUnread(chats, unread)?.id).toBe('read');
    expect(nextUnread(chats, unread, 'read')?.id).toBe('news');
    expect(nextUnread(chats, new Set(['read']), 'read')).toBeUndefined();
  });

  it('marks chats as read and as unread by hand', () => {
    const seen = { since: now, chats: {} };
    const again = withMarks(seen, chats, ['news'], false);
    expect([...unreadChats(chats, again)]).toEqual(['news']);
    expect(
      unreadChats(chats, withMarks(again, chats, ['news'], true)).size,
    ).toBe(0);
  });
});

describe('the week', () => {
  const task = (id: string, more: Partial<ListedTask>) =>
    ({
      id,
      prompt: id,
      status: 'completed',
      clock: null,
      intervalSeconds: null,
      nextRunAt: null,
      maxRuns: null,
      runCount: 0,
      ...more,
    }) as ListedTask;
  const days = weekDays(0, now);
  const shape = (tasks: ListedTask[], runs: RunMark[] = [], at = days) =>
    weekEntries(tasks, runs, [], at).map((entries) =>
      entries.map(({ key, count, status }) => [key, count, status]),
    );

  it('starts on Monday, also seen from a Sunday', () => {
    expect(new Date(days[0]!).getDate()).toBe(12);
    expect(days).toHaveLength(8);
    expect(weekDays(0, new Date(2026, 9, 18, 9).getTime())[0]).toBe(days[0]);
    expect(new Date(weekDays(1, now)[0]!).getDate()).toBe(19);
  });

  it('shows what ran, and works out what will', () => {
    const daily = task('daily', {
      clock: {
        time: '09:00',
        days: [1, 2, 3, 4, 5],
        timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      },
      nextRunAt: new Date(2026, 9, 15, 9).getTime(),
    });
    const ran = (status: string, hour: number) =>
      ({
        id: `r${hour}`,
        taskId: 'daily',
        status,
        startedAt: new Date(2026, 9, 14, hour).getTime(),
      }) as RunMark;
    expect(shape([daily], [ran('completed', 9), ran('failed', 10)])).toEqual([
      [],
      [],
      [['daily:ran', 2, 'failed']],
      [['daily', 1, undefined]],
      [['daily', 1, undefined]],
      [],
      [],
    ]);
  });

  it('makes one line a day of a task that runs often, and stops at its limit', () => {
    const start = new Date(2026, 9, 14, 20).getTime();
    const hourly = { intervalSeconds: 3600, nextRunAt: start };
    expect(shape([task('h', hourly)])[2]).toEqual([['h', 4, undefined]]);
    expect(shape([task('h', hourly)])[3]).toEqual([['h', 24, undefined]]);
    const limited = task('h', { ...hourly, maxRuns: 8, runCount: 2 });
    expect(shape([limited]).map((day) => day[0]?.[1])).toEqual([
      undefined,
      undefined,
      4,
      2,
      undefined,
      undefined,
      undefined,
    ]);
    expect(shape([task('h', { ...hourly, status: 'paused' })]).flat()).toEqual(
      [],
    );
  });

  it('says what is next, the soonest first', () => {
    const reminder = { id: 'r', text: 'Call', at: now + 30 * 60_000 };
    const next = nextUp(
      [
        task('late', { nextRunAt: now + 50 * HOUR }),
        task('soon', { nextRunAt: now + HOUR }),
        task('off', { nextRunAt: now, status: 'paused' }),
      ],
      [reminder as never],
    );
    expect(next.map(({ key, at }) => [key, untilText(at, now)])).toEqual([
      ['r', 'in 30 minutes'],
      ['soon', 'in 1 hour'],
      ['late', 'in 2 days'],
    ]);
  });
});
