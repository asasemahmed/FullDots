// An Excel workbook as plain rows of text, one table per sheet.
import { CSV_ROW_LIMIT, padRows, type ParsedCsv } from '../csv';
import { formatNumber } from './number-format';
import { attr, kid, kids, readLinks, readXml } from './xml';
import { openZip } from './zip';

/** Columns shown at most: one stray cell in column XFD would otherwise make 16,384 of them. */
const COLUMN_LIMIT = 200;

export interface Sheet extends ParsedCsv {
  name: string;
}

/** "AB12" is column 27, counted from 0. */
export function columnOf(ref: string): number {
  let column = 0;
  for (const letter of /^[A-Z]*/.exec(ref)![0])
    column = column * 26 + letter.charCodeAt(0) - 64;
  return column - 1;
}

/** The text of a shared or inline string, without the reading aids of East Asian text. */
const textOf = (element: Element | undefined): string =>
  [...(element?.children ?? [])]
    .map((child) =>
      child.localName === 't'
        ? (child.textContent ?? '')
        : child.localName === 'r'
          ? textOf(child)
          : '',
    )
    .join('');

export async function readWorkbook(
  bytes: Uint8Array<ArrayBuffer>,
): Promise<Sheet[]> {
  const read = openZip(bytes);
  const [book, links, strings, styles] = await Promise.all([
    readXml(read, 'xl/workbook.xml'),
    readLinks(read, 'xl', 'workbook.xml'),
    readXml(read, 'xl/sharedStrings.xml'),
    readXml(read, 'xl/styles.xml'),
  ]);
  if (!book) throw new Error('This is not an Excel workbook.');
  const shared = kids(strings, 'si').map(textOf);
  const formats = new Map(
    kids(kid(styles, 'numFmts'), 'numFmt').map((format) => [
      Number(attr(format, 'numFmtId')),
      attr(format, 'formatCode'),
    ]),
  );
  const styleFormats = kids(kid(styles, 'cellXfs'), 'xf').map((style) =>
    Number(attr(style, 'numFmtId') ?? 0),
  );
  const from1904 = ['1', 'true'].includes(
    attr(kid(book, 'workbookPr'), 'date1904') ?? '',
  );
  const cellText = (cell: Element): string => {
    const value = kid(cell, 'v')?.textContent ?? '';
    switch (attr(cell, 't')) {
      case 's':
        return shared[Number(value)] ?? '';
      case 'inlineStr':
        return textOf(kid(cell, 'is'));
      case 'b':
        return value === '1' ? 'TRUE' : 'FALSE';
      case 'str':
      case 'e':
        return value;
      default: {
        const number = Number(value);
        if (!value || !Number.isFinite(number)) return value;
        const format = styleFormats[Number(attr(cell, 's') ?? 0)] ?? 0;
        return formatNumber(number, format, formats.get(format), from1904);
      }
    }
  };
  return Promise.all(
    kids(kid(book, 'sheets'), 'sheet').map(async (sheet) => {
      const id = [...sheet.attributes].find(
        (item) => item.localName === 'id' && item.prefix,
      )?.value;
      const root = await readXml(read, links.get(id ?? '') ?? '');
      const all = kids(kid(root, 'sheetData'), 'row');
      const rows = all.slice(0, CSV_ROW_LIMIT).map((row) => {
        const line: string[] = [];
        kids(row, 'c').forEach((cell, index) => {
          const ref = attr(cell, 'r');
          const column = ref ? columnOf(ref) : index;
          if (column < COLUMN_LIMIT) line[column] = cellText(cell);
        });
        return Array.from(line, (text) => text ?? '');
      });
      return {
        name: attr(sheet, 'name') ?? 'Sheet',
        rows: padRows(rows),
        omitted: Math.max(0, all.length - CSV_ROW_LIMIT),
      };
    }),
  );
}
