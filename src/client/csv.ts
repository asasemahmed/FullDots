/** Rows shown at most, so a huge file cannot freeze the page. */
export const CSV_ROW_LIMIT = 5000;

export interface ParsedCsv {
  rows: string[][];
  /** Rows in the file beyond the limit that are not in `rows`. */
  omitted: number;
}

/** Pads rows to the widest one, so a table lines up. */
export function padRows(rows: string[][]): string[][] {
  const width = rows.reduce((most, line) => Math.max(most, line.length), 0);
  return rows.map((line) =>
    line.length < width
      ? [...line, ...Array<string>(width - line.length).fill('')]
      : line,
  );
}

/** Many European programs separate columns with a semicolon; the first line tells. */
export function delimiterOf(text: string): ',' | ';' {
  const [line = ''] = text.split('\n', 1);
  return line.split(';').length > line.split(',').length ? ';' : ',';
}

/**
 * The number in a cell the way people write one: 1,234.50, 19%, -€5 or (5) for a loss. NaN for
 * anything else, also for "1,5", where the comma does not separate thousands.
 */
export function numberOf(value: string): number {
  const text = value.replace(/[%\s\p{Sc}]/gu, '');
  const loss = /^\((.+)\)$/.exec(text);
  const digits = loss ? loss[1]! : text;
  const plain = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(digits)
    ? digits.replace(/,/g, '')
    : digits;
  return plain ? Number(plain) * (loss ? -1 : 1) : NaN;
}

/** Whether a column holds numbers, so it can line up on the right. */
export const isNumber = (value: string) =>
  Number.isFinite(numberOf(value)) ||
  (value.trim() !== '' &&
    Number.isFinite(Number(value.replace(/[,%$€£\s]/g, ''))));

/**
 * Reads comma- or tab-separated text (RFC 4180): quoted fields may hold the delimiter, line breaks
 * and doubled quotes. Rows are padded to the widest row so a table lines up.
 */
export function parseCsv(
  text: string,
  delimiter: ',' | ';' | '\t' = ',',
  limit = CSV_ROW_LIMIT,
): ParsedCsv {
  const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  let counted = 0;
  const endRow = () => {
    row.push(field);
    field = '';
    // A line break at the very end of the file does not start another row.
    if (row.length > 1 || row[0] !== '') {
      counted++;
      if (rows.length < limit) rows.push(row);
    }
    row = [];
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i]!;
    if (quoted) {
      if (char === '"') {
        if (source[i + 1] === '"') {
          field += '"';
          i++;
        } else quoted = false;
      } else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      endRow();
    } else field += char;
  }
  if (field !== '' || row.length) endRow();
  return { rows: padRows(rows), omitted: counted - rows.length };
}

/** Sorts body rows by one column: numbers as numbers when every value is one, otherwise as text. */
export function sortRows(
  rows: readonly string[][],
  column: number,
  direction: 'asc' | 'desc',
): string[][] {
  const values = rows.map((line) => line[column] ?? '');
  const numeric = values.every((value) => Number.isFinite(numberOf(value)));
  const factor = direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = a[column] ?? '';
    const right = b[column] ?? '';
    return (
      factor *
      (numeric
        ? numberOf(left) - numberOf(right)
        : left.localeCompare(right, undefined, { numeric: true }))
    );
  });
}
