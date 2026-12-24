// Reminders: a Dot or the owner sets one, and FullDots says it when the time comes, without a model.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  needsYouEvents,
  notificationFor,
} from '../src/client/inbox/notifications';
import { ComingReminders } from '../src/client/reminders/ComingReminders';
import { ReminderCard } from '../src/client/reminders/ReminderCard';
import { useTimeZone } from '../src/client/time-zone';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { ReminderService } from '../src/server/reminders/service.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { InboxResponse } from '../src/shared/inbox.js';
import {
  REMINDERS_MAX,
  tomorrowMorning,
  type Reminder,
} from '../src/shared/reminders.js';
import type { Settings } from '../src/shared/types.js';
import { channelTurn, fakeChannels } from './fixtures/fake-channel.js';
import { completion } from './fixtures/model-stream.js';

const MINUTE = 60_000;
/** A Thursday, 09:00 in Berlin. */
const NOW = Date.parse('2026-12-24T08:00:00Z');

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

describe('saying a reminder', () => {
  function rig() {
    const workspace = new WorkspaceStore(':memory:', 'owner');
    cleanups.push(() => workspace.close());
    const clock = { now: NOW };
    const notify = vi.fn(async () => {});
    const tellChannel = vi.fn();
    const log = vi.fn();
    const service = new ReminderService({
      reminders: workspace.reminders,
      timeZone: () => 'Europe/Berlin',
      notify,
      tellChannel,
      now: () => clock.now,
      log,
    });
    return { workspace, clock, notify, tellChannel, log, service };
  }

  it('says it once, when its time has come', () => {
    const r = rig();
    const { id } = r.service.set({
      text: 'Send the quote',
      at: NOW + 10 * MINUTE,
      threadId: 'chat',
    });
    r.service.tick();
    expect(r.notify).not.toHaveBeenCalled();
    expect(r.service.list()).toMatchObject({ due: [], coming: [{ id }] });

    r.clock.now += 10 * MINUTE;
    r.service.tick();
    r.service.tick();
    expect(r.notify).toHaveBeenCalledTimes(1);
    expect(r.notify).toHaveBeenCalledWith({
      title: 'Reminder',
      text: 'Send the quote',
      url: '/#/inbox',
    });
    expect(r.tellChannel).toHaveBeenCalledTimes(1);
    expect(r.service.list()).toMatchObject({ due: [{ id }], coming: [] });
  });

  it('says one that was missed, and which time it was for', () => {
    const r = rig();
    r.service.set({ text: 'Call Mia', at: NOW + MINUTE });
    r.clock.now += 26 * 60 * MINUTE;
    r.service.tick();
    expect(r.notify).toHaveBeenCalledWith(
      expect.objectContaining({
        text: 'Call Mia (for Thursday 24 December at 09:01 (Europe/Berlin))',
      }),
    );
  });

  it('says it again after it was moved', () => {
    const r = rig();
    const { id } = r.service.set({
      text: 'Water the plants',
      at: NOW + MINUTE,
      threadId: 'chat',
    });
    r.clock.now += MINUTE;
    r.service.tick();
    r.service.change(id, { at: r.clock.now + 60 * MINUTE });
    expect(r.service.list().due).toEqual([]);
    r.clock.now += 60 * MINUTE;
    r.service.tick();
    expect(r.notify).toHaveBeenCalledTimes(2);
    // Two ids, or the outbox of the chat would drop the second one.
    const ids = r.tellChannel.mock.calls.map(([, , sent]) => String(sent));
    expect(new Set(ids).size).toBe(2);
  });

  it('keeps going when sending one fails', async () => {
    const r = rig();
    r.tellChannel.mockImplementationOnce(() => {
      throw new Error('no chat');
    });
    r.notify.mockRejectedValueOnce(new Error('no hook'));
    for (const text of ['One', 'Two'])
      r.service.set({ text, at: NOW + MINUTE, threadId: 'chat' });
    r.clock.now += MINUTE;
    r.service.tick();
    await vi.waitFor(() => expect(r.log).toHaveBeenCalledTimes(2));
    expect(r.notify).toHaveBeenCalledTimes(2);
    expect(r.tellChannel).toHaveBeenCalledTimes(2);
    expect(r.service.list().due).toHaveLength(2);
  });

  it('refuses a time that has passed, one that is too far away, and too many', () => {
    const r = rig();
    const set = (at: number) => r.service.set({ text: 'Too late', at });
    expect(() => set(NOW)).toThrow(
      'That time has passed. It is Thursday 24 December at 09:00 (Europe/Berlin) now.',
    );
    expect(() => set(NOW * 1000)).toThrow('more than ten years');
    for (let n = 0; n < REMINDERS_MAX; n++) set(NOW + MINUTE);
    expect(() => set(NOW + MINUTE)).toThrow('already 200 reminders');
  });

  it('does not store a password somebody wrote into it', () => {
    const r = rig();
    const { text } = r.service.set({
      text: 'Log in with sk-proj-abcdefghijklmnopqrstuvwxyz0123456789',
      at: NOW + MINUTE,
    });
    expect(text).toBe('Log in with [redacted]');
  });

  it('stays when its conversation is deleted', () => {
    const r = rig();
    r.workspace.bindThread('chat', r.workspace.dots()[0]!.id, 'Plans');
    r.service.set({ text: 'Pay', at: NOW + MINUTE, threadId: 'chat' });
    r.workspace.deleteThread('chat');
    expect(r.service.list().coming).toMatchObject([
      { text: 'Pay', threadId: null },
    ]);
  });
});

it('means nine on the next morning by "tomorrow"', () => {
  const at = (now: string, zone: string) =>
    new Date(tomorrowMorning(Date.parse(now), zone)).toISOString();
  expect(at('2026-12-24T08:00:00Z', 'Europe/Berlin')).toBe(
    '2026-12-25T08:00:00.000Z',
  );
  // Already Friday in Tokyo, and still Thursday in New York.
  expect(at('2026-12-24T16:00:00Z', 'Asia/Tokyo')).toBe(
    '2026-12-26T00:00:00.000Z',
  );
  expect(at('2026-12-25T04:00:00Z', 'America/New_York')).toBe(
    '2026-12-25T14:00:00.000Z',
  );
});

type Call = [tool: string, args: Record<string, unknown>];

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
  const requests: { messages: { role: string; content: string }[] }[] = [];
  const script: Call[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)));
    const call = script.shift();
    if (!call) return completion({ role: 'assistant', content: 'Done.' });
    const [name, args] = call;
    return completion(
      {
        role: 'assistant',
        tool_calls: [
          {
            index: 0,
            id: `call-${requests.length}`,
            type: 'function',
            function: { name, arguments: JSON.stringify(args) },
          },
        ],
      },
      'tool_calls',
    );
  });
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
  workspace.bindThread('chat', dot.id, 'Plans');
  /** One turn in which the Dot calls a tool; what the tool answered. */
  const use = async (...call: Call) => {
    script.push(call);
    await platform.turn('chat', 'Please do.', new AbortController().signal);
    return JSON.parse(requests.at(-1)!.messages.at(-1)!.content) as Record<
      string,
      unknown
    >;
  };
  return { store, workspace, platform, request, inbox, dot, use, requests };
}

describe('a Dot', () => {
  it('sets, lists, changes and cancels one on the clock of the owner', async () => {
    const t = install();
    const zone = { timeZone: 'America/New_York' };
    expect((await t.request('PATCH', '/settings', zone)).status).toBe(200);

    const set = await t.use('set_reminder', {
      text: 'Send the quote to Daniel',
      at: '2027-01-08T09:00',
    });
    expect(set).toMatchObject({
      status: 'set',
      when: 'Friday 8 January at 09:00 (America/New_York)',
    });
    expect(JSON.stringify(t.requests[0]!.messages.at(-1))).toContain(
      'Thursday 2026-12-24 03:00 (America/New_York)',
    );
    // The day and time are in the receipt as well, whatever the Dot says about them.
    expect(JSON.stringify(t.workspace.receipts.list('chat'))).toContain(
      'Send the quote to Daniel” for Friday 8 January at 09:00',
    );
    const [reminder] = (await t.inbox()).reminders.coming;
    expect(reminder).toMatchObject({
      at: Date.parse('2027-01-08T14:00:00Z'),
      dotId: t.dot.id,
      threadId: 'chat',
    });

    await t.use('set_reminder', {
      id: reminder!.id,
      text: 'Send the quote',
      inMinutes: 20,
    });
    expect((await t.inbox()).reminders.coming).toMatchObject([
      { id: reminder!.id, text: 'Send the quote', at: NOW + 20 * MINUTE },
    ]);

    // One of the owner's own: the Dot learns that it exists, not what it says.
    t.platform.reminders.set({ text: 'Surprise party', at: NOW + MINUTE });
    const listed = await t.use('list_reminders', {});
    expect(listed).toMatchObject({
      coming: [{ text: 'Send the quote' }],
      waiting: [],
    });
    expect(listed.note).toContain('1 more');
    expect(JSON.stringify(listed)).not.toContain('Surprise');

    await t.use('cancel_reminder', { id: reminder!.id });
    expect((await t.inbox()).reminders.coming).toMatchObject([
      { text: 'Surprise party' },
    ]);
  });

  it('is told what is wrong with a time, and cannot touch what is not its own', async () => {
    const t = install();
    const text = 'Call';
    const wrong = async (args: Record<string, unknown>) =>
      (await t.use('set_reminder', { text, ...args })).error;
    expect(await wrong({ at: '2026-12-24T07:00' })).toContain('has passed');
    expect(await wrong({ at: '2027-01-08T09:00Z' })).toContain(
      'YYYY-MM-DDTHH:MM',
    );
    expect(await wrong({})).toContain('either');
    expect(await wrong({ at: '2027-01-08T09:00', inMinutes: 5 })).toContain(
      'either',
    );
    const { id } = t.platform.reminders.set({
      text: 'Mine',
      at: NOW + MINUTE,
    });
    expect(await wrong({ id, inMinutes: 5 })).toContain('no reminder');
    expect((await t.use('cancel_reminder', { id })).error).toContain(
      'no reminder',
    );
    expect(t.platform.reminders.list().coming).toMatchObject([
      { id, text: 'Mine' },
    ]);
  });
});

describe('the owner', () => {
  it('writes, moves and finishes one', async () => {
    const t = install();
    const made = await t.request('POST', '/reminders', {
      text: ' Pay the rent ',
      at: NOW + MINUTE,
    });
    expect(made).toMatchObject({
      status: 200,
      body: { text: 'Pay the rent', dotId: null },
    });
    const { id } = made.body as Reminder;
    vi.setSystemTime(NOW + MINUTE);
    t.platform.reminders.tick();
    const due = await t.inbox();
    expect(due.counts).toMatchObject({ reminders: 1, needsYou: 1 });
    expect(due.reminders.due).toMatchObject([{ id }]);

    const path = `/reminders/${id}`;
    await t.request('PATCH', path, { at: NOW + 60 * MINUTE });
    expect((await t.inbox()).counts.needsYou).toBe(0);
    expect((await t.request('DELETE', path)).status).toBe(200);
    expect((await t.inbox()).reminders).toEqual({ due: [], coming: [] });
    expect((await t.request('DELETE', path)).status).toBe(404);
  });

  it('gets a reason when it cannot be saved', async () => {
    const t = install();
    const post = async (body: unknown) =>
      (await t.request('POST', '/reminders', body)) as {
        status: number;
        body: { error: string };
      };
    const late = await post({ text: 'Late', at: NOW - 1 });
    expect(late.status).toBe(400);
    expect(late.body.error).toContain('has passed');
    expect((await post({ text: ' ', at: NOW + MINUTE })).status).toBe(400);
    expect((await post({ text: 'When?' })).status).toBe(400);
    expect(
      (await t.request('PATCH', '/settings', { timeZone: 'Mars/Olympus' }))
        .status,
    ).toBe(400);
  });

  it('hears it in the Telegram chat it was set in', async () => {
    const t = install();
    const transport = fakeChannels();
    t.platform.channels.setTransportFactory(transport.factory);
    await t.platform.channels.configure('telegram', {
      enabled: true,
      dotId: t.dot.id,
      workspaceId: '',
      ownerUserIds: ['111'],
      chatId: '',
      botToken: 'bot-token-of-the-fixture',
    });
    await t.platform.channels.start();
    await vi.waitFor(() => expect(transport.sinks.size).toBe(1));
    const turn = channelTurn('telegram');
    await transport.sinks.get('telegram')!.onTurn(turn);
    const thread = t.platform.channels.store.thread(
      'telegram',
      1,
      turn.conversationKey,
    )!;
    for (const threadId of [thread.id, 'chat'])
      t.platform.reminders.set({
        text: `Said in ${threadId}`,
        at: NOW + MINUTE,
        threadId,
      });
    vi.setSystemTime(NOW + MINUTE);
    t.platform.reminders.tick();
    await vi.waitFor(() =>
      expect(JSON.stringify(transport.posts)).toContain(
        `Reminder: Said in ${thread.id}`,
      ),
    );
    expect(JSON.stringify(transport.posts)).not.toContain('Said in chat');
  });
});

describe('in the browser', () => {
  const reminder: Reminder = {
    id: 'r1',
    text: 'Send the quote',
    at: NOW,
    dotId: 'd1',
    threadId: 'chat',
    createdAt: NOW - MINUTE,
    toldAt: NOW,
  };
  const actions = () => ({
    add: vi.fn(async () => {}),
    change: vi.fn(async () => {}),
    remove: vi.fn(async () => {}),
  });
  function draw(element: React.ReactElement) {
    let view: ReactTestRenderer;
    act(() => {
      view = create(element);
    });
    cleanups.push(() => {
      act(() => view.unmount());
    });
    const button = (label: string) =>
      view.root.find(
        (node) =>
          node.type === 'button' &&
          (node.props['aria-label'] === label ||
            node.children.includes(label) ||
            node.findAll((child) => child.children.includes(label)).length > 0),
      );
    return {
      press: (label: string) =>
        act(async () => {
          await button(label).props.onClick();
        }),
      fill: (type: string, value: string) =>
        act(() =>
          view.root
            .find((node) => node.type === 'input' && node.props.type === type)
            .props.onChange({ target: { value } }),
        ),
      submit: () =>
        act(async () => {
          await view.root
            .findByType('form')
            .props.onSubmit({ preventDefault() {} });
        }),
      text: () => JSON.stringify(view.toJSON()),
    };
  }

  it('is done, or comes later', async () => {
    const does = actions();
    const view = draw(
      <ReminderCard
        reminder={reminder}
        dotName="Scout"
        actions={does}
        onOpenThread={() => {}}
      />,
    );
    expect(view.text()).toContain('set by Scout');
    await view.press('In an hour');
    expect(does.change).toHaveBeenLastCalledWith('r1', {
      at: NOW + 60 * MINUTE,
    });
    does.remove.mockRejectedValueOnce(new Error('Not saved.'));
    await view.press('Done');
    expect(does.remove).toHaveBeenCalledWith('r1');
    expect(view.text()).toContain('Not saved.');
    await view.press('Another time…');
    view.fill('datetime-local', '2027-01-08T10:30');
    await view.submit();
    expect(does.change).toHaveBeenLastCalledWith('r1', {
      text: 'Send the quote',
      at: new Date('2027-01-08T10:30').getTime(),
    });
  });

  it('can be written, changed and deleted before its time', async () => {
    const does = actions();
    const coming = { ...reminder, at: NOW + 60 * MINUTE, toldAt: null };
    const view = draw(<ComingReminders reminders={[coming]} actions={does} />);
    expect(view.text()).toContain('1 reminder coming');
    await view.press('New reminder');
    await view.submit();
    expect(does.add).not.toHaveBeenCalled();
    expect(view.text()).toContain('Write what to remind you of');
    view.fill('text', ' Call Mia ');
    await view.submit();
    expect(does.add).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Call Mia' }),
    );
    expect(view.text()).not.toContain('Day and time');
    await view.press('Change: Send the quote');
    expect(view.text()).toContain('Day and time');
    await view.press('Cancel');
    await view.press('Delete: Send the quote');
    expect(does.remove).toHaveBeenCalledWith('r1');
  });

  it('is announced without saying what it is', () => {
    const inbox = {
      reminders: { due: [reminder], coming: [] },
      approvals: [],
      folders: [],
      handoffs: [],
      questions: [],
      results: [],
      brief: { clock: null, latest: null },
    } as unknown as InboxResponse;
    const [event] = needsYouEvents(inbox);
    const shown = notificationFor(event!, {
      permission: 'granted',
      focused: true,
      dotName: () => 'Scout',
    });
    expect(shown).toMatchObject({
      title: 'You have a reminder',
      hash: '#/inbox',
    });
  });

  it('tells the server the time zone once, and only a new one', () => {
    const sent: string[] = [];
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      sent.push(String(init.body));
      return Response.json({});
    });
    const here = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const Page = ({ timeZone }: { timeZone?: string }) => {
      useTimeZone({ timeZone } as Settings);
      return null;
    };
    const visit = (timeZone?: string) => {
      let view: ReactTestRenderer;
      act(() => {
        view = create(<Page timeZone={timeZone} />);
      });
      act(() => view.update(<Page timeZone="Asia/Tokyo" />));
      act(() => view.unmount());
    };
    visit(here);
    expect(sent).toEqual([]);
    visit();
    expect(sent).toEqual([JSON.stringify({ timeZone: here })]);
  });
});
