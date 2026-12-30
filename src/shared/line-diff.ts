// Compares two texts line by line, for "you would have changed 2 lines" and the side-by-side view.

export interface DiffRow {
  /** The line in the first text; absent when only the second has it. */
  left?: string;
  right?: string;
  same: boolean;
}

/** Above this many comparisons the middle of the texts is shown as changed instead of compared. */
const MAX_CELLS = 4_000_000;

const lines = (text: string) =>
  text
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.trimEnd())
    .filter((line) => line.trim());

/** Pairs the lines of two texts. Blank lines and spaces at the end of a line do not count. */
export function diffLines(first: string, second: string): DiffRow[] {
  const a = lines(first);
  const b = lines(second);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (
    end < a.length - start &&
    end < b.length - start &&
    a[a.length - 1 - end] === b[b.length - 1 - end]
  )
    end++;
  const same = (line: string): DiffRow => ({
    left: line,
    right: line,
    same: true,
  });
  return [
    ...a.slice(0, start).map(same),
    ...middle(a.slice(start, a.length - end), b.slice(start, b.length - end)),
    ...a.slice(a.length - end).map(same),
  ];
}

function middle(a: string[], b: string[]): DiffRow[] {
  const rows: DiffRow[] = [];
  /** Lines that differ in one place are shown next to each other. */
  const pair = (left: string[], right: string[]) => {
    for (let i = 0; i < Math.max(left.length, right.length); i++)
      rows.push({
        ...(i < left.length ? { left: left[i] } : {}),
        ...(i < right.length ? { right: right[i] } : {}),
        same: false,
      });
  };
  const width = b.length + 1;
  if (a.length * b.length > MAX_CELLS) {
    pair(a, b);
    return rows;
  }
  // The longest common run of lines, from the end.
  const best = new Uint32Array((a.length + 1) * width);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      best[i * width + j] =
        a[i] === b[j]
          ? best[(i + 1) * width + j + 1]! + 1
          : Math.max(best[(i + 1) * width + j]!, best[i * width + j + 1]!);
  let i = 0;
  let j = 0;
  let left: string[] = [];
  let right: string[] = [];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      pair(left, right);
      left = [];
      right = [];
      rows.push({ left: a[i]!, right: b[j]!, same: true });
      i++;
      j++;
    } else if (
      j >= b.length ||
      (i < a.length && best[(i + 1) * width + j]! >= best[i * width + j + 1]!)
    )
      left.push(a[i++]!);
    else right.push(b[j++]!);
  }
  pair(left, right);
  return rows;
}

/** How many lines differ between two texts. */
export const changedLines = (first: string, second: string): number =>
  diffLines(first, second).filter((row) => !row.same).length;
