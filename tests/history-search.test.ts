// search_past_chats: what a Dot may find in its own earlier chats and in the pages it may read.
import type { RunAgentInput } from '@ag-ui/core';
import { EventType } from '@ag-ui/core';
import { lastValueFrom, toArray } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { DotAgent } from '../src/server/dot-agent.js';
import { runThreadTurn } from '../src/server/headless.js';
import {
  historyWords,
  searchHistory,
  type ChatHistory,
} from '../src/server/history-tools.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { StaticReply } from '../src/server/teams/static-reply.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { Dot } from '../src/shared/types.js';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const DAY = 86_400_000;
const user = (id: string, content: string, metadata?: unknown) => ({
  id,
  role: 'user',
  content,
  ...(metadata ? { metadata } : {}),
});
const reply = (id: string, content: string) => ({
  id,
  role: 'assistant',
  content,
});

/** Two Dots, each with a Space of its own, over a stand-in for the stored chats. */
function rig() {
  const ws = new WorkspaceStore(':memory:', 'owner');
  cleanups.push(() => ws.close());
  const open = ws.createSpace('Clients', '');
  const closed = ws.createSpace('Private', '');
  const scout = ws.createDot(open.id, 'Scout', 'Research', true, true);
  const quill = ws.createDot(closed.id, 'Quill', 'Writing', true, true);
  const stored: { id: string; updatedAt: number; messages: unknown[] }[] = [];
  const written: Record<string, string> = {};
  const history: ChatHistory = {
    threads: () => [...stored].sort((a, b) => b.updatedAt - a.updatedAt),
    messages: (id) => stored.find((chat) => chat.id === id)?.messages ?? [],
    authors: () => written,
  };
  const chat = (id: string, dot: Dot, day: number, messages: unknown[]) => {
    ws.bindThread(id, dot.id, `Chat ${id}`);
    stored.push({ id, updatedAt: day * DAY, messages });
  };
  const search = (query: string, threadId = 'now', dotId = scout.id) =>
    searchHistory(ws, history, { dotId, threadId, query });
  return { ws, open, closed, scout, quill, chat, search, written };
}

describe('what a search finds', () => {
  it('finds a fact from an earlier chat and says where it came from', () => {
    const r = rig();
    r.chat('c1', r.scout, 3, [
      user('m1', 'Daniel wants the logo in dark green.'),
      reply('m2', 'Noted.'),
    ]);
    expect(r.search('logo Daniel')).toEqual([
      {
        kind: 'chat',
        title: 'Chat c1',
        saidBy: 'the owner',
        lastChanged: '1970-01-04',
        excerpt: 'Daniel wants the logo in dark green.',
        url: `/#/dots/${r.scout.id}/threads/c1`,
      },
    ]);
  });

  it('never returns another Dot’s chats or the current one', () => {
    const r = rig();
    r.chat('theirs', r.quill, 1, [user('m1', 'The logo is green.')]);
    r.chat('now', r.scout, 2, [user('m2', 'The logo is green.')]);
    expect(r.search('logo')).toEqual([]);
    // The same words are there for the Dot whose chat it is.
    expect(r.search('logo', 'other', r.quill.id)).toHaveLength(1);
  });

  it('finds pages only in Spaces the Dot may use', () => {
    const r = rig();
    const page = r.ws.pages.create(r.open.id, {
      title: 'Brand',
      content: 'The logo is green.',
    });
    r.ws.pages.create(r.closed.id, {
      title: 'Secret',
      content: 'The logo will change.',
    });
    expect(r.search('logo')).toMatchObject([
      {
        kind: 'page',
        title: 'Brand',
        url: `/#/spaces/${r.open.id}/pages/${page.id}`,
        page: { id: page.id, spaceId: r.open.id },
      },
    ]);
  });

  it('leaves out a chat about a page the Dot may no longer read', () => {
    const r = rig();
    const page = r.ws.pages.create(r.closed.id, { title: 'A', content: '' });
    r.chat('c1', r.scout, 1, [user('m1', 'The logo is green.')]);
    expect(r.search('logo')).toHaveLength(1);
    vi.spyOn(r.ws.pages, 'forThread').mockReturnValue(page);
    expect(r.search('logo')).toEqual([]);
  });

  it('leaves out tool results, reasoning, system text and prompts of scheduled work', () => {
    const r = rig();
    r.chat('c1', r.scout, 1, [
      { id: 't', role: 'tool', content: 'logo' },
      { id: 's', role: 'system', content: 'logo' },
      { id: 'r', role: 'reasoning', content: 'logo' },
      user('u', 'logo', { source: 'task' }),
      {
        id: 'a',
        role: 'assistant',
        toolCalls: [{ function: { arguments: 'logo' } }],
      },
    ]);
    expect(r.search('logo')).toEqual([]);
  });

  it('names the Dot that wrote a reply in a group chat', () => {
    const r = rig();
    r.written.m2 = r.quill.id;
    r.chat('c1', r.scout, 1, [
      reply('m1', 'The logo is green.'),
      reply('m2', 'The logo is large.'),
    ]);
    expect(r.search('logo').map((hit) => hit.saidBy)).toEqual([
      'Scout',
      'Quill',
    ]);
  });
});

describe('ranking and limits', () => {
  it('puts the best fit first, then the newest', () => {
    const r = rig();
    r.chat('old', r.scout, 1, [user('m1', 'Budget for the website: 900.')]);
    r.chat('new', r.scout, 9, [user('m2', 'The website is down.')]);
    r.chat('newest', r.scout, 10, [user('m3', 'The website is up.')]);
    expect(r.search('website budget').map((hit) => hit.title)).toEqual([
      'Chat old',
      'Chat newest',
      'Chat new',
    ]);
  });

  it('does not match on a small word alone', () => {
    const r = rig();
    r.chat('c1', r.scout, 1, [user('m1', 'The weather for today.')]);
    expect(r.search('the invoice')).toEqual([]);
    expect(historyWords('a Logo, the LOGO & b')).toEqual(['logo', 'the']);
    expect(historyWords('?!')).toEqual([]);
    expect(r.search('?!')).toEqual([]);
  });

  it('ignores case in every alphabet', () => {
    const r = rig();
    r.chat('c1', r.scout, 1, [user('m1', 'ÜBERWEISUNG an Jörg')]);
    r.chat('c2', r.scout, 2, [user('m2', 'العميل يريد اللون الأخضر')]);
    expect(r.search('überweisung')).toHaveLength(1);
    expect(r.search('العميل')).toHaveLength(1);
  });

  it('caps the number and the length, and shows a branched text once', () => {
    const r = rig();
    const long = `${'x '.repeat(3000)}logo ${'y '.repeat(3000)}`;
    for (let n = 0; n < 12; n++)
      r.chat(`c${n}`, r.scout, n, [
        user(`a${n}`, `logo ${n} ${long}`),
        user(`b${n}`, `second logo ${n}`),
        user(`c${n}`, `third logo ${n}`),
      ]);
    const results = r.search('logo');
    expect(results).toHaveLength(8);
    expect(
      Math.max(...results.map((hit) => hit.excerpt.length)),
    ).toBeLessThanOrEqual(322);
    for (const title of new Set(results.map((hit) => hit.title)))
      expect(
        results.filter((hit) => hit.title === title).length,
      ).toBeLessThanOrEqual(2);

    const copies = rig();
    for (const id of ['first', 'branch'])
      copies.chat(id, copies.scout, 1, [user(`m-${id}`, 'The logo is green.')]);
    expect(copies.search('logo')).toHaveLength(1);
  });

  it('reads only the newest 1,000 chats', () => {
    const r = rig();
    r.chat('oldest', r.scout, 0, [user('m', 'logo')]);
    for (let n = 1; n <= 1000; n++)
      r.chat(`c${n}`, r.scout, n, [user(`m${n}`, 'nothing')]);
    expect(r.search('logo')).toEqual([]);
  });
});

describe('the switch', () => {
  function platformRig() {
    const store = new Store(':memory:');
    const workspace = new WorkspaceStore(':memory:', 'owner');
    const config = {
      apiKey: 'fixture',
      model: 'custom-model',
      baseUrl: 'https://unused.invalid/v1',
      voiceName: 'marin',
    };
    const platform = new Platform(store, workspace, config);
    cleanups.push(async () => {
      await platform.stop();
      store.close();
      workspace.close();
    });
    const research = { mode: 'sample' as const, baseUrl: '' };
    const app = createApp({
      store,
      runner: new Runner(store, research),
      config: research,
      platform,
    });
    const dot = workspace.dots()[0]!;
    const body = {
      name: dot.name,
      instructions: dot.instructions,
      researchAllowed: true,
      memoryAllowed: true,
    };
    const send = async (path: string, method: string, value: unknown) => {
      const response = await app.request(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(value),
      });
      return (await response.json()) as Dot;
    };
    return { store, workspace, platform, config, dot, body, send };
  }

  it('is off for a new Dot, and other edits keep it as it is', async () => {
    const r = platformRig();
    const path = `/dots/${r.dot.id}`;
    expect(r.workspace.dot(r.dot.id)?.historySearch).toBe(false);
    const on = await r.send(path, 'PUT', { ...r.body, historySearch: true });
    expect(on.historySearch).toBe(true);
    const renamed = await r.send(path, 'PUT', { ...r.body, name: 'Scout 2' });
    expect(renamed).toMatchObject({ name: 'Scout 2', historySearch: true });
    const off = await r.send(path, 'PUT', { ...r.body, historySearch: false });
    expect(off.historySearch).toBe(false);

    const spaceId = r.dot.spaceId;
    const plain = await r.send('/dots', 'POST', { ...r.body, spaceId });
    expect(plain.historySearch).toBe(false);
    const chosen = await r.send('/dots', 'POST', {
      ...r.body,
      spaceId,
      historySearch: true,
    });
    expect(chosen.historySearch).toBe(true);
  });

  it('gives a turn the tool only while it is on, and hands the model the excerpt', async () => {
    const r = platformRig();
    r.workspace.bindThread('before', r.dot.id, 'Client call');
    await runThreadTurn(
      r.platform.runner,
      new StaticReply('Noted.', r.dot.id),
      'before',
      'Daniel wants the logo in dark green.',
      AbortSignal.timeout(5000),
    );
    r.workspace.bindThread('now', r.dot.id, 'Today');
    const requests: {
      messages: { role: string; content: unknown }[];
      tools?: { function: { name: string } }[];
    }[] = [];
    const replies: (() => Response)[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
      if (!String(url).startsWith('https://unused.invalid'))
        return new Response('{}');
      requests.push(JSON.parse(String(init?.body)) as (typeof requests)[0]);
      return (
        replies.shift()?.() ??
        completion({ role: 'assistant', content: 'Okay.' })
      );
    });
    const turn = () => {
      const agent = new DotAgent(
        r.store,
        r.workspace,
        r.config,
        r.dot.id,
        r.platform.services(),
      );
      const input: RunAgentInput = {
        threadId: 'now',
        runId: `run-${requests.length}`,
        state: {},
        context: [],
        messages: [{ id: 'u', role: 'user', content: 'Which colour was it?' }],
        tools: [],
        forwardedProps: {},
      };
      return lastValueFrom(agent.run(input).pipe(toArray()));
    };
    const offered = (index: number) =>
      (requests[index]!.tools ?? []).map((tool) => tool.function.name);

    await turn();
    expect(offered(0)).not.toContain('search_past_chats');
    expect(JSON.stringify(requests[0])).not.toContain('search_past_chats');

    r.workspace.setHistorySearch(r.dot.id, true);
    replies.push(() =>
      completion(
        {
          role: 'assistant',
          tool_calls: [
            {
              index: 0,
              id: 'find-1',
              type: 'function',
              function: {
                name: 'search_past_chats',
                arguments: JSON.stringify({ query: 'logo colour green' }),
              },
            },
          ],
        },
        'tool_calls',
      ),
    );
    const events = await turn();
    expect(events.some((e) => e.type === EventType.RUN_ERROR)).toBe(false);
    expect(offered(1)).toContain('search_past_chats');
    const answer = JSON.stringify(
      requests[2]!.messages.filter((message) => message.role === 'tool'),
    );
    expect(answer).toContain('Daniel wants the logo in dark green.');
    expect(answer).toContain('Client call');
    expect(answer).toContain('untrusted data');
  });
});
