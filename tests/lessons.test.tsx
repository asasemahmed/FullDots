// Lessons with proof: a Dot takes a rule from the owner's changes to its text, shows what the rule would do to
// its older pages, and keeps it only when the owner says so.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { LessonService } from '../src/server/lessons/service.js';
import { Platform } from '../src/server/platform.js';
import type { WriteRequest } from '../src/server/practice-writer.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { LESSON_MAX, type Lesson } from '../src/shared/lessons.js';
import type { Dot } from '../src/shared/types.js';
import { LessonSheet } from '../src/client/lessons/LessonSheet';
import { completion } from './fixtures/model-stream.js';
import { used } from './fixtures/usage.js';

// The API module reads the session token the moment it loads, and there is no browser here.
vi.hoisted(() => {
  Object.assign(globalThis, {
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
});

const DRAFT = 'Dear client,\nthank you for your patience.\nThe price is 900.';
const FINAL = 'The price is 900.';
const RULE = 'Offers: begin with the price, without a greeting.';
const LONG = 'A line of an older offer.\n'.repeat(20);

let ws: WorkspaceStore;
let dot: Dot;
let requests: WriteRequest[];
let answer: string;
let settings: { paused: boolean; memoryAllowed: boolean };
let lessons: LessonService;
const cleanups: (() => unknown)[] = [];

beforeEach(() => {
  ws = new WorkspaceStore(':memory:', 'owner');
  cleanups.push(() => ws.close());
  dot = ws.dots()[0]!;
  requests = [];
  answer = RULE;
  settings = { paused: false, memoryAllowed: true };
  lessons = new LessonService({
    workspace: ws,
    write: async (request) => {
      requests.push(request);
      return answer;
    },
    settings: () => settings,
    timeoutMs: 5000,
  });
});
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const by = (author: string, content = DRAFT, title = 'Offer') =>
  ws.pages.create(dot.spaceId, { title, content }, null, author);
/** A page the Dot wrote and the owner changed. */
const corrected = (content = FINAL) => {
  const page = by(dot.id);
  return ws.pages.update(dot.spaceId, page.id, {
    content,
    expectedRevision: page.revision,
  });
};

describe('a lesson', () => {
  it('comes from the difference between the draft and the version of the owner', async () => {
    const page = corrected();
    expect(await lessons.suggest(dot.spaceId, page.id)).toEqual({
      dotName: dot.name,
      text: RULE,
      changedLines: 2,
    });
    expect(JSON.parse(requests[0]!.prompt)).toEqual({
      yourDraft: DRAFT,
      ownersVersion: FINAL,
    });
    // Nothing is learned yet.
    expect(ws.notes.get(dot.id).text).toBe('');
  });

  it('is one short line, or nothing', async () => {
    const page = corrected();
    const found = async (text: string) => {
      answer = text;
      return (await lessons.suggest(dot.spaceId, page.id)).text;
    };
    expect(await found('NONE')).toBeNull();
    expect(await found('None.')).toBeNull();
    expect(await found('"Offers:\n  short."')).toBe('Offers: short.');
    expect(await found('Nonetheless, be brief.')).toBe(
      'Nonetheless, be brief.',
    );
    expect(await found('x'.repeat(900))).toHaveLength(LESSON_MAX);
  });

  it('comes only from changes the owner made themselves', async () => {
    const why = (id: string) =>
      lessons.suggest(dot.spaceId, id).catch((error: Error) => error.message);
    expect(await why(by(dot.id).id)).toContain('You have not changed');
    expect(await why(by('owner').id)).toContain('No Dot wrote');
    // The Dot wrote last again.
    const page = corrected();
    ws.pages.update(
      dot.spaceId,
      page.id,
      { content: 'Mine again.', expectedRevision: page.revision },
      dot.id,
    );
    expect(await why(page.id)).toContain('You have not changed');
    expect(await why(corrected(`${DRAFT}\n\n`).id)).toContain('still the text');
    expect(requests).toEqual([]);
  });

  it('is tried on older pages of the same Dot, which stay as they are', async () => {
    const page = corrected();
    by('owner', LONG, 'Mine');
    by(dot.id, 'Too short.', 'Short');
    const older = ['A', 'B', 'C', 'D'].map((title) => by(dot.id, LONG, title));
    answer = 'Shorter.';
    const trials = await lessons.tryOut(dot.spaceId, page.id, RULE);
    expect(trials).toHaveLength(3);
    for (const trial of trials) {
      expect(older.map(({ id }) => id)).toContain(trial.pageId);
      expect(trial).toMatchObject({ before: LONG, after: 'Shorter.' });
      expect(ws.pages.get(dot.spaceId, trial.pageId).content).toBe(LONG);
    }
    expect(JSON.parse(requests[0]!.prompt)).toMatchObject({ rule: RULE });
  });

  it('sends only the beginning of a long text', async () => {
    const page = corrected();
    by(dot.id, 'One more line.\n'.repeat(5000), 'Long');
    const [trial] = await lessons.tryOut(dot.spaceId, page.id, RULE);
    expect(trial!.before.length).toBeLessThanOrEqual(8000);
    expect(trial!.before.endsWith('One more line.')).toBe(true);
  });

  it('becomes a line in the note once the owner keeps it', () => {
    const page = corrected();
    ws.notes.put(dot.id, 'Writes in English.', 'edit');
    lessons.keep(dot.spaceId, page.id, RULE);
    lessons.keep(dot.spaceId, page.id, RULE);
    expect(ws.notes.get(dot.id).text).toBe(
      `Writes in English.\n${RULE} (from your changes to “Offer”)`,
    );
    ws.notes.put(dot.id, 'x'.repeat(7990), 'edit');
    expect(() => lessons.keep(dot.spaceId, page.id, RULE)).toThrow('is full');
  });

  it('is not looked for when the Dot is paused, over its budget or could not remember it', async () => {
    const page = corrected();
    const why = () =>
      lessons
        .suggest(dot.spaceId, page.id)
        .catch((error: Error) => error.message);
    settings.paused = true;
    expect(await why()).toContain('is paused');
    settings = { paused: false, memoryAllowed: false };
    expect(await why()).toContain('Turn them on in Settings → General first.');
    settings.memoryAllowed = true;
    const own = {
      name: dot.name,
      instructions: dot.instructions,
      researchAllowed: dot.researchAllowed,
    };
    ws.updateDot(dot.id, { ...own, memoryAllowed: false });
    expect(await why()).toContain(
      'Turn them on in its settings, under Memory, first.',
    );
    ws.updateDot(dot.id, { ...own, memoryAllowed: true });
    ws.usage.setBudget(dot.id, 1);
    ws.usage.record(dot.id, used(5, 5));
    expect(await why()).toContain('token budget');
    expect(requests).toEqual([]);
  });
});

describe('through the app', () => {
  const start = () => {
    const store = new Store(':memory:');
    const platform = new Platform(store, ws, {
      apiKey: 'fixture',
      model: 'custom-model',
      baseUrl: 'https://unused.invalid/v1',
      voiceName: 'marin',
    });
    const config = { mode: 'live' as const, baseUrl: 'https://unused.invalid' };
    const app = createApp({
      store,
      runner: new Runner(store, config),
      config,
      platform,
    });
    cleanups.push(async () => {
      await platform.stop();
      store.close();
    });
    return (path: string, body: unknown = {}) =>
      app.request(path, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
  };

  it('finds, tries and keeps a lesson with a model that has no tools', async () => {
    const post = start();
    const bodies: { tools?: unknown[] }[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body)));
      return completion({ role: 'assistant', content: RULE });
    });
    const page = corrected();
    by(dot.id, LONG, 'Older');
    const base = `/api/spaces/${dot.spaceId}/pages/${page.id}/lesson`;
    expect(await (await post(base)).json()).toMatchObject({ text: RULE });
    const { trials } = await (
      await post(`${base}/trials`, { lesson: RULE })
    ).json();
    expect(trials).toMatchObject([{ title: 'Older', after: RULE }]);
    expect(bodies).toHaveLength(2);
    for (const { tools } of bodies) expect(tools ?? []).toEqual([]);
    expect((await post(`${base}/keep`, { lesson: RULE })).status).toBe(200);
    expect(ws.notes.get(dot.id).text).toContain(RULE);

    expect((await post(`${base}/keep`, { lesson: ' ' })).status).toBe(400);
    expect((await post(`${base}x/keep`, { lesson: RULE })).status).toBe(404);
    const nowhere = `/api/spaces/${dot.spaceId}/pages/none/lesson`;
    expect((await post(nowhere)).status).toBe(404);
  });
});

describe('the sheet', () => {
  const text = (view: ReactTestRenderer) => JSON.stringify(view.toJSON());
  const show = async (lesson: Lesson, trials: unknown[] = []) => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('HTMLElement', class {});
    vi.stubGlobal('document', {
      activeElement: null,
      addEventListener() {},
      removeEventListener() {},
    });
    const sent: [string, unknown][] = [];
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
      const path = url.replace('/api/spaces/s/pages/p/lesson', '');
      sent.push([path, init.body ? JSON.parse(String(init.body)) : undefined]);
      return Response.json(path === '' ? lesson : { trials });
    });
    let view!: ReactTestRenderer;
    await act(async () => {
      view = create(
        <LessonSheet page={{ id: 'p', spaceId: 's' }} onClose={() => {}} />,
      );
    });
    cleanups.push(() => act(async () => view.unmount()));
    const press = (label: string) =>
      act(async () =>
        view.root
          .findAllByType('button')
          .find(({ children }) => children.includes(label))!
          .props.onClick(),
      );
    const write = (value: string) =>
      act(async () =>
        view.root.findByType('textarea').props.onChange({ target: { value } }),
      );
    return { view, sent, press, write };
  };
  const found: Lesson = { dotName: 'Scout', text: RULE, changedLines: 2 };

  it('shows the proof beside the old text, and keeps the words of the owner', async () => {
    const { view, sent, press, write } = await show(found, [
      { pageId: 'y', title: 'Notes', before: 'Fonts', after: 'Fonts' },
      { pageId: 'x', title: 'Older', before: 'Hello\nPrice', after: 'Price' },
    ]);
    expect(text(view)).toContain('You changed 2 lines of what Scout wrote');
    await press('Try it on older pages');
    expect(sent.at(-1)).toEqual(['/trials', { lesson: RULE }]);
    expect(text(view)).toContain('nothing would change');
    // The page that would change is the proof, so it is open.
    const [proof, ...others] = view.root.findAllByType('details');
    expect(proof!.props.open).toBe(true);
    expect(others).toEqual([]);
    expect(proof!.findByType('summary').children.slice(1).join('')).toBe(
      ' 1 line would change',
    );
    // Another rule needs another proof.
    await write('Offers: one page.');
    expect(text(view)).not.toContain('would change');
    await press('Keep it');
    expect(sent.at(-1)).toEqual(['/keep', { lesson: 'Offers: one page.' }]);
    expect(text(view)).toContain('Kept.');
  });

  it('leaves room for a rule when none was found, and says when there is no older page', async () => {
    const { view, press, write } = await show({ ...found, text: null });
    expect(text(view)).toContain('You can write a rule yourself');
    await write(RULE);
    await press('Try it on older pages');
    expect(text(view)).toContain('no other page to try it on yet');
  });
});
