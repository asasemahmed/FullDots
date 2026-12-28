// The parts a Dot can draw inside a reply, from what its block says. A value that does not fit is made to
// fit: a short row gets empty cells. No text gets lost.
//
// Old chats hold blocks of old releases, and values go by position. So a part or a value is only ever
// added at the end, never renamed or moved.
import {
  isCall,
  isWritten,
  readBlock,
  type Call,
  type Value,
} from './read-block.js';

export interface TablePart {
  kind: 'table';
  title: string;
  columns: string[];
  /** As many cells in each as there are columns. */
  rows: string[][];
}
export interface ComparePart {
  kind: 'compare';
  criteria: string[];
  options: { name: string; note: string; values: string[]; best: boolean }[];
}
export interface FiguresPart {
  kind: 'figures';
  items: { label: string; value: string; note: string }[];
}
/** A value of a chart: null when it is no number, and as it was written. */
export interface Point {
  value: number | null;
  text: string;
}
export interface ChartPart {
  kind: 'bars' | 'line';
  title: string;
  unit: string;
  labels: string[];
  series: { name: string; points: Point[] }[];
}
/** One question that is answered with a click. */
export interface ChoicesPart {
  kind: 'choices';
  question: string;
  options: { label: string; note: string }[];
}
export interface FormField {
  label: string;
  kind: 'text' | 'long' | 'number' | 'date' | 'choice';
  /** Only for a choice. */
  options: string[];
  /** What the Dot suggests. */
  value: string;
}
/** A few facts that are asked for at once. */
export interface FormPart {
  kind: 'form';
  title: string;
  fields: FormField[];
}
/** Words that belong to no part we know. */
export interface WordsPart {
  kind: 'words';
  text: string;
}
export type ReplyPart =
  | TablePart
  | ComparePart
  | FiguresPart
  | ChartPart
  | WordsPart
  | ChoicesPart
  | FormPart;

export interface Drawing {
  parts: ReplyPart[];
  /** Something is still missing: the reply is being written, or it was cut off. */
  open: boolean;
  /** It ends in the middle of something. */
  cut: boolean;
}

/** A part that the owner answers. */
export const isQuestion = ({ kind }: ReplyPart) =>
  kind === 'choices' || kind === 'form';

/** The language after the fence that makes a block a drawing. */
export const isDrawing = (language: string) =>
  /^openui([-_]?lang)?$/i.test(language);

const clean = (text: string) => text.replace(/\s+/g, ' ').trim();

function textOf(value: Value | undefined): string {
  if (!value) return '';
  if (isWritten(value)) return clean(value.text);
  const inside = Array.isArray(value)
    ? value
    : [...value.args, ...value.named.values()];
  return inside.map(textOf).filter(Boolean).join(', ');
}
const listOf = (value: Value | undefined): Value[] =>
  Array.isArray(value) ? value : value ? [value] : [];
const written = (text: string): Value => ({ text, quoted: true });

/** The call that holds the values: also when all of them are in braces, as in Figure({label: "Open"}). */
function holderOf(call: Call, names: readonly string[]): Call {
  const [first] = call.args;
  return isCall(first) &&
    !first.name &&
    names.some((name) => first.named.has(name))
    ? first
    : call;
}
/** Reads the values of a call by their place or their name. A plain list counts as a call without a name. */
function fieldsOf(
  value: Value,
  names: readonly string[],
): (Value | undefined)[] {
  if (Array.isArray(value)) return value;
  if (!isCall(value)) return [value ?? undefined];
  const { named, args } = holderOf(value, names);
  return names.map((name, index) => named.get(name) ?? args[index]);
}
/** What it says beyond the values we know. */
function beyond(value: Value, names: readonly string[]): string[] {
  const { named, args } = isCall(value)
    ? holderOf(value, names)
    : { named: new Map<string, Value>(), args: listOf(value) };
  return [
    ...args.slice(names.length),
    ...[...named].flatMap(([name, item]) =>
      names.includes(name) ? [] : [item],
    ),
  ]
    .map(textOf)
    .filter((text) => text && !/^[✓✗]$/.test(text));
}

const filled = (cells: string[], width: number): string[] => [
  ...cells,
  ...Array<string>(Math.max(0, width - cells.length)).fill(''),
];
const widest = (rows: readonly (readonly unknown[])[], start: number) =>
  rows.reduce((most, row) => Math.max(most, row.length), start);

const DIGITS = /[٠-٩۰-۹]/g;

/**
 * The number a text stands for, when there is no doubt about it. 1.200 can be one or a thousand, and 1.5M
 * is not 1.5: null. A comma in front of three digits marks thousands, as models write it.
 */
export function numberIn(text: string): number | null {
  const plain = text
    .replace(DIGITS, (digit) => String(digit.charCodeAt(0) % 16))
    .replace(/(?<=\d)[\s٬'’](?=\d{3}(?!\d))/g, ',')
    .replace(/\s+(?!\d)|(?<!\d)\s+/g, '')
    .replace('٫', '.')
    .replace('−', '-')
    .replace(/^([+-])(\p{Sc})/u, '$2$1');
  const [, whole, part = ''] =
    /^\p{Sc}?([+-]?(?:\d+|[1-9]\d{0,2}(?:,\d{3})+))(\.\d+)?[%\p{Sc}]?$/u.exec(
      plain,
    ) ?? [];
  if (!whole || (part.length === 4 && !/^[+-]?0$/.test(whole))) return null;
  return Number(whole.replaceAll(',', '') + part);
}
function pointOf(value: Value | undefined): Point {
  const text = textOf(value);
  // Of a text that was cut off, some digits may be missing, and a longer number would be rounded.
  const exact = text.replace(/\D/g, '').replace(/^0+/, '').length <= 15;
  const number =
    value && isWritten(value) && !value.cut && exact
      ? value.quoted
        ? numberIn(text)
        : Number(text)
      : null;
  return { value: Number.isFinite(number) ? number : null, text };
}

/** Reads one part. What belongs to none of its values goes to `more`, which stands under it as words. */
type ReadPart = (call: Call, more: string[]) => ReplyPart | undefined;

const table: ReadPart = (call, more) => {
  const names = ['columns', 'rows', 'title'];
  const [columns, rows, title] = fieldsOf(call, names);
  more.push(...beyond(call, names));
  const heads = listOf(columns).map(textOf);
  const cells = listOf(rows).map((row) => {
    if (!isCall(row)) return listOf(row).map(textOf);
    // {name: "a", price: 1}, or some of them without their names.
    const named = new Map(row.named);
    const others = [...row.args];
    const known = heads.map((head) => {
      const key = head.toLowerCase();
      const value = named.has(key) ? named.get(key) : others.shift();
      named.delete(key);
      return textOf(value);
    });
    return [...known, ...[...others, ...named.values()].map(textOf)];
  });
  const width = widest(cells, heads.length);
  if (!width) return undefined;
  return {
    kind: 'table',
    title: textOf(title),
    columns: filled(heads, width),
    rows: cells.map((row) => filled(row, width)),
  };
};

const compare: ReadPart = (call, more) => {
  const names = ['criteria', 'options', 'best'];
  const [criteria, options, best] = fieldsOf(call, names);
  const heads = listOf(criteria).map(textOf);
  const read = listOf(options)
    .filter((option) => option)
    .map((option) => {
      const names = ['name', 'values', 'note'];
      const [name, values, note] = fieldsOf(option, names);
      // Option("Plus", "9 €", "200 GB", "Free for a year"): the list around the values was forgotten.
      const loose =
        isCall(option) && !option.named.size && isWritten(values)
          ? option.args.slice(1)
          : undefined;
      const end = heads.length || 1;
      return {
        name: textOf(name),
        values: (loose?.slice(0, end) ?? listOf(values)).map(textOf),
        note: loose
          ? textOf(loose.slice(end))
          : textOf([note ?? null, ...beyond(option, names).map(written)]),
      };
    });
  if (!read.length) return undefined;
  const width = widest(
    read.map(({ values }) => values),
    heads.length,
  );
  const wanted = textOf(
    isCall(best) ? fieldsOf(best, ['name'])[0] : best,
  ).toLowerCase();
  const chosen = wanted
    ? read.findIndex(({ name }) => name.toLowerCase() === wanted)
    : -1;
  // Not the name of an option, such as "Wait for the sale".
  if (chosen < 0) more.push(textOf(best));
  more.push(...beyond(call, names));
  return {
    kind: 'compare',
    criteria: filled(heads, width),
    options: read.map((option, at) => ({
      ...option,
      values: filled(option.values, width),
      best: at === chosen,
    })),
  };
};

const figures: ReadPart = (call, more) => {
  const [items] = fieldsOf(call, ['items']);
  // Also without the list around them.
  const all = isCall(items) ? call.args : listOf(items);
  if (all !== call.args) more.push(...beyond(call, ['items']));
  const read = all
    .filter((item) => item)
    .map((item) => {
      const names = ['label', 'value', 'note'];
      const [label, value, note] = fieldsOf(item, names);
      return {
        label: textOf(label),
        value: textOf(value),
        note: textOf([note ?? null, ...beyond(item, names).map(written)]),
      };
    })
    .filter(({ label, value }) => label || value);
  return read.length ? { kind: 'figures', items: read } : undefined;
};

const chart =
  (kind: ChartPart['kind']): ReadPart =>
  (call, more) => {
    const names = ['labels', 'series', 'unit', 'title'];
    const [labels, series, unit, title] = fieldsOf(call, names);
    more.push(...beyond(call, names));
    const given = listOf(series);
    // The numbers alone, without a name for them.
    const read = given.every((item) => !item || isWritten(item))
      ? given.length
        ? [{ name: '', points: given.map(pointOf) }]
        : []
      : given
          .filter((item) => item)
          .map((item) => {
            const [name, values] = fieldsOf(item, ['name', 'values']);
            // Series("A", 1, 2): the list around the numbers was forgotten.
            const loose = isCall(item) && !item.named.size && isWritten(values);
            const all = loose ? item.args.slice(1) : listOf(values);
            if (!loose) more.push(...beyond(item, ['name', 'values']));
            return { name: textOf(name), points: all.map(pointOf) };
          });
    if (!read.length) return undefined;
    // "12 %" has its unit with it. Amounts and percents, or numbers with and without a unit, do not belong
    // into one drawing: a table shows them as they are.
    const signs = new Set(
      read.flatMap(({ points }) =>
        points.flatMap(({ value, text }) =>
          value === null ? [] : [/[%\p{Sc}]/u.exec(text)?.[0] ?? ''],
        ),
      ),
    );
    const sameUnit = textOf(unit);
    if (sameUnit) signs.delete('');
    const [sign = ''] = signs;
    if (signs.size > 1 || (sameUnit && !sameUnit.includes(sign)))
      for (const { points } of read)
        for (const point of points) point.value = null;
    const heads = listOf(labels).map(textOf);
    const width = widest(
      read.map(({ points }) => points),
      heads.length,
    );
    return {
      kind,
      title: textOf(title),
      unit: sameUnit || sign,
      labels: filled(heads, width),
      series: read.map(({ name, points }) => ({
        name,
        points: Array.from(
          { length: width },
          (_, at) => points[at] ?? { value: null, text: '' },
        ),
      })),
    };
  };

/** The numbers of a chart as a table. */
export function chartTable({
  title,
  unit,
  labels,
  series,
}: ChartPart): TablePart {
  return {
    kind: 'table',
    title: unit && title ? `${title} (${unit})` : title || unit,
    columns: ['', ...series.map(({ name }) => name)],
    rows: labels.map((label, at) => [
      label,
      ...series.map(({ points }) => points[at]!.text),
    ]),
  };
}

/** A question and its answers, or a title and its fields. Either the question or the list can be forgotten. */
function questionOf(
  call: Call,
  names: readonly string[],
  more: string[],
): [string, Value[]] {
  const [first, list] = fieldsOf(call, names);
  // Choices(["Basic", "Plus"]), perhaps with the question behind it.
  if (Array.isArray(first)) return [textOf(list), first];
  if (isCall(first)) return ['', call.args];
  if (list && !Array.isArray(list) && !call.named.size)
    return [textOf(first), call.args.slice(1)];
  more.push(...beyond(call, names));
  return [textOf(first), listOf(list)];
}

const choices: ReadPart = (call, more) => {
  const [question, items] = questionOf(call, ['question', 'options'], more);
  const options = items.flatMap((item) => {
    const names = ['label', 'note'];
    const [label, note] = fieldsOf(item, names);
    return textOf(label)
      ? {
          label: textOf(label),
          note: textOf([note ?? null, ...beyond(item, names).map(written)]),
        }
      : [];
  });
  return options.length ? { kind: 'choices', question, options } : undefined;
};

const FIELD_KINDS = new Map<string, FormField['kind']>([
  ['long', 'long'],
  ['textarea', 'long'],
  ['number', 'number'],
  ['date', 'date'],
]);
/** Longer than this, a field cannot show what the owner is about to send. */
const SUGGESTED_MAX = 200;
const OPTION_MAX = 80;
/** What a field of one line shows for certain. */
const LINE = 30;
/** The length of a text on the screen: Chinese, Japanese and Korean letters are twice as wide. */
export const lengthOf = (text: string) =>
  text.length +
  (text.match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/gu)
    ?.length ?? 0);
const form: ReadPart = (call, more) => {
  const [title, items] = questionOf(call, ['title', 'fields'], more);
  const fits = (max: number) => (text: string) => {
    if (text.length > max) more.push(text);
    return text.length <= max;
  };
  const fields = items.flatMap((item): FormField[] => {
    const names = ['label', 'kind', 'options', 'value'];
    const [label, second, third, fourth] = fieldsOf(item, names);
    if (!textOf(label)) return [];
    more.push(...beyond(item, names));
    // Field("Plan", ["Basic", "Plus"]) and Field("Budget", "number", "500"): one of them was left out.
    const options = [second, third].find(Array.isArray) ?? [];
    const suggested = textOf(
      fourth ?? (third && isWritten(third) ? third : undefined),
    );
    const value = fits(SUGGESTED_MAX)(suggested) ? suggested : '';
    const listed = options.map(textOf).filter(Boolean).filter(fits(OPTION_MAX));
    if (listed.length)
      return [
        {
          label: textOf(label),
          kind: 'choice',
          options: listed,
          // A closed list shows about one line of what is chosen.
          value: listed.includes(value) && lengthOf(value) <= LINE ? value : '',
        },
      ];
    let kind =
      (second && isWritten(second)
        ? FIELD_KINDS.get(textOf(second).toLowerCase())
        : undefined) ?? 'text';
    // "Next Monday" is no date that a calendar can show.
    if (kind === 'date' && value && !/^\d{4}-\d\d-\d\d$/.test(value))
      kind = 'text';
    // One line would cut it off.
    if (lengthOf(value) > LINE) kind = 'long';
    return [{ label: textOf(label), kind, options: [], value }];
  });
  return fields.length ? { kind: 'form', title, fields } : undefined;
};

const PARTS: Record<string, ReadPart> = {
  table,
  compare,
  figures,
  barchart: chart('bars'),
  linechart: chart('line'),
  choices,
  form,
};
/** How a drawing begins. */
export const BEGINS =
  /^root\s*=\s*(?:Table|Compare|Figures|BarChart|LineChart|Choices|Form)\(/;
/** Parts that only stand inside another one. */
const INNER = ['option', 'figure', 'series', 'choice', 'field'];

function partsOf(value: Value): ReplyPart[] {
  if (!value) return [];
  if (isWritten(value)) {
    const text = clean(value.text);
    return text ? [{ kind: 'words', text }] : [];
  }
  if (Array.isArray(value)) return value.flatMap(partsOf);
  const name = value.name.toLowerCase();
  const more: string[] = [];
  const part = Object.hasOwn(PARTS, name)
    ? PARTS[name]!(value, more)
    : undefined;
  if (part)
    return [
      part,
      ...more.flatMap((text): ReplyPart[] =>
        text ? [{ kind: 'words', text }] : [],
      ),
    ];
  const inside = [...value.args, ...value.named.values()];
  // A frame around parts we know, such as Stack([…]).
  const parts = INNER.includes(name) ? [] : inside.flatMap(partsOf);
  if (parts.some(({ kind }) => kind !== 'words')) return parts;
  const text = textOf(value);
  return text ? [{ kind: 'words', text }] : [];
}

/** Never throws, whatever the block says. */
export function readDrawing(code: string): Drawing {
  // The first signs of its closing fence can arrive alone.
  const { values, ...state } = readBlock(code.replace(/\n[`~]{1,2}$/, ''));
  return { parts: values.flatMap(partsOf), ...state };
}
