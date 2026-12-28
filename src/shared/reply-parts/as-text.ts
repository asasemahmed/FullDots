// A reply without its drawings: every block becomes Markdown that says the same. For everything that shows
// or uses a reply elsewhere: copy, read aloud, export, search, Slack and Telegram, the inbox, a page.
import {
  chartTable,
  isDrawing,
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

/** The Markdown of a reply with a text in place of every drawing. Without one it stays as it is. */
export function replyAsMarkdown(reply: string): string {
  if (!/openui/i.test(reply)) return reply;
  const lines: string[] = [];
  let drawn = false;
  let list = false;
  /** An empty line stands behind a drawing already. */
  let apart = false;
  let fence: { mark: string; before: string; drawing?: string[] } | undefined;
  const put = (before: string, drawing: readonly string[]) => {
    drawn = true;
    const text = drawingText(drawing.join('\n'));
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
    const inside = line.replace(/^[ \t>]+/, '');
    const { mark, before, drawing } = fence;
    const ends =
      inside.startsWith(mark) &&
      !inside.slice(mark.length).replaceAll(mark[0]!, '').trim();
    if (ends) fence = undefined;
    if (!drawing) lines.push(line);
    else if (ends) put(before, drawing);
    else drawing.push(inside);
  }
  // A reply that was cut off.
  if (fence?.drawing) put(fence.before, fence.drawing);
  const text = lines.join('\n');
  return drawn ? text.trimEnd() : text;
}
