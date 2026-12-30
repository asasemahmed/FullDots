// A reply without its drawings: every block becomes Markdown that says the same. For everything that shows
// or uses a reply elsewhere: copy, read aloud, export, search, Slack and Telegram, the inbox, a page.
import {
  BEGINS,
  chartTable,
  isDrawing,
  isQuestion,
  readDrawing,
  type ReplyPart,
  type TablePart,
} from './parts.js';

const row = (cells: readonly string[]) =>
  `| ${cells.map((text) => text.replaceAll('|', '\\|')).join(' | ')} |`;

function tableText({ title, columns, rows }: Omit<TablePart, 'kind'>): string {
  const lines = [row(columns), row(columns.map(() => '---')), ...rows.map(row)];
  return [title && `**${title}**`, lines.join('\n')]
    .filter(Boolean)
    .join('\n\n');
}

export function partText(part: ReplyPart): string {
  switch (part.kind) {
    case 'words':
      return part.text;
    case 'table':
      return tableText(part);
    case 'figures':
      return part.items
        .map(({ label, value, note }) =>
          ['-', label && `**${label}:**`, value, note && `(${note})`]
            .filter(Boolean)
            .join(' '),
        )
        .join('\n');
    case 'compare': {
      const { criteria, options } = part;
      return [
        tableText({
          title: '',
          columns: [
            '',
            ...options.map(({ name, best }) =>
              best ? `${name} (recommended)` : name,
            ),
          ],
          rows: criteria.map((criterion, at) => [
            criterion,
            ...options.map(({ values }) => values[at]!),
          ]),
        }),
        options
          .flatMap(({ name, note }) => (note ? [`- **${name}:** ${note}`] : []))
          .join('\n'),
      ]
        .filter(Boolean)
        .join('\n\n');
    }
    case 'choices':
      return [
        part.question,
        part.options
          .map(
            ({ label, note }, at) =>
              `${at + 1}. ${label}${note && ` (${note})`}`,
          )
          .join('\n'),
      ]
        .filter(Boolean)
        .join('\n\n');
    case 'form':
      return [
        part.title && `**${part.title}**`,
        part.fields
          .map(
            ({ label, options, value }) =>
              `- ${label}${options.length ? ` (${options.join(', ')})` : ''}${value && `: ${value}`}`,
          )
          .join('\n'),
      ]
        .filter(Boolean)
        .join('\n\n');
    default:
      return tableText(chartTable(part));
  }
}

/** What a block says, as Markdown. */
export const drawingText = (code: string): string =>
  readDrawing(code).parts.map(partText).filter(Boolean).join('\n\n');

const FENCE =
  /^([ \t>]*(?:(?:[-*+]|\d+[.)])[ \t]+)?)(`{3,}(?=[^`]*$)|~{3,})[ \t]*([^\s`]*)/;
const LIST = /^[ \t>]*(?:[-*+]|\d+[.)])[ \t]/;

/** What a line says without the marks of a quote or a list around it. */
const inner = (line: string) => line.replace(/^[ \t>]+/, '');
const closes = (line: string, mark: string) =>
  inner(line).startsWith(mark) &&
  !inner(line).slice(mark.length).replaceAll(mark[0]!, '').trim();

/** Puts the frame around a drawing that a model wrote without one. */
export function framed(reply: string): string {
  if (!/^root\s*=/m.test(reply)) return reply;
  /** The marks of the frame around this line, and whether it is ours. */
  let mark: string | undefined;
  let bare = false;
  const lines = reply.split('\n').flatMap((line) => {
    if (bare) {
      // The end of the frame can be there without its beginning.
      const ends = closes(line, '```');
      if (!ends && line.trim()) return [line];
      bare = false;
      return ends ? [line] : ['```', line];
    }
    if (mark) {
      if (closes(line, mark)) mark = undefined;
      return [line];
    }
    mark = FENCE.exec(line)?.[2];
    bare = !mark && BEGINS.test(line);
    return bare ? ['```openui-lang', line] : [line];
  });
  return [...lines, ...(bare ? ['```'] : [])].join('\n');
}

/** The Markdown of a reply with a text in place of every drawing. Without one it stays as it is. */
export const replyAsMarkdown = (reply: string) => withTexts(reply, drawingText);

/** The code of the last drawing that asks the owner something. One in a quote only shows what others asked. */
export function lastQuestion(reply: string): string | undefined {
  let last: string | undefined;
  withTexts(reply, (code, before) => {
    if (!before.includes('>') && readDrawing(code).parts.some(isQuestion))
      last = code;
    return '';
  });
  return last;
}

function withTexts(
  written: string,
  textFor: (code: string, before: string) => string,
): string {
  const reply = framed(written);
  if (!/openui/i.test(reply)) return reply;
  const lines: string[] = [];
  let drawn = false;
  let list = false;
  /** An empty line stands behind a drawing already. */
  let apart = false;
  let fence: { mark: string; before: string; drawing?: string[] } | undefined;
  const put = (before: string, drawing: readonly string[]) => {
    drawn = true;
    const text = textFor(drawing.join('\n'), before);
    if (!text) return;
    const next = before.replace(/[^\s>]/g, ' ');
    // A table needs an empty line in front of it.
    if (before === next && lines.at(-1)?.replace(/[\s>]/g, ''))
      lines.push(next.trimEnd());
    lines.push(
      ...text.split('\n').map((line, at) => (at ? next : before) + line),
      next.trimEnd(),
    );
    apart = true;
  };
  for (const line of reply.split('\n')) {
    if (!fence) {
      const [, before = '', mark, language = ''] = FENCE.exec(line) ?? [];
      if (LIST.test(line)) list = true;
      else if (/^[^\s>]/.test(line)) list = false;
      // So far from the edge it is code, unless it belongs to a list.
      if (mark && (list || !/ {4}|\t/.test(before)))
        fence = {
          mark,
          before,
          ...(isDrawing(language) ? { drawing: [] } : {}),
        };
      if (!fence?.drawing && !(apart && !line.replace(/[\s>]/g, '')))
        lines.push(line);
      apart = false;
      continue;
    }
    const { mark, before, drawing } = fence;
    const ends = closes(line, mark);
    if (ends) fence = undefined;
    if (!drawing) lines.push(line);
    else if (ends) put(before, drawing);
    else drawing.push(inner(line));
  }
  // A reply that was cut off.
  if (fence?.drawing) put(fence.before, fence.drawing);
  const text = lines.join('\n');
  return drawn ? text.trimEnd() : text;
}
