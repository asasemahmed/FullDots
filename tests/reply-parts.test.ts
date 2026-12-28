// What a Dot draws inside a reply: how its block is read, and the text that stands for it elsewhere.
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  drawingText,
  replyAsMarkdown,
} from '../src/shared/reply-parts/as-text.js';
import {
  isDrawing,
  numberIn,
  readDrawing,
} from '../src/shared/reply-parts/parts.js';
import { drawingPrompt } from '../src/shared/reply-parts/prompt.js';

const FENCE = '```';
const block = (code: string) => `${FENCE}openui-lang\n${code}\n${FENCE}`;
const only = (code: string) => {
  const { parts } = readDrawing(code);
  expect(parts).toHaveLength(1);
  return parts[0]!;
};

/** Blocks that models wrote, by the release that drew them first. Old chats hold them: they stay readable. */
const folder = new URL('./fixtures/drawn-replies/', import.meta.url);
const samples = readdirSync(folder).flatMap(
  (name) =>
    JSON.parse(readFileSync(new URL(name, folder), 'utf8')) as {
      wrote: string;
      reads: string;
    }[],
);

describe('a block', () => {
  it('is read by the places of its values', () => {
    expect(
      only(
        'root = Compare(["Price"], [Option("Basic", ["4 €"]), Option("Plus", [9.50], "Faster")], "Plus")',
      ),
    ).toEqual({
      kind: 'compare',
      criteria: ['Price'],
      options: [
        { name: 'Basic', note: '', values: ['4 €'], best: false },
        { name: 'Plus', note: 'Faster', values: ['9.50'], best: true },
      ],
    });
    expect(
      only(
        'root = BarChart(["Jan", "Feb"], [Series("Sales", [1200, -3.5])], "€", "Year")',
      ),
    ).toEqual({
      kind: 'bars',
      title: 'Year',
      unit: '€',
      labels: ['Jan', 'Feb'],
      series: [
        {
          name: 'Sales',
          points: [
            { value: 1200, text: '1200' },
            { value: -3.5, text: '-3.5' },
          ],
        },
      ],
    });
  });

  it('may give names to its lines, in any order', () => {
    const drawing = readDrawing(
      'root = Stack([facts, chart])\nchart = LineChart(days, [Series("A", [1, 2])])\ndays = ["Mo", "Tu"]\nfacts = Figures([one])\none = Figure("Open", 3)',
    );
    expect(drawing.open).toBe(false);
    expect(drawing.parts).toMatchObject([
      { kind: 'figures', items: [{ label: 'Open', value: '3' }] },
      { kind: 'line', labels: ['Mo', 'Tu'] },
    ]);
  });

  it.each([
    [
      'names for the values',
      'root = Table(rows=[["a", 1]], columns=["A", "B"])',
    ],
    ['braces', 'root = Table({"columns": ["A", "B"], "rows": [["a", 1]]})'],
    ['no root', 'Table(["A", "B"], [["a", 1]])'],
    ['small letters', 'root = table(["A", "B"], [["a", 1]])'],
    [
      'line breaks and commas',
      'root = Table(\n  ["A", "B",],\n  [\n    ["a", 1],\n  ],\n)',
    ],
    ['rows as records', 'root = Table(["A", "B"], [{b: 1, a: "a"}])'],
    ['a forgotten bracket', 'root = Table(["A", "B"], [["a", 1])'],
  ])('is read with %s', (_, code) => {
    expect(only(code)).toEqual({
      kind: 'table',
      title: '',
      columns: ['A', 'B'],
      rows: [['a', '1']],
    });
  });

  it('keeps quotes and line breaks that a private name brought in', () => {
    expect(
      only(
        'root = Table(["Who"], [["Ana "Nour" Lee"], ["27" screen"], ["Two\nlines"]])',
      ),
    ).toMatchObject({
      rows: [['Ana "Nour" Lee'], ['27" screen'], ['Two lines']],
    });
  });

  it('gets empty cells where a row is short, and columns where it is long', () => {
    expect(
      only('root = Table(["A", "B"], [["a"], ["b", 1, 2]])'),
    ).toMatchObject({
      columns: ['A', 'B', ''],
      rows: [
        ['a', '', ''],
        ['b', '1', '2'],
      ],
    });
    expect(
      only('root = LineChart(["Mo", "Tu"], [Series("A", [1,,3])])'),
    ).toMatchObject({
      labels: ['Mo', 'Tu', ''],
      series: [{ points: [{ value: 1 }, { value: null }, { value: 3 }] }],
    });
  });

  it('keeps what stands in the wrong place', () => {
    expect(
      only('root = Table(["Who", "Amount"], [Row("Nour", amount: 900)])'),
    ).toMatchObject({ rows: [['Nour', '900']] });
    // The lists around the values were forgotten.
    expect(
      only('root = BarChart(["A", "B"], [Series("X", 1, 2)])'),
    ).toMatchObject({ series: [{ points: [{ value: 1 }, { value: 2 }] }] });
    expect(
      only('root = Compare(["A", "B"], [Option("X", "1", "2", "new")])'),
    ).toMatchObject({ options: [{ values: ['1', '2'], note: 'new' }] });
    const under = (code: string) =>
      readDrawing(code).parts.map((part) =>
        part.kind === 'words' ? part.text : part.kind,
      );
    expect(under('root = Table(["A"], [["a"]]), "Total 3")')).toEqual([
      'table',
      '"Total 3")',
    ]);
    // Values that the part does not know.
    expect(
      under('root = Table(["A"], [["a"]], "Prices", "Source: a site", true)'),
    ).toEqual(['table', 'Source: a site']);
    expect(
      under('root = Table(columns: ["A"], rows: [["a"]], caption: "May")'),
    ).toEqual(['table', 'May']);
    expect(
      under('root = Compare(["A"], [Option("X", [1])], "Wait for the sale")'),
    ).toEqual(['compare', 'Wait for the sale']);
    expect(
      only('root = Figures([Figure("Open", 3, "two late", "up")])'),
    ).toMatchObject({ items: [{ note: 'two late, up' }] });
    // An address is no name for a value.
    expect(
      only(
        'root = Figures([Figure("Site", https://example.com), Figure("Open", 3)])',
      ),
    ).toMatchObject({
      items: [{ value: 'https://example.com' }, { value: '3' }],
    });
  });

  it('marks one choice as the best', () => {
    const best = (code: string) => {
      const part = only(code);
      return part.kind === 'compare' && part.options.map(({ best }) => best);
    };
    expect(
      best('root = Compare(["A"], [Option("X", [1]), Option("X", [2])], "x")'),
    ).toEqual([true, false]);
    expect(
      best(
        'root = Compare(["A"], [one, two], two)\none = Option("X", [1])\ntwo = Option("Y", [2])',
      ),
    ).toEqual([false, true]);
  });

  it('never draws two units as one, or a number that was cut off', () => {
    const chart = (values: string, unit = '') =>
      only(
        `root = BarChart(["A", "B"], [Series("X", [${values}])], "${unit}")`,
      );
    expect(chart('"12 %", "30 %"')).toMatchObject({
      unit: '%',
      series: [{ points: [{ value: 12 }, { value: 30 }] }],
    });
    const none = { series: [{ points: [{ value: null }, { value: null }] }] };
    expect(chart('"$5", "€5"')).toMatchObject(none);
    expect(chart('"$5", "$6"', '€')).toMatchObject(none);
    // Euros next to a number of orders.
    expect(chart('"4 €", 40')).toMatchObject(none);
    expect(chart('"4 €", 40', '€')).toMatchObject({ unit: '€' });
    // More digits than a number can hold.
    expect(chart('12345678901234567890, 1')).toMatchObject({
      series: [{ points: [{ value: null }, { value: 1 }] }],
    });
    expect(
      only('root = BarChart(["A", "B"], [Series("X", [1, "4,200'),
    ).toMatchObject({
      series: [{ points: [{ value: 1 }, { value: null, text: '4,200' }] }],
    });
  });

  it('that says nothing we know keeps its words', () => {
    expect(readDrawing('root = PieChart(["A", "B"], [3, 4])').parts).toEqual([
      { kind: 'words', text: 'A, B, 3, 4' },
    ]);
    // The end of the block was forgotten, and the reply went on.
    expect(
      readDrawing(
        'root = Table(["A"], [["a"]])\n\nThat is all, I think (for now).',
      ).parts,
    ).toMatchObject([
      { kind: 'table' },
      { kind: 'words', text: 'That is all, I think (for now).' },
    ]);
  });

  it('cannot hang or break the page', () => {
    for (const code of [
      'root = root',
      'a = Stack([b])\nb = Stack([a])',
      `a0 = Table(["x"], [["y"]])\n${Array.from({ length: 40 }, (_, at) => `a${at + 1} = Stack([a${at}, a${at}])`).join('\n')}`,
      `root = ${'['.repeat(50_000)}`,
      `root = ${'Stack('.repeat(20_000)}`,
      `root = Table(["${'"'.repeat(50_000)}`,
      '"',
      '\\',
      ')]},;=',
      'constructor("a")',
      'root = Table({"__proto__": ["a"]}, 3)',
    ]) {
      const start = performance.now();
      readDrawing(code);
      expect(performance.now() - start).toBeLessThan(2000);
    }
  });
});

it('takes a number only when there is no doubt', () => {
  expect(
    [
      '4,200 €',
      '$1,234.50',
      '12 %',
      '−3',
      '0.125',
      '٤٢٠',
      '1 200',
      "1'200",
      '€ 4',
      '-$5',
    ].map(numberIn),
  ).toEqual([4200, 1234.5, 12, -3, 0.125, 420, 1200, 1200, 4, -5]);
  // A thousand or one, a million or one and a half, a price or a date?
  expect(
    [
      '1.200 €',
      '1.5M',
      '1,5',
      '0,125',
      '12345,678',
      "5'11",
      '3 4',
      '2026-01-05',
      '4 GB',
      '',
      '-',
    ].filter((text) => numberIn(text) !== null),
  ).toEqual([]);
});

describe('the text for a drawing', () => {
  it('says the same as the drawing', () => {
    expect(
      drawingText(
        'root = Compare(["Price", "Disk"], [Option("Basic", ["4 €", "a|b"]), Option("Plus", ["9 €", 200], "Faster")], "Plus")',
      ),
    ).toBe(
      [
        '|  | Basic | Plus (recommended) |',
        '| --- | --- | --- |',
        '| Price | 4 € | 9 € |',
        '| Disk | a\\|b | 200 |',
        '',
        '- **Plus:** Faster',
      ].join('\n'),
    );
    expect(
      drawingText(
        'root = LineChart(["Jan"], [Series("Sales", [4200])], "€", "Year")',
      ),
    ).toBe('**Year (€)**\n\n|  | Sales |\n| --- | --- |\n| Jan | 4200 |');
    expect(drawingText('root = Figures([Figure("Open", 3, "two late")])')).toBe(
      '- **Open:** 3 (two late)',
    );
  });

  it('stands where the drawing was', () => {
    const drawing = block('root = Table(["A"], [["a"]])');
    const text = '| A |\n| --- |\n| a |';
    expect(replyAsMarkdown(`Before:\n${drawing}\nAfter.`)).toBe(
      `Before:\n\n${text}\n\nAfter.`,
    );
    expect(
      replyAsMarkdown(`- One\n\n  ${drawing.replaceAll('\n', '\n  ')}`),
    ).toBe(`- One\n\n  ${text.replaceAll('\n', '\n  ')}`);
    expect(replyAsMarkdown(`Before.\n\n${drawing}\n\nAfter.`)).toBe(
      `Before.\n\n${text}\n\nAfter.`,
    );
    // Three signs inside a line begin nothing.
    expect(replyAsMarkdown(`${FENCE}js x${FENCE}\n\n${drawing}`)).toBe(
      `${FENCE}js x${FENCE}\n\n${text}`,
    );
    // Cut off: the end of the block never came.
    expect(replyAsMarkdown(drawing.slice(0, -4))).toBe(text);
  });

  it('leaves everything else as it is', () => {
    for (const reply of [
      'Plain **text**  \n\n',
      `${FENCE}js\nlet openui;\n${FENCE}\n\n`,
      // Four spaces make it code on the screen, too.
      `Text\n\n    ${FENCE}openui-lang\n    root = Table(["A"], [["a"]])\n    ${FENCE}`,
      // Shown as an example, in a longer fence.
      `${FENCE}${block('root = Table(["A"], [["a"]])').replace('openui-lang', 'md\n```openui-lang')}\n${FENCE}${FENCE}`,
    ])
      expect(replyAsMarkdown(reply)).toBe(reply);
  });
});

describe('what models wrote', () => {
  it('is drawn whole', () => {
    expect(samples.length).toBeGreaterThan(10);
    for (const { wrote: sample, reads } of samples) {
      const { parts, open } = readDrawing(
        sample.split('\n').slice(1, -1).join('\n'),
      );
      expect(open, sample).toBe(false);
      expect(parts, sample).toHaveLength(1);
      expect(parts[0]!.kind, sample).not.toBe('words');
      expect(replyAsMarkdown(sample)).toBe(reads);
    }
  });

  it('is readable wherever it is cut off, and never shows how it is written', () => {
    for (const { wrote: sample } of samples) {
      const start = sample.indexOf('\n') + 1;
      const firstText = sample.indexOf('"') + 2;
      for (let end = start; end < sample.length; end++) {
        const text = replyAsMarkdown(sample.slice(0, end));
        expect(text).not.toMatch(/openui|root\s*=|(Table|Compare|Chart)\(/);
        if (end > firstText) expect(text).not.toBe('');
      }
    }
  });
});

it('the instructions name every part, and their example can be drawn', () => {
  for (const part of [
    'Table',
    'Compare',
    'Figures',
    'BarChart',
    'LineChart',
    'Choices',
    'Form',
  ])
    expect(drawingPrompt).toContain(`\n- ${part}(`);
  const [, language, code] =
    /```([\w-]+)\n([\s\S]*?)\n```/.exec(drawingPrompt) ?? [];
  expect(isDrawing(language!)).toBe(true);
  expect(only(code!)).toMatchObject({
    kind: 'compare',
    options: [{ name: 'Basic' }, { name: 'Plus', best: true }],
  });
  // They go with every turn of a chat.
  expect(drawingPrompt.length).toBeLessThan(2600);
});
