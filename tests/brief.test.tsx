// The morning brief: one card with what finished, what needs the owner and what is planned, without a model.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BriefCard } from '../src/client/brief/BriefCard';
import { BriefForm } from '../src/client/brief/BriefSchedule';
import {
  needsYouEvents,
  notificationFor,
} from '../src/client/inbox/notifications';
import { createApp } from '../src/server/app.js';
import { BriefService } from '../src/server/brief/service.js';
import type { BriefRecords } from '../src/server/brief/write.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { Brief, MorningBrief } from '../src/shared/brief.js';
import type { ClockSchedule } from '../src/shared/clock-schedule.js';
import type { InboxItem, InboxResponse } from '../src/shared/inbox.js';
import type { Reminder } from '../src/shared/reminders.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
/** A Thursday, 07:00 in Berlin. */
const NOW = Date.parse('2026-12-24T06:00:00Z');
const EIGHT: ClockSchedule = {
  time: '08:00',
  days: [1, 2, 3, 4, 5, 6, 7],
  timeZone: 'Europe/Berlin',
};

const cleanups: (() => void | Promise<void>)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: NOW });
});
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const result = (createdAt: number, text: string): InboxItem => ({
  id: text,
  kind: 'result',
  dotId: 'scout',
  threadId: 'news',
  teamRunId: null,
  title: 'Scout finished a scheduled task',
  text,
  createdAt,
  readAt: null,
  archivedAt: null,
  answer: null,
  answeredAt: null,
});
const reminder = (at: number, text: string): Reminder => ({
  id: text,
  text,
  at,
  threadId: null,
  dotId: null,
  createdAt: NOW,
  toldAt: null,
});
const task = (
  nextRunAt: number | null,
  prompt: string,
  kind: BriefRecords['tasks'][number]['kind'] = 'repeat',
) => ({ kind, prompt, nextRunAt, threadId: 'news' });

describe('writing it', () => {
  function rig() {
    const workspace = new WorkspaceStore(':memory:', 'owner');
    cleanups.push(() => workspace.close());
    const clock = { now: NOW };
    const records = {
      unread: [] as InboxItem[],
      tasks: [] as BriefRecords['tasks'][number][],
      reminders: [] as Reminder[],
    };
    const needsYou = vi.fn(() => 0);
    const notify = vi.fn(async () => {});
    const changed = vi.fn();
    const log = vi.fn();
    const service = new BriefService({
      store: workspace.brief,
      records: () => records,
      needsYou,
      notify,
      changed,
      now: () => clock.now,
      log,
    });
    /** Goes to a time and lets the timer look. */
    const at = (now: number) => {
      clock.now = now;
      service.tick();
      return service.get().latest;
    };
    return { workspace, records, needsYou, notify, changed, log, service, at };
  }

  it('never comes while it is off', () => {
    const r = rig();
    r.records.unread.push(result(NOW, 'Two new grants.'));
    expect(r.at(NOW + 3 * DAY)).toBeNull();
    expect(r.service.get()).toEqual({ clock: null, latest: null });
    expect(r.notify).not.toHaveBeenCalled();
  });

  it('comes once at its time and is told in one message', () => {
    const r = rig();
    r.service.schedule(EIGHT);
    r.needsYou.mockReturnValue(2);
    r.records.unread.push(result(NOW + 10 * MINUTE, '\nTwo new grants.\nMore'));
    r.records.tasks.push(
      task(NOW + 4 * HOUR, 'Check the shop'),
      // On the next day in Berlin, though not yet in London.
      task(Date.parse('2026-12-24T23:30:00Z'), 'Tomorrow'),
      task(null, 'Stopped'),
      task(NOW + 5 * HOUR, 'Look at the price', 'check'),
    );
    r.records.reminders.push(
      reminder(NOW + 3 * HOUR, 'Call Mia'),
      reminder(NOW + 2 * DAY, 'Much later'),
    );
    expect(r.at(NOW + 59 * MINUTE)).toBeNull();
    const brief = r.at(NOW + HOUR);
    r.service.tick();
    expect(brief).toEqual({
      at: NOW + HOUR,
      // The look at what there is when it was switched on.
      since: NOW,
      finished: {
        count: 1,
        lines: [
          {
            at: NOW + 10 * MINUTE,
            title: 'Scout finished a scheduled task',
            text: 'Two new grants.',
            threadId: 'news',
          },
        ],
      },
      today: {
        count: 2,
        lines: [
          {
            at: NOW + 3 * HOUR,
            title: 'Reminder',
            text: 'Call Mia',
            threadId: null,
          },
          {
            at: NOW + 4 * HOUR,
            title: '',
            text: 'Check the shop',
            threadId: 'news',
          },
        ],
      },
    });
    expect(r.notify).toHaveBeenCalledTimes(1);
    expect(r.notify).toHaveBeenCalledWith({
      title: 'Your morning brief',
      text: '2 things need you. 1 finished task to read. Today: 10:00 Call Mia, 11:00 Check the shop.',
      url: '/#/inbox',
    });
  });

  it('comes at once as an example when it is switched on, without a message', () => {
    const r = rig();
    r.records.unread.push(
      result(NOW - HOUR, 'Fresh'),
      result(NOW - 2 * DAY, 'Old'),
    );
    const { latest } = r.service.schedule(EIGHT);
    expect(latest?.finished.lines.map(({ text }) => text)).toEqual(['Fresh']);
    expect(r.notify).not.toHaveBeenCalled();
    // A new time is no reason for another one.
    r.service.close();
    expect(r.service.schedule({ ...EIGHT, time: '09:00' }).latest).toBeNull();
  });

  it('stays away on a day with nothing to say', () => {
    const r = rig();
    r.service.schedule(EIGHT);
    expect(r.at(NOW + HOUR)).toBeNull();
    expect(r.notify).not.toHaveBeenCalled();
    r.needsYou.mockReturnValue(1);
    expect(r.at(NOW + HOUR + DAY)).not.toBeNull();
    expect(r.notify).toHaveBeenCalledWith(
      expect.objectContaining({ text: '1 thing needs you.' }),
    );
  });

  it('holds what an unread brief said, and starts anew after one that was read', () => {
    const r = rig();
    r.service.schedule(EIGHT);
    r.records.unread.push(result(NOW, 'Monday'));
    const texts = (brief: Brief | null) =>
      brief?.finished.lines.map(({ text }) => text);
    expect(texts(r.at(NOW + HOUR))).toEqual(['Monday']);
    r.records.unread.unshift(result(NOW + 2 * HOUR, 'Tuesday'));
    expect(texts(r.at(NOW + HOUR + DAY))).toEqual(['Tuesday', 'Monday']);
    r.service.close();
    expect(r.service.get().latest).toBeNull();
    r.records.unread.unshift(result(NOW + HOUR + 1.5 * DAY, 'Wednesday'));
    expect(texts(r.at(NOW + HOUR + 2 * DAY))).toEqual(['Wednesday']);
  });

  it('comes once after days in which the computer was off', () => {
    const r = rig();
    r.service.schedule(EIGHT);
    r.records.unread.push(
      result(NOW + 19 * DAY, 'Recent'),
      result(NOW, 'Weeks ago'),
    );
    const brief = r.at(NOW + 20 * DAY);
    expect(brief?.finished.count).toBe(1);
    r.service.tick();
    expect(r.notify).toHaveBeenCalledTimes(1);
  });

  it('names a few lines and counts the others', () => {
    const r = rig();
    r.service.schedule(EIGHT);
    for (let n = 1; n <= 9; n++)
      r.records.reminders.push(
        reminder(NOW + HOUR + n * MINUTE, `${n} ${'🙂'.repeat(200)}`),
      );
    const brief = r.at(NOW + HOUR)!;
    expect(brief.today).toMatchObject({ count: 9 });
    expect(brief.today.lines).toHaveLength(6);
    const { text } = brief.today.lines[0]!;
    expect(Array.from(text)).toHaveLength(140);
    expect(text.endsWith('🙂…')).toBe(true);
    expect(r.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        text: expect.stringMatching(/ and 6 more\.$/),
      }),
    );
  });

  it('keeps going when it cannot be written or sent', async () => {
    const r = rig();
    r.service.schedule(EIGHT);
    r.needsYou.mockImplementationOnce(() => {
      throw new Error('locked');
    });
    expect(r.at(NOW + HOUR)).toBeNull();
    r.service.tick();
    expect(r.log.mock.calls).toEqual([['The morning brief failed: locked']]);
    r.needsYou.mockReturnValue(1);
    r.notify.mockRejectedValueOnce(new Error('no hook'));
    expect(r.at(NOW + HOUR + DAY)).not.toBeNull();
    await vi.waitFor(() =>
      expect(r.log).toHaveBeenLastCalledWith(
        'The morning brief failed: no hook',
      ),
    );
  });

  it('loses the lines of a conversation that is deleted', () => {
    const r = rig();
    r.workspace.bindThread('news', r.workspace.dots()[0]!.id, 'News');
    r.records.unread.push(result(NOW, 'Secret plan'));
    r.records.reminders.push(reminder(NOW + 2 * HOUR, 'Call Mia'));
    r.service.schedule(EIGHT);
    r.workspace.deleteThread('news');
    const { latest } = r.service.get();
    expect(latest?.finished).toEqual({ lines: [], count: 0 });
    expect(latest?.today.count).toBe(1);
    expect(JSON.stringify(latest)).not.toContain('Secret plan');
  });
});

function install() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const platform = new Platform(store, workspace, {
    apiKey: 'fixture',
    model: 'custom-model',
    baseUrl: 'https://unused.invalid/v1',
    voiceName: 'marin',
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const model = vi.spyOn(globalThis, 'fetch');
  const config = { mode: 'live' as const, baseUrl: '' };
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
  });
  const request = async (method: string, path: string, body?: unknown) => {
    const response = await app.request(`/api${path}`, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  };
  const inbox = async () =>
    (await request('GET', '/inbox')).body as InboxResponse;
  const dot = workspace.dots()[0]!;
  workspace.bindThread('news', dot.id, 'Morning news');
  const schedule = (prompt: string) => {
    const { id } = store.createTask(prompt, { clock: EIGHT });
    workspace.bindTask(id, 'news');
    return id;
  };
  return { store, workspace, request, inbox, dot, schedule, model };
}

describe('in the app', () => {
  it('is set, shown with the Inbox, read and switched off, without a model', async () => {
    const t = install();
    t.schedule('Read the news');
    t.workspace.inbox.create({
      kind: 'result',
      dotId: t.dot.id,
      threadId: 'news',
      title: 'Scout finished a scheduled task',
      text: 'Two new grants.',
    });
    expect((await t.inbox()).brief).toEqual({ clock: null, latest: null });
    const on = await t.request('PUT', '/brief', { clock: EIGHT });
    expect(on.status).toBe(200);
    const { brief } = await t.inbox();
    expect(on.body).toEqual(brief);
    expect(brief).toMatchObject({
      clock: EIGHT,
      latest: {
        finished: { count: 1, lines: [{ text: 'Two new grants.' }] },
        today: {
          lines: [{ at: NOW + HOUR, text: 'Read the news', threadId: 'news' }],
        },
      },
    });
    const closed = (await t.request('POST', '/brief/close')).body;
    expect(closed).toEqual({ clock: EIGHT, latest: null });
    const off = (await t.request('PUT', '/brief', { clock: null })).body;
    expect(off).toEqual({ clock: null, latest: null });
    expect(t.model).not.toHaveBeenCalled();
  });

  it('leaves out what a paused Dot would do', async () => {
    const t = install();
    t.schedule('Read the news');
    t.workspace.setDotPaused(t.dot.id, true);
    const { latest } = (await t.request('PUT', '/brief', { clock: EIGHT }))
      .body as MorningBrief;
    expect(latest).toBeNull();
  });

  it.each([
    ['no time', { ...EIGHT, time: '8' }],
    ['no days', { ...EIGHT, days: [] }],
    ['an unknown zone', { ...EIGHT, timeZone: 'Mars/Base' }],
    ['nothing', undefined],
  ])('refuses %s', async (_name, clock) => {
    const t = install();
    const { status, body } = await t.request('PUT', '/brief', { clock });
    expect(status).toBe(400);
    expect(body).toEqual({
      error: 'Choose a time, at least one day and a time zone.',
    });
    expect((await t.inbox()).brief.clock).toBeNull();
  });
});

const brief: Brief = {
  at: NOW,
  since: NOW - DAY,
  finished: {
    count: 8,
    lines: [
      {
        at: NOW - HOUR,
        title: 'Scout finished a scheduled task',
        text: 'Two new grants.',
        threadId: 'news',
      },
    ],
  },
  today: {
    count: 1,
    lines: [
      { at: NOW + HOUR, title: 'Reminder', text: 'Call Mia', threadId: null },
    ],
  },
};

describe('on screen', () => {
  function draw(element: React.ReactElement) {
    let view!: ReactTestRenderer;
    act(() => {
      view = create(element);
    });
    cleanups.push(() => {
      act(() => view.unmount());
    });
    const text = () => {
      const read = (node: unknown): string =>
        typeof node === 'string'
          ? node
          : Array.isArray(node)
            ? node.map(read).join('')
            : read((node as { children?: unknown } | null)?.children ?? '');
      return read(view.toJSON());
    };
    const press = (label: string) =>
      act(async () => {
        const button = view.root.find(
          (node) =>
            node.type === 'button' &&
            node.findAll((child) =>
              child.children.some(
                (part) => typeof part === 'string' && part.includes(label),
              ),
            ).length > 0,
        );
        await button.props.onClick();
      });
    return { view, text, press };
  }
  function server(status = 200) {
    const sent: [string, string, unknown][] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      sent.push([init.method!, url, JSON.parse(String(init.body ?? 'null'))]);
      return Response.json(status === 200 ? {} : { error: 'Not saved.' }, {
        status,
      });
    });
    return sent;
  }

  it('shows the brief, opens a conversation and is put away', async () => {
    const sent = server();
    const onOpenThread = vi.fn();
    const onChanged = vi.fn();
    const { text, press } = draw(
      <BriefCard
        brief={brief}
        needsYou={2}
        onOpenThread={onOpenThread}
        onChanged={onChanged}
      />,
    );
    expect(text()).toContain('2 things need you');
    expect(text()).toContain('and 7 more under Finished work');
    expect(text()).toContain('Reminder: Call Mia');
    await press('Two new grants.');
    expect(onOpenThread).toHaveBeenCalledWith('news');
    await press('Got it');
    expect(sent.map(([method, url]) => [method, url])).toEqual([
      ['POST', '/api/brief/close'],
    ]);
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('is switched on for weekdays at eight in a few clicks', async () => {
    const sent = server();
    const onClose = vi.fn();
    const { text, press } = draw(
      <BriefForm clock={null} onChanged={() => {}} onClose={onClose} />,
    );
    expect(text()).toContain('without a model');
    expect(text()).not.toContain('Turn off');
    await press('Turn on');
    expect(sent).toEqual([
      [
        'PUT',
        '/api/brief',
        {
          clock: {
            time: '08:00',
            days: [1, 2, 3, 4, 5],
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          },
        },
      ],
    ]);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('is switched off, and says when that failed', async () => {
    const sent = server(500);
    const onClose = vi.fn();
    const { view, text, press } = draw(
      <BriefForm clock={EIGHT} onChanged={() => {}} onClose={onClose} />,
    );
    await press('Turn off');
    expect(sent.at(-1)).toEqual(['PUT', '/api/brief', { clock: null }]);
    expect(text()).toContain('Not saved.');
    expect(onClose).not.toHaveBeenCalled();
    act(() =>
      view.root
        .find((node) => node.type === 'input' && node.props.type === 'time')
        .props.onChange({ target: { value: '' } }),
    );
    expect(text()).toContain('Enter a time of day.');
  });

  it('is announced once, without its text, and not to somebody who sees it', () => {
    const inbox = {
      reminders: { due: [], coming: [] },
      approvals: [],
      folders: [],
      handoffs: [],
      questions: [],
      results: [
        { ...result(NOW, 'The price fell.'), news: true },
        result(NOW, 'An ordinary task.'),
        { ...result(NOW, 'Read before.'), news: true, readAt: NOW },
      ],
      brief: { clock: EIGHT, latest: brief },
    } as unknown as InboxResponse;
    const state = { permission: 'granted' as const, dotName: () => 'Scout' };
    const events = needsYouEvents(inbox);
    const shown = events.map((event) =>
      notificationFor(event, { ...state, focused: false }),
    );
    expect(shown.map((note) => note?.title)).toEqual([
      'Scout has something to tell you',
      'Your morning brief is here',
    ]);
    expect(
      notificationFor(events[1]!, { ...state, focused: true, inboxOpen: true }),
    ).toBeNull();
  });
});
