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

it.each([
  ['style.css', '.chat-transcript'],
  ['chat-activity.css', '.chat-activity-steps'],
])(
  'holds the labels for screen readers inside what scrolls: %s %s',
  (file, box) => {
    // They are `position: absolute`. A box that scrolls but is not positioned lets them out, and they
    // stretch the page around it: empty space below the chat, longer with every message.
    const css = readFileSync(`src/client/${file}`, 'utf8');
    const rule = css.split(`\n${box} {\n`)[1]!.split('}')[0];
    expect(rule).toContain('overflow: auto;');
    expect(rule).toContain('position: relative;');
  },
);
