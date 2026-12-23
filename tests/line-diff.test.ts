import { expect, it } from 'vitest';
import { changedLines, diffLines } from '../src/shared/line-diff.js';

it('pairs the lines that differ and ignores blank lines and line endings', () => {
  const rows = diffLines(
    'Hi Daniel,\r\n\r\nThe plan is done.\nBest\n',
    'Hi Daniel,\nThe plan is finished.\n\nNext: the draft.\nBest',
  );
  expect(rows).toEqual([
    { left: 'Hi Daniel,', right: 'Hi Daniel,', same: true },
    { left: 'The plan is done.', right: 'The plan is finished.', same: false },
    { right: 'Next: the draft.', same: false },
    { left: 'Best', right: 'Best', same: true },
  ]);
});

it('counts nothing for the same text and everything for an empty one', () => {
  expect(changedLines('a\nb', 'a\nb')).toBe(0);
  expect(changedLines('', 'a\nb')).toBe(2);
  expect(changedLines('a\nb\nc', '')).toBe(3);
});

it('finds a line that moved over others', () => {
  expect(changedLines('one\ntwo\nthree', 'two\nthree\none')).toBe(2);
});

it('stays quick on very long texts that share nothing', () => {
  const long = (word: string) =>
    Array.from({ length: 5000 }, (_, i) => `${word} ${i}`).join('\n');
  expect(changedLines(long('a'), long('b'))).toBe(5000);
});
