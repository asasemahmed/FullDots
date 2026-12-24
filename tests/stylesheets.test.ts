// Mistakes that a stylesheet accepts without a word.
import { globSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const KEYWORDS = ['auto', 'inherit', 'initial', 'revert', 'span', 'unset'];

it('gives no grid area the name of a CSS keyword', () => {
  // `grid-area: inherit` asks for the value of the parent, so the element lands in some free cell.
  const wrong = globSync('src/client/**/*.css').flatMap((path) =>
    [...readFileSync(path, 'utf8').matchAll(/grid-template-areas:([^;]+);/g)]
      .flatMap(([, areas]) => areas!.match(/[\w-]+/g) ?? [])
      .filter((name) => KEYWORDS.includes(name))
      .map((name) => `${path}: ${name}`),
  );
  expect(wrong).toEqual([]);
});
