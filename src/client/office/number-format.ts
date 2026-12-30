// A number of a workbook as its cell shows it. A file keeps only the number: that 0.19 is a share, 1.5
// a day and a half and 45292 a date is in the format of the cell.
const DAY_MS = 86_400_000;

/** The formats a file names only by number. The money ones depend on the country and say no currency. */
const BUILT_IN: Record<number, string> = {
  1: '0',
  2: '0.00',
  3: '#,##0',
  4: '#,##0.00',
  5: '#,##0',
  6: '#,##0',
  7: '#,##0.00',
  8: '#,##0.00',
  9: '0%',
  10: '0.00%',
  14: 'yyyy-mm-dd',
  15: 'yyyy-mm-dd',
  16: 'yyyy-mm-dd',
  17: 'yyyy-mm-dd',
  18: 'h:mm',
  19: 'h:mm:ss',
  20: 'h:mm',
  21: 'h:mm:ss',
  22: 'yyyy-mm-dd h:mm',
  37: '#,##0',
  38: '#,##0',
  39: '#,##0.00',
  40: '#,##0.00',
  41: '#,##0',
  42: '#,##0',
  43: '#,##0.00',
  44: '#,##0.00',
  45: 'mm:ss',
  46: '[h]:mm:ss',
  47: 'mm:ss',
};

/** A format without what is written as it stands: "quoted" text, \x, [Red] and the like. */
const bare = (code: string) =>
  code.replace(/"[^"]*"|\\.|[_*].|\[(?!h+\]|m+\]|s+\])[^\]]*\]/gi, '');

const two = (value: number) => String(value).padStart(2, '0');

/** Excel works with 15 digits, so 19.989999999999998 is 19.99. */
const exact = (value: number) => Number(value.toPrecision(15));

/** Hours, minutes and seconds counted on past a day: 1.5 days are 36:00. */
function elapsedText(days: number, code: string): string {
  const total = Math.round(Math.abs(days) * 86_400);
  const sign = days < 0 && total ? '-' : '';
  const seconds = /s/i.test(code) ? `:${two(total % 60)}` : '';
  if (!/h/i.test(code))
    return /m/i.test(code)
      ? `${sign}${Math.floor(total / 60)}${seconds}`
      : `${sign}${total}`;
  const minutes = seconds
    ? Math.floor(total / 60)
    : Math.round(Math.abs(days) * 1440);
  return `${sign}${Math.floor(minutes / 60)}:${two(minutes % 60)}${seconds}`;
}

/** Days since 1900 as a date, written the same way whatever the file chose. */
export function dateText(serial: number, code = 'yyyy-mm-dd h:mm'): string {
  const date = new Date(Math.round((serial - 25_569) * DAY_MS));
  if (Number.isNaN(date.getTime())) return String(serial);
  const [day, clock] = date.toISOString().split('T') as [string, string];
  const time = clock.slice(0, /s/i.test(code) ? 8 : 5);
  if (!/[hs]/i.test(code)) return day;
  return /[yd]/i.test(code) ? `${day} ${time}` : time;
}

/** A number in the pattern of one part of a format: "#,##0.00", "0%" or "[$€-407] 0". */
function patternText(value: number, part: string): string {
  const pieces = [
    ...part.matchAll(
      /"([^"]*)"|\\(.)|[_*].|\[\$([^\]-]*)[^\]]*\]|\[[^\]]*\]|(General)|([0#?][0#?,]*(?:\.[0#?]*)?,*|\.[0#?]+)|([^])/gi,
    ),
  ];
  const patterns = pieces.filter(([, , , , , digits]) => digits);
  // Fractions, exponents and numbers such as 030-123: the plain number says it as well.
  if (patterns.length > 1 || /[0#?]\s*(\/|E[+-])/i.test(bare(part)))
    return String(exact(value));
  return pieces
    .map(([, quoted, escaped, currency, general, digits, other]) => {
      if (general) return String(exact(value));
      if (!digits) return quoted ?? escaped ?? currency ?? other ?? '';
      const thousands = /,*$/.exec(digits)![0].length;
      const [whole = '', decimals = ''] = digits.replace(/,+$/, '').split('.');
      const percent = bare(part).split('%').length - 1;
      const shown = exact(value * 100 ** percent) / 1000 ** thousands;
      const text = shown.toLocaleString('en-US', {
        minimumIntegerDigits: Math.max(1, whole.replace(/[^0]/g, '').length),
        minimumFractionDigits: decimals.replace(/[^0]/g, '').length,
        maximumFractionDigits: decimals.length,
        useGrouping: whole.includes(','),
      });
      // "#" and "?" leave a zero out, as in the "-" of an empty amount.
      return !digits.includes('0') && !/[1-9]/.test(text) ? '' : text;
    })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Writes a number in the format with this id, or with this code. */
export function formatNumber(
  value: number,
  id: number,
  custom?: string,
  from1904 = false,
): string {
  const code = custom ?? BUILT_IN[id] ?? 'General';
  // Parts for numbers above zero, below zero and zero itself; ";" in quotes is text.
  const parts = code.match(/(?:"[^"]*"|\\.|[^;"\\])+|(?<=;)(?=;|$)/g) ?? [code];
  const marks = bare(parts[0]!);
  if (!/general/i.test(marks) && /[ymdhs]/i.test(marks)) {
    const dayless = !/[yd]/i.test(marks) && /[hs]/i.test(marks);
    if (/\[/.test(marks) || (dayless && !/h/i.test(marks)))
      return elapsedText(value, marks);
    return dateText(value + (from1904 && !dayless ? 1462 : 0), marks);
  }
  const below = value < 0 && parts.length > 1;
  const part = below
    ? parts[1]!
    : value === 0
      ? (parts[2] ?? parts[0]!)
      : parts[0]!;
  const text = patternText(Math.abs(value), part);
  // Where a file shows a loss only in red, the minus says it.
  return value < 0 && /[1-9]/.test(text) && !(below && /[-(]/.test(text))
    ? `-${text}`
    : text;
}
