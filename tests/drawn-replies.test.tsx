// Tables and charts in a reply: on the screen, for the model, and everywhere a reply is used as text.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Message } from '@ag-ui/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatTranscript } from '../src/client/ChatTranscript';
import { Markdown } from '../src/client/Markdown';
import { spokenText } from '../src/client/message-actions/read-aloud';
import {
  axisMarks,
  canBeSorted,
  isNumberColumn,
  sortedRows,
  withUnit,
} from '../src/client/reply-parts/numbers';
import { ReplyState } from '../src/client/reply-parts/ReplyDrawing';
import { createApp } from '../src/server/app.js';
import { chatPreview } from '../src/server/chat-preview.js';
import {
  exportConversationJson,
  exportConversationMarkdown,
} from '../src/server/conversation-export.js';
import { mayDraw, SPOKEN } from '../src/server/drawn-replies.js';
import { currentTurnText } from '../src/server/headless.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { visibleMessageText } from '../src/server/search.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { replyAsMarkdown } from '../src/shared/reply-parts/as-text.js';
import type { Dot } from '../src/shared/types.js';
import { voiceReceiptMessagePrefix } from '../src/shared/voice-receipt.js';
import { completion } from './fixtures/model-stream.js';

const cleanups: (() => void | Promise<void>)[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const FENCE = '```';
const block = (code: string) => `${FENCE}openui-lang\n${code}\n${FENCE}`;
const TABLE = block(
  'root = Table(["Client", "Amount"], [["Nour", "900 €"], ["Baker", "1,350 €"], ["Atlas", "12,000 €"], ["Lina", ""]], "Open")',
);
const COMPARE = block(
  'root = Compare(["Price"], [Option("Basic", ["4 €"]), Option("Plus", ["9 €"], "Faster")], "Plus")',
);
const LINE = block(
  'root = LineChart(["Jan", "Feb"], [Series("Sales", [4200, 7200])], "€", "Year")',
);

const show = (content: string, state: 'writing' | 'done' = 'done') => {
  let view!: ReactTestRenderer;
  act(() => {
    view = create(
      <ReplyState value={state}>
        <Markdown content={content} />
      </ReplyState>,
    );
  });
  cleanups.push(() => void act(() => view.unmount()));
  return view;
};
const textOf = (view: ReactTestRenderer, type: string) =>
  view.root
    .findAll(({ type: is }) => is === type)
    .map((node) =>
      node
        .findAll(({ children }) => children.every((c) => typeof c === 'string'))
        .flatMap(({ children }) => children)
        .join(''),
    );

describe('on the screen', () => {
  it('draws only the reply of a Dot', () => {
    const html = renderToStaticMarkup(
      <ChatTranscript
        messages={[
          { id: 'u', role: 'user', content: TABLE },
          { id: 'a', role: 'assistant', content: `Here.\n\n${COMPARE}` },
        ]}
        calls={[]}
      />,
    );
    const [mine, reply] = html.split('Here.');
    // The message of the owner is what they wrote.
    expect(mine).toContain('root = Table(');
    expect(mine).not.toContain('drawing');
    expect(reply).toContain('drawing-compare');
    expect(reply).toContain('Recommended');
    expect(reply).not.toContain('root =');
  });

  it('sorts a table by a column, and back', () => {
    const view = show(TABLE);
    const first = () => textOf(view, 'tr').slice(1);
    const amount = () =>
      view.root.find(({ props }) => props.title === 'Sort by Amount');
    expect(first()[0]).toContain('Nour');
    act(() => amount().props.onClick());
    expect(first().map((row) => /[A-Z][a-z]+/.exec(row)![0])).toEqual([
      'Nour',
      'Baker',
      'Atlas',
      'Lina',
    ]);
    act(() => amount().props.onClick());
    // By the numbers and not by their letters; what is empty stays last.
    expect(first().map((row) => /[A-Z][a-z]+/.exec(row)![0])).toEqual([
      'Atlas',
      'Baker',
      'Nour',
      'Lina',
    ]);
    act(() => amount().props.onClick());
    expect(first()[0]).toContain('Nour');
  });

  it('shows a line, its numbers on request, and the value at the pointer', () => {
    const view = show(LINE);
    const svg = view.root.findByType('svg' as never);
    expect(svg.props['aria-label']).toBe('Year');
    act(() =>
      svg.props.onPointerMove({
        clientX: 10,
        currentTarget: { getBoundingClientRect: () => ({ left: 0 }) },
      }),
    );
    expect(
      view.root.find(({ props }) => props.className === 'drawing-tip'),
    ).toBeTruthy();
    const numbers = view.root.find(
      ({ props }) => props.className === 'drawing-more',
    );
    act(() => numbers.props.onClick());
    expect(view.root.findAllByType('td' as never)).toHaveLength(4);
  });

  it('is never empty while the reply is being written, or when a part is unknown', () => {
    const inside = (content: string, state?: 'writing') =>
      JSON.stringify(show(content, state).toJSON());
    const cut = (reply: string, at: string) =>
      reply.slice(0, reply.indexOf(at) + at.length);
    expect(inside(cut(TABLE, 'openui-lang\n'), 'writing')).toContain(
      'Drawing…',
    );
    expect(inside(cut(LINE, '[4200'), 'writing')).toContain('Drawing a chart…');
    expect(inside(cut(TABLE, '"Baker"'), 'writing')).toContain('Baker');
    // The model stopped in the middle: what is there is drawn.
    expect(inside(cut(TABLE, '"Baker"'))).toContain('Baker');
    const unknown = inside(block('root = PieChart(["North"], [3])'));
    expect(unknown).toContain('Could not draw this part');
    expect(unknown).toContain('North');
  });

  it('shows a table when a chart has no numbers, or too many lines', () => {
    const chart = (series: string) =>
      show(block(`root = LineChart(["Jan", "Feb"], [${series}], "€")`));
    const lines = (count: number) =>
      Array.from({ length: count }, (_, at) => `Series("S${at}", [1, 2])`);
    expect(
      JSON.stringify(chart('Series("Sales", ["about 1.5M", "?"])').toJSON()),
    ).toContain('about 1.5M');
    expect(
      chart(lines(6).join()).root.findAllByType('svg' as never),
    ).toHaveLength(1);
    expect(
      chart(lines(7).join()).root.findAllByType('td' as never),
    ).toHaveLength(16);
  });

  it('does not flash as code while its first line arrives', () => {
    for (const start of ['openui', 'openui-lang', 'openui-lang\n']) {
      const view = JSON.stringify(show(FENCE + start, 'writing').toJSON());
      expect(view).toContain('Drawing…');
      expect(view).not.toContain('code');
    }
    // Two of the three signs that end it.
    expect(
      JSON.stringify(show(TABLE.slice(0, -1), 'writing').toJSON()),
    ).not.toContain('``');
    expect(
      JSON.stringify(show(`${FENCE}js\n`, 'writing').toJSON()),
    ).not.toContain('Drawing');
  });

  it('runs from the right for Arabic', () => {
    const view = show(
      block('root = Table(["العميل", "المبلغ"], [["نور", "900 €"]])'),
    );
    expect(view.root.findByType('figure' as never).props.dir).toBe('rtl');
  });
});

it('writes numbers with their unit, and picks round marks', () => {
  expect(withUnit(4.5, '%')).toBe('4.5%');
  expect(withUnit(-30, '$')).toBe('-$30');
  expect(withUnit(3, '€').replace(/\s/, ' ')).toBe('3 €');
  expect(withUnit(3, 'orders a day')).toBe('3');
  expect(axisMarks([0, 40])).toEqual([0, 10, 20, 30, 40]);
  expect(axisMarks([98, 101])).toEqual([98, 99, 100, 101]);
  expect(axisMarks([-20, 60])).toEqual([-20, 0, 20, 40, 60]);
  // Never a step of nothing.
  for (const values of [[0], [5, 5], [-3, -3], [1e-9, 2e-9], [1e15]]) {
    const marks = axisMarks(values);
    expect(marks.length).toBeGreaterThan(1);
    expect(marks.length).toBeLessThan(9);
    expect(marks[0]).toBeLessThanOrEqual(Math.min(...values));
    expect(marks.at(-1)).toBeGreaterThanOrEqual(Math.max(...values));
  }
  // Too large, or too close to each other, for an axis.
  expect(new Set(axisMarks([1e15, 1e15 + 1])).size).toBe(1);
  expect(axisMarks([1e308, -1e308])).toEqual([]);
  // What was written is what is shown.
  expect(
    [0.00012, 1.08345, 4200, 123456789.5].map((n) => withUnit(n, '')),
  ).toEqual(['0.00012', '1.08345', '4,200', '123,456,789.5']);
});

it('sorts by what the cells mean', () => {
  const sorted = (cells: string[], down = false) =>
    sortedRows(cells, down).map((at) => cells[at]);
  expect(sorted(['2026-02-01', '2026-01-20'])).toEqual([
    '2026-01-20',
    '2026-02-01',
  ]);
  expect(sorted(['+3 %', '−10 %', '5 %'])).toEqual(['−10 %', '+3 %', '5 %']);
  expect(sorted(['$3', '-$10', '$1,200'])).toEqual(['-$10', '$3', '$1,200']);
  // A cell that says nothing is last either way.
  const prices = ['900 €', '–', '12,000 €', '', '1,350 €'];
  expect(sorted(prices)).toEqual(['900 €', '1,350 €', '12,000 €', '–', '']);
  expect(sorted(prices, true)).toEqual([
    '12,000 €',
    '1,350 €',
    '900 €',
    '–',
    '',
  ]);
  // As people write numbers in other languages.
  expect(sorted(['4 300', '35 800', '900'])).toEqual([
    '900',
    '4 300',
    '35 800',
  ]);
  expect(sorted(['4.500,50 €', '900 €', '12,75 €'])).toEqual([
    '12,75 €',
    '900 €',
    '4.500,50 €',
  ]);
  expect(canBeSorted(['900 €', '1,350 €', '–', 'Nour'])).toBe(true);
  // A thousand or one?
  expect(canBeSorted(['900 €', '4.500 €'])).toBe(false);
  expect(sorted(['2 weeks', '1 week', '1.5 weeks'])).toEqual([
    '1 week',
    '1.5 weeks',
    '2 weeks',
  ]);
  // As text: by the numbers alone, 2 GB would be less than 10 MB.
  expect(isNumberColumn(['2 GB', '10 MB'])).toBe(true);
  expect(sorted(['2 GB', '10 MB'])).toEqual(['2 GB', '10 MB']);
});

describe('for the model', () => {
  const HOME = 'http://127.0.0.1:11434/v1';
  const may = (more: Partial<Parameters<typeof mayDraw>[0]> = {}) =>
    mayDraw({
      dot: { richReplies: null },
      model: { baseURL: 'https://api.example.com/v1', model: 'm' },
      forTeammate: false,
      messages: [{ id: 'u', role: 'user' }],
      ...more,
    });
  it('is offered only where the owner reads the reply in FullDots', () => {
    expect(may()).toBe(true);
    const after = (...sources: (string | undefined)[]) =>
      may({
        messages: sources.map((source, at) => ({
          id: String(at),
          role: 'user',
          ...(source ? { metadata: { source } } : {}),
        })),
      });
    expect(after('chat')).toBe(true);
    for (const source of ['task', 'trigger', 'channel']) {
      expect(after(undefined, source)).toBe(false);
      // Its answer goes back to where it began.
      expect(after(undefined, source, 'approval')).toBe(false);
    }
    for (const source of ['approval', 'question', 'delegation', 'relay'])
      expect(after('task', undefined, source)).toBe(true);
    expect(may({ forTeammate: true })).toBe(false);
    expect(
      may({ messages: [{ id: 'u', role: 'user', metadata: SPOKEN }] }),
    ).toBe(false);
    const receipt = `${voiceReceiptMessagePrefix}1`;
    expect(may({ messages: [{ id: receipt, role: 'user' }] })).toBe(false);
  });
  it('is off for a model on the own computer until the owner says otherwise', () => {
    const model = { baseURL: HOME, model: 'small' };
    expect(may({ model })).toBe(false);
    expect(may({ model, dot: { richReplies: true } })).toBe(true);
    expect(may({ dot: { richReplies: false } })).toBe(false);
    // Ollama passes these on to its own servers.
    expect(may({ model: { baseURL: HOME, model: 'big:cloud' } })).toBe(true);
  });

  it('gives the instructions, and earlier drawings as text without them', async () => {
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
    const sent: { role: string; content: unknown }[][] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (_url, init) => {
      sent.push(JSON.parse(String(init?.body)).messages);
      return completion({ role: 'assistant', content: COMPARE });
    });
    const research = { mode: 'sample' as const, baseUrl: '' };
    const app = createApp({
      store,
      runner: new Runner(store, research),
      config: research,
      platform,
    });
    const dot = workspace.dots()[0]!;
    workspace.bindThread('t', dot.id, 'Hosts');
    const turn = (metadata?: Record<string, unknown>) =>
      platform.turn(
        't',
        'Compare them.',
        new AbortController().signal,
        metadata,
      );
    const system = () => JSON.stringify(sent.at(-1)![0]);
    const earlier = () =>
      sent.at(-1)!.findLast(({ role }) => role === 'assistant')?.content;

    // Whoever asked for the turn on the server gets words.
    expect(await turn()).toBe(replyAsMarkdown(COMPARE));
    expect(system()).toContain('You can draw inside a reply');
    await turn();
    expect(earlier()).toBe(COMPARE);
    await turn({ source: 'channel' });
    expect(system()).not.toContain('You can draw inside a reply');
    expect(earlier()).toBe(replyAsMarkdown(COMPARE));

    const save = async (body: object) => {
      const response = await app.request(`/api/dots/${dot.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      return (await response.json()) as Dot;
    };
    expect(workspace.dot(dot.id)!.richReplies).toBeNull();
    expect((await save({ richReplies: false })).richReplies).toBe(false);
    // Another change leaves the choice alone.
    expect((await save({ showGuesses: false })).richReplies).toBe(false);
    await turn();
    expect(system()).not.toContain('You can draw inside a reply');
    expect((await save({ richReplies: null })).richReplies).toBeNull();
  });
});

describe('as text', () => {
  const reply = { id: 'a', role: 'assistant', content: `Here.\n\n${COMPARE}` };
  const messages = [reply] as Message[];
  const said = [
    '|  | Basic | Plus (recommended) |',
    '| --- | --- | --- |',
    '| Price | 4 € | 9 € |',
  ].join('\n');

  it('goes to the export, the search, the list of chats and the voice', () => {
    const input = {
      conversation: {
        id: 't',
        title: 'Hosts',
        dotId: 'dot',
        createdAt: 1,
        updatedAt: 1,
      },
      members: [{ id: 'dot', name: 'Scout' }],
      authors: {},
      messages,
    };
    expect(exportConversationMarkdown(input).markdown).toContain(said);
    expect(exportConversationMarkdown(input).markdown).not.toContain('openui');
    // The copy for machines keeps what the Dot wrote.
    expect(JSON.stringify(exportConversationJson(input).json)).toContain(
      'openui-lang',
    );
    expect(visibleMessageText(reply)).toContain(said);
    expect(chatPreview(messages)).toBe(
      'Here. Basic Plus (recommended) Price 4 € 9 € Plus: Faster',
    );
    expect(currentTurnText(messages)).toContain(said);
    expect(spokenText(replyAsMarkdown(reply.content))).toBe(
      'Here.\nBasic Plus (recommended)\nPrice 4 € 9 €\nPlus: Faster',
    );
  });

  it('is not made of a message of the owner', () => {
    expect(
      visibleMessageText({ id: 'u', role: 'user', content: COMPARE }),
    ).toContain('root = Compare(');
  });
});
