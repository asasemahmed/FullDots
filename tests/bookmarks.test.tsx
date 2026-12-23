// Park this: a chat keeps where the owner stopped until Continue or Done.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import {
  BookmarkService,
  chatText,
  readLines,
} from '../src/server/bookmark-service.js';
import { missionSnapshot } from '../src/server/mission.js';
import { Platform } from '../src/server/platform.js';
import type { WriteRequest } from '../src/server/practice-writer.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  continueMessage,
  type Bookmark,
  type BookmarkLines,
} from '../src/shared/bookmarks.js';
import type { MissionResponse } from '../src/shared/inbox.js';
import { BookmarkBar } from '../src/client/bookmark/BookmarkBar';
import { MissionView } from '../src/client/mission/MissionView';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const lines: BookmarkLines = {
  stopped: 'You stopped at the price section.',
  next: 'Choose between the two packages.',
  open: 'Daniel has not sent the logo.',
};
const messages = [
  { id: '1', role: 'user', content: 'Write the proposal for Daniel.' },
  { id: '2', role: 'assistant', content: 'The price section is next.' },
];

function rig(write: (request: WriteRequest) => Promise<string>) {
  const workspace = new WorkspaceStore(':memory:', 'owner');
  cleanups.push(() => workspace.close());
  const dot = workspace.dots()[0]!;
  workspace.bindThread('chat', dot.id, 'Proposal');
  const state = { paused: false, messages: messages as unknown[] };
  const changed = vi.fn();
  const writer = vi.fn(write);
  const service = new BookmarkService({
    workspace,
    write: writer,
    messages: () => state.messages,
    allPaused: () => state.paused,
    timeoutMs: 1000,
    changed,
  });
  return { workspace, dot, state, changed, writer, service };
}

describe('parking', () => {
  it('parks at once and fills in the lines when the Dot has written them', async () => {
    const r = rig(async () => JSON.stringify(lines));
    expect(r.service.get('chat')).toBeNull();
    expect(r.service.park('chat')).toMatchObject({
      writing: true,
      stopped: '',
    });
    await r.service.settled('chat');
    expect(r.service.get('chat')).toMatchObject({
      ...lines,
      writing: false,
      problem: null,
    });
    expect(r.changed).toHaveBeenCalledTimes(1);
    const { system, prompt } = r.writer.mock.calls[0]![0];
    expect(prompt).toContain('Owner: Write the proposal for Daniel.');
    expect(system).toContain('Use only what is in the conversation');
    // Parking again keeps the bookmark and asks no model.
    r.service.park('chat');
    expect(r.writer).toHaveBeenCalledTimes(1);
  });

  it('leaves the lines to the owner when there is no model', async () => {
    const r = rig(async () => {
      throw new Error('No API key is set.');
    });
    r.service.park('chat');
    await r.service.settled('chat');
    expect(r.service.get('chat')).toMatchObject({
      writing: false,
      problem: 'No API key is set.',
    });
    expect(r.service.save('chat', lines)).toMatchObject({
      ...lines,
      problem: null,
    });
  });

  it('calls no model for a paused Dot', () => {
    const r = rig(async () => '');
    r.state.paused = true;
    expect(r.service.park('chat')).toMatchObject({
      writing: false,
      problem: `${r.dot.name} is paused.`,
    });
    expect(r.writer).not.toHaveBeenCalled();
  });

  it('refuses an empty chat and one that is not there', () => {
    const r = rig(async () => '');
    r.state.messages = [];
    expect(() => r.service.park('chat')).toThrow('nothing in this chat');
    expect(() => r.service.park('none')).toThrow('not found');
    expect(r.workspace.bookmarks.list()).toEqual([]);
  });

  it('never writes over the owner’s words or a removed bookmark', async () => {
    let answer = (_text: string) => {};
    const r = rig(() => new Promise((resolve) => (answer = resolve)));
    r.service.park('chat');
    const first = r.service.settled('chat');
    r.service.save('chat', { ...lines, stopped: 'My own words.' });
    answer(JSON.stringify(lines));
    await first;
    expect(r.service.get('chat')!.stopped).toBe('My own words.');
    r.service.remove('chat');
    r.service.park('chat');
    const second = r.service.settled('chat');
    r.service.remove('chat');
    answer(JSON.stringify(lines));
    await second;
    expect(r.service.get('chat')).toBeNull();
    expect(() => r.service.save('chat', lines)).toThrow('not parked');
  });

  it('reads the three lines out of what a model says around them', () => {
    expect(
      readLines(`Here:\n\`\`\`json\n${JSON.stringify(lines)}\n\`\`\``),
    ).toEqual(lines);
    expect(readLines('{"stopped":"At\\nthe end"}')).toEqual({
      stopped: 'At the end',
      next: '',
      open: '',
    });
    expect(readLines(`{"next":"${'x'.repeat(900)}"}`)!.next).toHaveLength(300);
    for (const text of ['', 'No idea.', '{"open":"x"}', '{broken}'])
      expect(readLines(text)).toBeUndefined();
  });

  it('gives the model the end of a long chat', () => {
    const long = Array.from({ length: 200 }, (_, n) => ({
      id: String(n),
      role: 'user',
      content: `${n} ${'word '.repeat(200)}`,
    }));
    const text = chatText(long, 'Scout');
    expect(text.length).toBeLessThan(26_000);
    expect(text).toContain('Owner: 199 ');
    expect(text).not.toContain('Owner: 0 ');
  });
});

describe('the API and mission control', () => {
  it('parks, edits, lists and removes', async () => {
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
    const calls: { tools?: unknown[] }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      calls.push(JSON.parse(String(init?.body)) as { tools?: unknown[] });
      return completion({
        role: 'assistant',
        content: calls.length === 1 ? 'Done so far.' : JSON.stringify(lines),
      });
    });
    const research = { mode: 'sample' as const, baseUrl: '' };
    const app = createApp({
      store,
      runner: new Runner(store, research),
      config: research,
      platform,
    });
    const request = async (method: string, body?: unknown, id = 'chat') => {
      const response = await app.request(`/api/conversations/${id}/bookmark`, {
        method,
        ...(method === 'GET'
          ? {}
          : {
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify(body ?? {}),
            }),
      });
      return {
        status: response.status,
        ...((await response.json()) as { bookmark: Bookmark | null }),
      };
    };
    workspace.bindThread('chat', workspace.dots()[0]!.id, 'Proposal');
    expect((await request('POST')).status).toBe(400);
    await platform.turn('chat', 'Hello', new AbortController().signal);
    expect(await request('POST')).toMatchObject({
      status: 201,
      bookmark: { writing: true },
    });
    await platform.bookmarks.settled('chat');
    expect((await request('GET')).bookmark).toMatchObject(lines);
    // One call, and nothing in it can act.
    expect(calls).toHaveLength(2);
    expect(calls[1]!.tools ?? []).toEqual([]);
    const mission = () =>
      missionSnapshot({ store, workspace, turns: platform.turns }).parked;
    expect(mission()).toMatchObject([
      { threadId: 'chat', title: 'Proposal', next: lines.next },
    ]);
    expect(
      (await request('PUT', { ...lines, next: 'Call Daniel.' })).bookmark!.next,
    ).toBe('Call Daniel.');
    expect(
      (await request('PUT', { ...lines, next: 'x'.repeat(301) })).status,
    ).toBe(400);
    expect((await request('GET', undefined, 'none')).status).toBe(404);
    expect((await request('DELETE')).bookmark).toBeNull();
    expect(mission()).toEqual([]);
    await request('POST');
    await platform.bookmarks.settled('chat');
    workspace.deleteThread('chat');
    expect(workspace.bookmarks.list()).toEqual([]);
  });
});

describe('the bookmark on the page', () => {
  let view: ReactTestRenderer;
  const saved = vi.fn(async () => {});
  const done = vi.fn(async () => {});
  const go = vi.fn(async () => {});
  const bookmark: Bookmark = {
    ...lines,
    threadId: 'chat',
    parkedAt: Date.now(),
    writing: false,
    problem: null,
  };
  const show = async (patch: Partial<Bookmark> = {}) => {
    await act(async () => {
      view = create(
        <BookmarkBar
          bookmark={{ ...bookmark, ...patch }}
          dotName="Scout"
          onSave={saved}
          onContinue={go}
          onDone={done}
        />,
        { createNodeMock: () => ({ focus() {} }) },
      );
    });
    cleanups.push(() => act(async () => view.unmount()));
  };
  const names = () =>
    view.root.findAllByType('button').map((item) => item.children.join(''));
  const press = (name: string) =>
    act(async () =>
      view.root
        .findAllByType('button')
        .find((item) => item.children.includes(name))!
        .props.onClick(),
    );
  const text = () => JSON.stringify(view.toJSON());
  const nothing = { stopped: '', next: '', open: '' };
  beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    for (const mock of [saved, done, go]) mock.mockClear();
  });

  it('shows the lines with Continue, Edit and Done', async () => {
    await show();
    for (const line of Object.values(lines)) expect(text()).toContain(line);
    expect(names()).toEqual(['Continue', 'Edit', 'Done']);
    await press('Continue');
    await press('Done');
    expect(go).toHaveBeenCalledTimes(1);
    expect(done).toHaveBeenCalledTimes(1);
    expect(continueMessage(lines)).toBe(
      'Let’s continue. Next step: Choose between the two packages.\nStill open: Daniel has not sent the logo.',
    );
  });

  it('saves edited lines', async () => {
    await show();
    await press('Edit');
    const [, next] = view.root.findAllByType('input');
    await act(async () =>
      next!.props.onChange({ target: { value: 'Call Daniel.' } }),
    );
    await act(async () =>
      view.root.findByType('form').props.onSubmit({ preventDefault() {} }),
    );
    expect(saved).toHaveBeenCalledWith({ ...lines, next: 'Call Daniel.' });
    expect(names()).toContain('Edit');
  });

  it('asks for the lines when the Dot could not write them', async () => {
    await show({ ...nothing, problem: 'No API key is set.' });
    expect(text()).toContain('No API key is set.');
    expect(view.root.findAllByType('input')).toHaveLength(3);
    expect(names()).toEqual(['Save', 'Remove']);
  });

  it('says that the owner can leave while the Dot writes', async () => {
    await show({ ...nothing, writing: true });
    expect(text()).toContain('You can leave now');
    expect(names()).toEqual(['Write it myself', 'Done']);
  });

  it('lists parked chats in mission control', async () => {
    const open = vi.fn();
    const mission = {
      dots: [],
      groups: [],
      allPaused: false,
      generatedAt: 0,
      parked: [
        {
          threadId: 'chat',
          title: 'Proposal',
          dotName: 'Scout',
          next: lines.next,
          parkedAt: Date.now(),
        },
      ],
    } satisfies MissionResponse;
    const props = {
      onOpenChat() {},
      onTogglePause() {},
      onStop() {},
      onOpenInbox() {},
      onOpenThread: open,
    };
    await act(async () => {
      view = create(<MissionView mission={mission} {...props} />);
    });
    cleanups.push(() => act(async () => view.unmount()));
    expect(text()).toContain('Parked chats');
    expect(text()).toContain(lines.next);
    await act(async () => view.root.findByType('button').props.onClick());
    expect(open).toHaveBeenCalledWith('chat');
  });
});
