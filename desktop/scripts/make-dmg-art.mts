// Draws the picture behind the icons in the window of the macOS .dmg, with the penguins of the app.
//
//   npm --prefix desktop run dmg-art      # after `npm ci` in the repository root
//
// The results are committed (assets/installer), so a build never needs to run this. Finder draws the
// two icons and their names itself, at the places in assets/installer/dmg-window.json. It writes the
// names in black, also in dark mode, so the picture has to stay light behind them.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { crc32 } from 'node:zlib';
import { chromium } from 'playwright';
import { DOT_PALETTES } from '../../src/client/dot-palettes';
import {
  penguinMarkup,
  restPose,
  viewBox,
  type PenguinLook,
} from '../../src/client/penguin/engine';

const root = path.resolve(import.meta.dirname, '..', '..');
const out = path.join(root, 'desktop', 'assets', 'installer');
const layout = JSON.parse(
  readFileSync(path.join(out, 'dmg-window.json'), 'utf8'),
) as Record<'app' | 'applications', { x: number; y: number }> & {
  width: number;
  height: number;
};
const { app, applications, width } = layout;
// A little taller than the window: Finder cuts what is too much, and leaves white what is missing.
// How much it shows depends on the title bar, so the last lines hold nothing but snow.
const height = layout.height + 10;

const INK = '#1f2430';
const QUIET = '#565d6e';
const TRAIL = '#4b58cf';

/** The way from the app to the folder, in dots. It leaves in a hop and arrives nearly level. */
function trail() {
  const from = { x: app.x + 80, y: app.y + 6 };
  const to = { x: applications.x - 100, y: applications.y + 4 };
  const at = (t: number) => {
    const u = 1 - t;
    const along = (a: number, b: number, c: number, d: number) =>
      u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
    return {
      x: along(from.x, from.x + 34, to.x - 52, to.x),
      y: along(from.y, from.y - 58, to.y - 44, to.y),
    };
  };
  const count = 11;
  const dots = Array.from({ length: count }, (_, i) => {
    const { x, y } = at((i / count) * 0.98);
    return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3"/>`;
  });
  const near = at(0.94);
  const turn = (Math.atan2(to.y - near.y, to.x - near.x) * 180) / Math.PI;
  return `<g fill="${TRAIL}">${dots.join('')}</g><path d="M-10 -9L0 0L-10 9" transform="translate(${to.x + 2} ${to.y}) rotate(${turn.toFixed(1)})" fill="none" stroke="${TRAIL}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
}

const looks: PenguinLook[] = [
  { palette: DOT_PALETTES.mint, species: 'adelie', gear: 'headphones' },
  { palette: DOT_PALETTES.coral, species: 'rockhopper', gear: 'glasses' },
  { palette: DOT_PALETTES.amber, species: 'chick', gear: 'scarf' },
  { palette: DOT_PALETTES.lilac, species: 'macaroni', gear: 'beanie' },
];
const SIZE = 60;
/** The Dots stand in the snow and watch the way. */
const watchers = (left: number) =>
  looks
    .map((look, i) => {
      const x = left + i * 52;
      const y = 326 + (i % 2) * 7;
      const middle = (app.x + applications.x) / 2;
      const gaze = Math.max(-1, Math.min(1, (middle - x) / 160));
      const pose = { ...restPose('idle'), gx: gaze, gy: -0.9 };
      return `<svg x="${x - SIZE / 2}" y="${y}" width="${SIZE}" height="${SIZE}" viewBox="${viewBox('mascot')}" overflow="visible">${penguinMarkup(look, pose, 'mascot', { id: `dot${i}` })}</svg>`;
    })
    .join('');

/** Only while the app is not signed: what macOS says next, and the way past it. */
const help = `<g font-size="13" fill="${QUIET}"><text x="40" y="341" font-weight="600" fill="${INK}">macOS does not open it the first time</text><text x="40" y="361">Click Done. Then open System Settings, Privacy &amp; Security,</text><text x="40" y="380">scroll down and choose Open Anyway.</text></g>`;

const picture = (signed: boolean) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="Geist">
<rect width="${width}" height="${height}" fill="#e9eff7"/>
<path d="M0 316C120 294 240 324 380 312S580 292 ${width} 308V${height}H0Z" fill="#fff"/>
<rect x="${applications.x - 80}" y="${applications.y - 76}" width="160" height="184" rx="24" fill="#fff" fill-opacity=".72" stroke="#aebad0" stroke-width="1.5" stroke-dasharray="6 6"/>
<text x="${width / 2}" y="64" text-anchor="middle" font-size="24" font-weight="500" letter-spacing="-.3" fill="${INK}">Drag FullDots into Applications</text>
${trail()}${watchers(signed ? width / 2 - 78 : 440)}${signed ? '' : help}</svg>`;

/** Finder sizes a picture by its dpi, and a screenshot names none. */
function withDpi(png: Buffer, dpi: number) {
  const perMetre = Math.round(dpi / 0.0254);
  const chunk = Buffer.alloc(21);
  chunk.writeUInt32BE(9, 0);
  chunk.write('pHYs', 4, 'latin1');
  chunk.writeUInt32BE(perMetre, 8);
  chunk.writeUInt32BE(perMetre, 12);
  chunk.writeUInt8(1, 16);
  chunk.writeUInt32BE(crc32(chunk.subarray(4, 17)), 17);
  // Right after the header, which is always the first 33 bytes.
  return Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]);
}

const font = readFileSync(
  path.join(
    root,
    'node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2',
  ),
).toString('base64');
const browser = await chromium.launch();
try {
  for (const scale of [1, 2]) {
    const page = await browser.newPage({
      viewport: { width, height },
      deviceScaleFactor: scale,
    });
    for (const signed of [false, true]) {
      await page.setContent(
        `<style>@font-face{font-family:Geist;src:url(data:font/woff2;base64,${font});font-weight:100 900}body{margin:0}svg{display:block}</style>${picture(signed)}`,
      );
      await page.evaluate(() => document.fonts.ready);
      // Finder takes the file ending in @2x for sharp screens.
      const name = `dmg${signed ? '-signed' : ''}${scale === 2 ? '@2x' : ''}.png`;
      writeFileSync(
        path.join(out, name),
        withDpi(await page.screenshot(), 72 * scale),
      );
    }
    await page.close();
  }
} finally {
  await browser.close();
}
