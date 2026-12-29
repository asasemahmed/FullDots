// @vitest-environment node
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url));

const layout = JSON.parse(
  read('desktop/assets/installer/dmg-window.json').toString(),
) as { width: number; height: number };

// Finder takes the size of the picture from its pixels and its dpi. With a wrong one, the way no
// longer ends at the folder.
it.each([
  ['dmg.png', 1],
  ['dmg@2x.png', 2],
  ['dmg-signed.png', 1],
  ['dmg-signed@2x.png', 2],
])('draws %s for the window of the .dmg', (name, scale) => {
  const png = read(`desktop/assets/installer/${name}`);
  expect(png.readUInt32BE(16)).toBe(layout.width * scale);
  expect(png.readUInt32BE(20)).toBeGreaterThanOrEqual(layout.height * scale);
  const dpi = png.indexOf('pHYs') + 4;
  expect(dpi).toBeGreaterThan(4);
  expect(Math.round(png.readUInt32BE(dpi) * 0.0254)).toBe(72 * scale);
  expect(Math.round(png.readUInt32BE(dpi + 4) * 0.0254)).toBe(72 * scale);
});

it('asks for every Apple secret that the build needs', () => {
  const workflow = read('.github/workflows/release-desktop.yml').toString();
  const step = workflow.slice(
    workflow.indexOf('- name: Apple signing certificate'),
    workflow.indexOf('- name: Make the installers'),
  );
  const named = /for name in ([A-Z_ ]+); do/.exec(step)?.[1].split(' ');
  const given = [...step.matchAll(/\$\{\{ secrets\.([A-Z_]+) \}\}/g)];
  expect(given.map((match) => match[1])).toEqual(named);
  const config = read('desktop/forge.config.mts').toString();
  const needed = [...config.matchAll(/apple\('([A-Z_]+)'\)/g)];
  expect(needed).toHaveLength(3);
  for (const match of needed) expect(named).toContain(match[1]);
});
