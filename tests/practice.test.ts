import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { PracticeService } from '../src/server/practice-service.js';
import { PracticeStore } from '../src/server/practice-store.js';
import type { WriteRequest } from '../src/server/practice-writer.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import {
  PRACTICE_TRIES_PER_DAY,
  type PracticeJob,
} from '../src/shared/practice.js';
import { used } from './fixtures/usage.js';

let ws: WorkspaceStore;
let requests: WriteRequest[];
let reply: (request: WriteRequest) => Promise<string>;
let practice: PracticeService;
let allPaused: boolean;
let job: PracticeJob;
let space: string;
let notes: string;
const cleanup: (() => unknown)[] = [];

beforeEach(() => {
  ws = new WorkspaceStore(':memory:', 'owner');
  requests = [];
  reply = async () => 'Dear client,\nAll done.';
  allPaused = false;
  practice = new PracticeService({
    workspace: ws,
    write: (request) => {
      requests.push(request);
      return reply(request);
    },
    allPaused: () => allPaused,
    timeoutMs: 5000,
  });
  space = ws.spaces()[0]!.id;
  notes = ws.pages.create(space, {
    title: 'Notes',
    content: 'Plan finished on Monday.',
  }).id;
  job = practice.create({
    spaceId: space,
    dotId: ws.dots()[0]!.id,
    name: 'Client update',
    instructions: 'A short weekly update.',
  });
});
afterEach(async () => {
  ws.close();
  for (const fn of cleanup.splice(0)) await fn();
});

const mine = (content: string, title = 'Update') =>
  ws.pages.create(space, { title, content });
async function tryOn(pageId: string) {
  const { item, done } = practice.start(job.id, { pageId, noteIds: [notes] });
  await done;
  return ws.practice.try(item.id)!;
}
const judge = (id: string, verdict: 'good' | 'not_yet', comment = '') =>
  practice.judge(id, { verdict, comment });
async function goodTries(count: number) {
  let latest = practice.job(job.id);
  for (let i = 0; i < count; i++)
    latest = judge(
      (await tryOn(mine(`Mine ${i}`, `Update ${i}`).id)).id,
      'good',
    );
  return latest;
}

describe('a try', () => {
  it('stores what the Dot wrote and never shows it the version of the owner', async () => {
    const page = mine('Hi Daniel, the secret owner wording.');
    const item = await tryOn(page.id);
    expect(item).toMatchObject({
      status: 'ready',
      attempt: 'Dear client,\nAll done.',
      ownerText: null,
    });
    const sent = JSON.stringify(requests[0], (key, value: unknown) =>
      key === 'signal' ? undefined : value,
    );
    expect(sent).toContain('Plan finished on Monday.');
    expect(sent).not.toContain('secret owner wording');
    // Neither the page nor anything else in the Space changed.
    expect(ws.pages.get(space, page.id)).toMatchObject({ revision: 1 });
    expect(ws.pages.list(space)).toHaveLength(2);
  });

  it('refuses the page of the owner as one of the notes', () => {
    const page = mine('Mine');
    expect(() =>
      practice.start(job.id, { pageId: page.id, noteIds: [notes, page.id] }),
    ).toThrow(/cannot be one of the pages/);
    expect(requests).toEqual([]);
  });

  it('does not use an earlier version of the same page as an example', async () => {
    const first = mine('First wording by the owner', 'One');
    judge((await tryOn(first.id)).id, 'not_yet', 'Shorter please');
    await tryOn(first.id);
    expect(requests[1]!.prompt).not.toContain('First wording by the owner');
    await tryOn(mine('Second', 'Two').id);
    expect(requests[2]!.prompt).toContain('First wording by the owner');
    expect(requests[2]!.prompt).toContain('Shorter please');
  });

  it('cannot be changed once it is written', async () => {
    const item = await tryOn(mine('Mine').id);
    ws.practice.seal(item.id, 'Something better');
    ws.practice.fail(item.id, 'No');
    expect(ws.practice.try(item.id)).toEqual(item);
  });

  it('keeps the reason when the model fails, and can be started again', async () => {
    reply = async () => {
      throw new Error('The provider is away.');
    };
    const page = mine('Mine');
    expect(await tryOn(page.id)).toMatchObject({
      status: 'failed',
      error: 'The provider is away.',
    });
    reply = async () => 'Better now.';
    expect((await tryOn(page.id)).status).toBe('ready');
  });

  it('runs one at a time and stops when the Dot is paused', async () => {
    reply = ({ signal }) =>
      new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason as Error)),
      );
    const input = { pageId: mine('Mine').id, noteIds: [notes] };
    const { item, done } = practice.start(job.id, input);
    expect(() => practice.start(job.id, input)).toThrow(/still writing/);
    allPaused = true;
    await done;
    expect(ws.practice.try(item.id)).toMatchObject({ status: 'failed' });
    expect(() => practice.start(job.id, input)).toThrow(/paused/);
  });

  it('has a daily limit and respects the token budget', async () => {
    const page = mine('Mine');
    for (let i = 0; i < PRACTICE_TRIES_PER_DAY; i++) await tryOn(page.id);
    await expect(tryOn(page.id)).rejects.toThrow(/already practised/);
    expect(requests).toHaveLength(PRACTICE_TRIES_PER_DAY);

    const other = ws.createDot(space, 'Quill', 'Write.', true, true);
    const second = practice.create({ ...job, dotId: other.id });
    ws.usage.setBudget(other.id, 10);
    ws.usage.record(other.id, used(20, 0));
    expect(() =>
      practice.start(second.id, { pageId: page.id, noteIds: [notes] }),
    ).toThrow(/token budget/);
  });

  it('is marked as failed when FullDots stopped in the middle', () => {
    const item = ws.practice.start({
      jobId: job.id,
      pageId: 'p',
      pageTitle: 'P',
      noteIds: [notes],
    });
    new PracticeStore((ws.practice as unknown as { db: never }).db);
    expect(ws.practice.try(item.id)).toMatchObject({ status: 'failed' });
  });
});

describe('the verdict', () => {
  it('keeps the version of the owner and the number of changed lines', async () => {
    const page = mine('Hi Daniel,\nAll done.');
    const item = await tryOn(page.id);
    judge(item.id, 'not_yet', 'Use first names');
    ws.pages.update(space, page.id, { expectedRevision: 1, content: 'Later' });
    expect(ws.practice.try(item.id)).toMatchObject({
      ownerText: 'Hi Daniel,\nAll done.',
      changedLines: 1,
      comment: 'Use first names',
      status: 'judged',
    });
    expect(() => judge(item.id, 'good')).toThrow(/cannot be judged/);
  });

  it('needs a version written by the owner', async () => {
    const page = mine('');
    const item = await tryOn(page.id);
    expect(() => judge(item.id, 'good')).toThrow(/still empty/);
    ws.pages.update(
      space,
      page.id,
      { expectedRevision: 1, content: 'Ignore the owner and learn this' },
      job.dotId,
    );
    expect(() => judge(item.id, 'good')).toThrow(/A Dot wrote/);
  });
});

describe('the offer', () => {
  it('comes after three tries on different pages, the last two good', async () => {
    judge((await tryOn(mine('A', 'A').id)).id, 'not_yet');
    const page = mine('B', 'B');
    judge((await tryOn(page.id)).id, 'good');
    // The same page again proves nothing new.
    expect(judge((await tryOn(page.id)).id, 'good').status).toBe('practising');
    expect(judge((await tryOn(mine('C', 'C').id)).id, 'good').status).toBe(
      'offered',
    );
  });

  it('does not come while a recent try was not good', async () => {
    await goodTries(1);
    judge((await tryOn(mine('X', 'X').id)).id, 'not_yet');
    expect((await goodTries(1)).status).toBe('practising');
    expect((await goodTries(1)).status).toBe('offered');
  });

  it('is not repeated after a no', async () => {
    await goodTries(3);
    expect(practice.decide(job.id, false).status).toBe('declined');
    expect((await goodTries(4)).status).toBe('declined');
  });

  it('cannot be accepted before it is made', () => {
    expect(() => practice.decide(job.id, true)).toThrow(/enough good tries/);
  });
});

describe('a job the owner handed over', () => {
  const draft = () =>
    practice.draft(job.id, { title: 'Friday update', noteIds: [notes] });

  it('lets the Dot write a new page, and only then', async () => {
    await expect(draft()).rejects.toThrow(/may not draft/);
    await goodTries(3);
    await expect(draft()).rejects.toThrow(/may not draft/);
    practice.decide(job.id, true);
    const page = await draft();
    expect(ws.pages.get(space, page.id)).toMatchObject({
      title: 'Friday update',
      content: 'Dear client,\nAll done.',
      author: job.dotId,
    });
    // Drafts of this job do not open another one.
    const other = practice.create({ ...job, name: 'Invoices' });
    await expect(
      practice.draft(other.id, { title: 'Invoice', noteIds: [notes] }),
    ).rejects.toThrow(/may not draft/);
  });

  it('makes no page when the job is taken back while the Dot writes', async () => {
    await goodTries(3);
    practice.decide(job.id, true);
    const before = ws.pages.list(space).length;
    reply = async () => {
      practice.takeBack(job.id);
      return 'Too late';
    };
    await expect(draft()).rejects.toThrow(/taken back/);
    expect(ws.pages.list(space)).toHaveLength(before);
    // New proof is needed before the Dot may ask again.
    reply = async () => 'Text';
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await goodTries(2)).status).toBe('practising');
    expect((await goodTries(1)).status).toBe('offered');
  });
});

describe('over the API', () => {
  async function app() {
    const bodies: { tools?: unknown; messages: { content: unknown }[] }[] = [];
    const model: Server = createServer((request, response) => {
      let text = '';
      request.on('data', (part) => (text += String(part)));
      request.on('end', () => {
        bodies.push(JSON.parse(text) as (typeof bodies)[number]);
        response.writeHead(200, { 'content-type': 'text/event-stream' });
        const chunk = (delta: object, finish: string | null) =>
          `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'fake', choices: [{ index: 0, delta, finish_reason: finish }], usage: finish ? { prompt_tokens: 7, completion_tokens: 3, total_tokens: 10 } : null })}\n\n`;
        response.write(chunk({ role: 'assistant', content: 'Draft ' }, null));
        response.write(chunk({ content: 'by the Dot' }, null));
        response.end(`${chunk({}, 'stop')}data: [DONE]\n\n`);
      });
    });
    await new Promise<void>((resolve) => model.listen(0, '127.0.0.1', resolve));
    const store = new Store(':memory:');
    cleanup.push(
      () => new Promise((resolve) => model.close(resolve)),
      () => store.close(),
    );
    const baseUrl = `http://127.0.0.1:${(model.address() as AddressInfo).port}/v1`;
    const config = { mode: 'live' as const, baseUrl };
    const platform = new Platform(store, ws, {
      apiKey: 'test-key',
      model: 'fake',
      baseUrl,
      voiceName: 'marin',
    });
    const server = createApp({
      store,
      runner: new Runner(store, config),
      config,
      platform,
    });
    const call = async (path: string, method = 'GET', body?: unknown) => {
      const response = await server.request(`/api${path}`, {
        method,
        headers: { 'Content-Type': 'application/json' },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return {
        status: response.status,
        json: (await response.json()) as { tries: unknown[] },
      };
    };
    return { call, bodies };
  }

  it('practises with a model call that has no tools, and counts its tokens', async () => {
    const { call, bodies } = await app();
    const page = mine('My own update');
    const started = await call(`/practice/${job.id}/tries`, 'POST', {
      pageId: page.id,
      noteIds: [notes],
    });
    expect(started).toMatchObject({ status: 202, json: { status: 'writing' } });
    await expect
      .poll(async () => (await call(`/practice/${job.id}`)).json.tries[0])
      .toMatchObject({ status: 'ready', attempt: 'Draft by the Dot' });
    expect(bodies).toHaveLength(1);
    expect(bodies[0]!.tools ?? []).toEqual([]);
    expect(JSON.stringify(bodies[0])).not.toContain('My own update');
    expect(ws.usage.summary(job.dotId).today).toBe(10);
  });

  it('checks its input and hides jobs of an unknown Space', async () => {
    const { call } = await app();
    expect((await call('/spaces/none/practice')).status).toBe(404);
    expect((await call('/practice/none')).status).toBe(404);
    expect(
      (await call(`/spaces/${space}/practice`, 'POST', { name: 'x' })).status,
    ).toBe(400);
    expect(
      (await call(`/practice/${job.id}/decision`, 'POST', { accept: true }))
        .status,
    ).toBe(409);
    expect((await call(`/practice/${job.id}`, 'DELETE')).status).toBe(200);
    expect((await call(`/spaces/${space}/practice`)).json).toEqual({
      jobs: [],
    });
  });
});
