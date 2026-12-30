// How numbers stand in a drawing.

/** As many digits as were written, without the noise behind them. */
const plain = new Intl.NumberFormat(undefined, {
  maximumSignificantDigits: 15,
});

/** 42 with € is "42 €", with $ "$42", with % "42%". A long unit stands in the title instead. */
export function withUnit(value: number, unit: string): string {
  const text = plain.format(value);
  if (!unit || isLongUnit(unit)) return text;
  if (/^[$£¥₹₩₪]$/.test(unit))
    return `${value < 0 ? '-' : ''}${unit}${plain.format(Math.abs(value))}`;
  // The space keeps both on one line.
  return /^[%‰°]/.test(unit) ? text + unit : `${text}\xa0${unit}`;
}
export const isLongUnit = (unit: string) => unit.length > 4;

/** Digits as people write them: 4,500.50 and 4.500,50 and 4 500. NaN when it can be read in two ways. */
function sizeOf(digits: string): number {
  // One point and three digits: a thousand times more in one language than in another.
  if (/^[1-9]\d{0,2}\.\d{3}$/.test(digits)) return NaN;
  const plain = /^\d{1,3}(\.\d{3})+(,\d+)?$/.test(digits)
    ? digits.replaceAll('.', '').replace(',', '.')
    : /^(0,\d+|\d+,(\d{1,2}|\d{4,}))$/.test(digits)
      ? digits.replace(',', '.')
      : digits.replace(/(?<=\d)[,\s٬'’](?=\d{3}(?!\d))/g, '');
  return Number(plain);
}
const NUMBER_CELL =
  /^([+-]?)([^\p{L}\d+-]{0,3})([+-]?)(\d(?:[\d.,\s٬'’]*\d)?)([^\d]{0,14})$/u;
/** The number a cell of a table is sorted by, and what stands around it: 40 and GB of "40 GB". */
function cellNumber(text: string) {
  const [, before, sign, minus, digits, unit] =
    NUMBER_CELL.exec(text.replaceAll('−', '-')) ?? [];
  if (!digits) return undefined;
  const size = sizeOf(digits);
  return {
    value: before === '-' || minus === '-' ? -size : size,
    // 1 week and 2 weeks are the same unit.
    unit: `${sign!.trim()} ${unit!.trim().replace(/s$/, '')}`,
  };
}
/** A column of numbers, perhaps with a short unit: it stands on the right. */
export const isNumberColumn = (cells: readonly string[]) =>
  cells.some((text) => /\d/.test(text)) &&
  cells.every(
    (text) =>
      !text ||
      /^[–—-]$/.test(text) ||
      /^[^\p{L}\d]{0,3}[\d.,\s]*\d[^\d]{0,4}$/u.test(text),
  );

/** Whether the order of these cells is clear. */
export const canBeSorted = (cells: readonly string[]) =>
  !cells.some((text) => Number.isNaN(cellNumber(text)?.value));

const words = new Intl.Collator(undefined, { numeric: true });
/** The places of the rows in order. Cells that say nothing are last either way. */
export function sortedRows(cells: readonly string[], down: boolean): number[] {
  const numbers = cells.map(cellNumber);
  const empty = (at: number) => /^[\s–—-]*$/.test(cells[at]!);
  const filled = cells.map((_, at) => at).filter((at) => !empty(at));
  // 500 MB and 2 GB cannot be compared by their numbers.
  const asNumbers =
    filled.every((at) => numbers[at]) &&
    new Set(filled.map((at) => numbers[at]!.unit)).size < 2;
  const way = down ? -1 : 1;
  return cells
    .map((_, at) => at)
    .sort((a, b) => {
      if (empty(a) || empty(b)) return +empty(a) - +empty(b);
      return (
        way *
        (asNumbers
          ? numbers[a]!.value - numbers[b]!.value
          : words.compare(cells[a]!, cells[b]!))
      );
    });
}

/** Round marks for an axis from the smallest to the largest value, about four of them. */
export function axisMarks(values: readonly number[]): number[] {
  const most = Math.max(...values);
  const least = Math.min(...values);
  // A line of small changes far from zero would look flat with zero in view.
  const from = least >= 0 && least <= most / 2 ? 0 : least;
  const to = most <= 0 && most >= least / 2 ? 0 : most;
  const span = to - from || Math.abs(to) || 1;
  if (!Number.isFinite(span)) return [];
  const rough = span / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step =
    [1, 2, 2.5, 5, 10].find((size) => size * power >= rough)! * power;
  const first = Math.floor(from / step);
  const last = Math.max(Math.ceil(to / step), first + 1);
  return Array.from({ length: last - first + 1 }, (_, at) =>
    Number(((first + at) * step).toPrecision(12)),
  );
}
