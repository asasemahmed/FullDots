// A question from the background can come with a finished text for each likely answer. The owner picks one,
// and only then something is saved.
import { DatabaseSync } from 'node:sqlite';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { askOwnerInput } from '../src/server/inbox-tools.js';
import { InboxStore } from '../src/server/inbox-store.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { createBackgroundRunner } from '../src/server/task-executor.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import type { InboxItem, InboxResponse } from '../src/shared/inbox.js';
import { QuestionCard } from '../src/client/inbox/QuestionCard';
import { completion } from './fixtures/model-stream.js';

// The API module reads the session token the moment it loads, and there is no browser here.
vi.hoisted(() => {
  Object.assign(globalThis, {
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
});

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const QUESTION = 'Who reads the pitch?';
const VERSIONS = [
  {
    answer: 'Finance',
    difference: 'Starts with the cost and when it pays off.',
    title: 'Pitch for finance',
    text: 'It pays for itself in **8 months**.',
  },
  {
    answer: 'Technical lead',
    difference: 'Starts with how it fits what they run today.',
    title: 'Pitch for the technical lead',
    text: 'It runs beside your current setup.',
  },
];

/** A Dot that works on a task and answers with these calls and texts, one after the other. */
async function working(...replies: (string | Record<string, unknown>)[]) {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const notify = vi.fn(async () => new Response());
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
  const requests: { role: string; content: unknown }[][] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
    requests.push(JSON.parse(String(init?.body)).messages);
    const reply = replies.shift() ?? 'Done.';
    return typeof reply === 'string'
      ? completion({ role: 'assistant', content: reply })
      : completion(
          {
            role: 'assistant',
            tool_calls: [
              {
                index: 0,
                id: `call_${requests.length}`,
                type: 'function',
                function: {
                  name: 'ask_owner',
                  arguments: JSON.stringify(reply),
                },
              },
            ],
          },
          'tool_calls',
        );
  });
  const research = { mode: 'sample' as const, baseUrl: '' };
  const app = createApp({
    store,
    runner: new Runner(store, research),
    config: research,
    platform,
  });
  const dot = workspace.dots()[0]!;
  workspace.bindThread('pitch', dot.id, 'Pitch');
  workspace.bindTask(store.createTask('Write the pitch.').id, 'pitch');
  await createBackgroundRunner(platform, research).tick();
  const post = (path: string, body: unknown) =>
    app.request(`/api/inbox/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const inbox = async () =>
    (await (await app.request('/api/inbox')).json()) as InboxResponse;
  /** The Dot's turn after the answer is over. Left running, it would outlive the test's database. */
  const told = () =>
    vi.waitFor(async () => expect((await inbox()).results).toHaveLength(1));
  return { workspace, dot, requests, post, inbox, told, notify };
}
const ask = { question: QUESTION, answers: VERSIONS };

describe('choosing a prepared version', () => {
  it('saves nothing before the owner has chosen', async () => {
    const t = await working(ask, 'I asked who reads it.');
    const { questions, results, approvals } = await t.inbox();
    expect(questions).toHaveLength(1);
    expect(questions[0]).toMatchObject({ text: QUESTION, answers: VERSIONS });
    expect([...results, ...approvals]).toEqual([]);
    expect(t.workspace.pages.list(t.dot.spaceId)).toEqual([]);
  });

  it('makes a page of it and tells the Dot, once', async () => {
    const t = await working(ask, 'I asked who reads it.', 'All done.');
    const [{ id }] = (await t.inbox()).questions;
    const response = await t.post(`${id}/choose`, { choice: 1 });
    expect(response.status).toBe(200);
    const page = await response.json();
    expect(page).toMatchObject({
      spaceId: t.dot.spaceId,
      title: 'Pitch for the technical lead',
      content: 'It runs beside your current setup.',
      author: t.dot.id,
    });
    const pages = t.workspace.pages.list(t.dot.spaceId);
    expect(pages.map((item) => item.id)).toEqual([page.id]);
    await t.told();
    const told = String(t.requests.at(-1)!.at(-1)!.content);
    expect(told).toContain('"Technical lead"');
    expect(told).toContain(`/#/spaces/${page.spaceId}/pages/${page.id}`);
    expect(told).toContain('Do not write it again');

    // The question is closed: neither a second choice nor an answer does anything.
    expect((await t.post(`${id}/choose`, { choice: 0 })).status).toBe(409);
    expect((await t.post(`${id}/answer`, { text: 'Both' })).status).toBe(409);
    expect(t.workspace.pages.list(t.dot.spaceId)).toHaveLength(1);
    expect(t.requests).toHaveLength(3);
  });

  it('leaves room for another answer', async () => {
    const t = await working(ask, 'I asked who reads it.', 'Written for legal.');
    const [{ id }] = (await t.inbox()).questions;
    expect((await t.post(`${id}/answer`, { text: 'Legal' })).status).toBe(200);
    await vi.waitFor(() => expect(t.requests).toHaveLength(3));
    expect(String(t.requests[2]!.at(-1)!.content)).toContain('"Legal"');
    await t.told();
    expect(t.workspace.pages.list(t.dot.spaceId)).toEqual([]);
  });

  it('refuses what is not there', async () => {
    const t = await working({ question: QUESTION }, 'I asked.');
    const [{ id, answers }] = (await t.inbox()).questions;
    expect(answers).toBeUndefined();
    expect((await t.post(`${id}/choose`, { choice: 0 })).status).toBe(404);
    expect((await t.post(`${id}/choose`, { choice: 7 })).status).toBe(400);
    expect((await t.post(`${id}/choose`, {})).status).toBe(400);
    expect((await t.post('nope/choose', { choice: 0 })).status).toBe(404);
    expect((await t.inbox()).questions).toHaveLength(1);
  });

  it('keeps the question open when the page cannot be saved', async () => {
    const t = await working(ask, 'I asked who reads it.');
    const [{ id }] = (await t.inbox()).questions;
    vi.spyOn(t.workspace.pages, 'create').mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    expect((await t.post(`${id}/choose`, { choice: 0 })).status).toBe(500);
    expect((await t.inbox()).questions).toHaveLength(1);
    expect((await t.post(`${id}/choose`, { choice: 0 })).status).toBe(200);
    await t.told();
  });
});

it('limits how many versions a Dot may write, and how long they are', () => {
  const [version] = VERSIONS;
  const fits = (answers: unknown) =>
    askOwnerInput.safeParse({ question: QUESTION, answers }).success;
  expect(fits(VERSIONS)).toBe(true);
  expect(fits([version])).toBe(false);
  expect(fits([version, version, version, version])).toBe(false);
  expect(fits([version, { ...version, text: 'x'.repeat(12_001) }])).toBe(false);
  expect(fits([version, { ...version, difference: '' }])).toBe(false);
});

it('opens an inbox from before', () => {
  const db = new DatabaseSync(':memory:');
  cleanups.push(() => db.close());
  db.exec(`CREATE TABLE inbox_items(id TEXT PRIMARY KEY, kind TEXT NOT NULL, dotId TEXT NOT NULL, threadId TEXT NOT NULL,
    teamRunId TEXT, title TEXT NOT NULL, text TEXT NOT NULL, createdAt INTEGER NOT NULL, readAt INTEGER, archivedAt INTEGER,
    answer TEXT, answeredAt INTEGER);
    INSERT INTO inbox_items(id,kind,dotId,threadId,title,text,createdAt) VALUES ('old','question','d','t','T','Q?',1)`);
  const inbox = new InboxStore(db);
  expect(inbox.get('old')).not.toHaveProperty('answers');
  const item = inbox.create({
    kind: 'question',
    dotId: 'd',
    threadId: 'u',
    title: 'T',
    text: 'Q?',
    answers: VERSIONS,
  });
  expect(new InboxStore(db).get(item.id)).toEqual(item);
});

describe('the card', () => {
  const card = async (answers?: InboxItem['answers']) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const onChoose = vi.fn(async () => {});
    const item = {
      id: 'q',
      text: QUESTION,
      threadId: 't',
      createdAt: 1,
      ...(answers ? { answers } : {}),
    } as InboxItem;
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(
        <QuestionCard
          item={item}
          where="Pitch"
          onAnswer={async () => {}}
          onChoose={onChoose}
          onArchive={async () => {}}
          onOpenThread={() => {}}
        />,
      );
    });
    cleanups.push(() => act(async () => view.unmount()));
    return { view, onChoose, text: JSON.stringify(view.toJSON()) };
  };

  it('shows what sets the versions apart before the texts', async () => {
    const { view, onChoose, text } = await card(VERSIONS);
    for (const { answer, difference, title } of VERSIONS)
      for (const part of [answer, difference, title])
        expect(text).toContain(part);
    expect(text).toContain('Something else');
    for (const details of view.root.findAllByType('details'))
      expect(details.props.open).toBeUndefined();
    const use = view.root
      .findAllByType('button')
      .find((button) => button.children.includes('Use “Technical lead”'))!;
    await act(async () => use.props.onClick());
    expect(onChoose).toHaveBeenCalledExactlyOnceWith('q', 1);
  });

  it('says why a version could not be saved', async () => {
    const { view, onChoose } = await card(VERSIONS);
    onChoose.mockRejectedValueOnce(new Error('This question is closed.'));
    const [use] = view.root.findAllByProps({
      className: 'approval-btn is-primary',
    });
    await act(async () => use!.props.onClick());
    expect(view.root.findByProps({ role: 'alert' }).children).toEqual([
      'This question is closed.',
    ]);
  });

  it('is a plain question without them', async () => {
    const { text } = await card();
    expect(text).toContain('Your answer');
    expect(text).not.toContain('Use “');
  });
});
