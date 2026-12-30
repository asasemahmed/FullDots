// Draws what the Windows installers show: the animation of Setup.exe (the boot screen's own
// loader) and the pictures of the .msi wizard.
//
//   npm run installer-art        # in desktop/, after `npm ci` in the repository root
//
// The results are committed (assets/installer), so a build never needs to run this. Run it again
// only when the loader or the mark changes. It needs Python with Pillow, which writes the GIF.
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createServer } from 'vite';

const desktop = path.resolve(import.meta.dirname, '..');
const root = path.resolve(desktop, '..');
const out = path.join(desktop, 'assets', 'installer');
const frames = mkdtempSync(path.join(tmpdir(), 'fulldots-setup-'));
mkdirSync(out, { recursive: true });
const { chromium } = createRequire(path.join(root, 'package.json'))(
  'playwright',
);

const server = await createServer({
  root: desktop,
  configFile: path.join(desktop, 'vite.renderer.config.mts'),
  server: { port: 4397, host: '127.0.0.1' },
  logLevel: 'error',
});
await server.listen();
// The Edge every Windows PC has, so there is no browser to download.
const browser = await chromium.launch({ channel: 'msedge' });
try {
  // ---- Setup.exe: one loop of the first start scene -------------------------------------------
  const FRAMES = 48;
  const LOOP_MS = 3200; // One breath of the Dot (penguin/engine.ts), so the loop has no seam.
  const page = await browser.newPage({
    viewport: { width: 460, height: 340 },
  });
  // The page's clock is ours: a time in the first minute picks the first scene, and frames are
  // exact whatever this machine is doing.
  await page.clock.install({ time: 0 });
  await page.goto('http://127.0.0.1:4397/?theme=dark');
  await page.waitForSelector('.loader-dot > g');
  await page.evaluate(() => {
    document.querySelector('.loader-title').textContent = 'Installing FullDots';
    document.querySelector('.loader-detail').textContent =
      'It opens by itself in a moment';
  });
  for (let index = 0; index < FRAMES; index += 1) {
    await page.clock.runFor(Math.round(LOOP_MS / FRAMES));
    await page.evaluate((part) => {
      for (const animation of document.getAnimations()) {
        animation.pause();
        const { duration, iterations } = animation.effect.getTiming();
        // Everything that repeats goes round once per loop; the text is already in place.
        animation.currentTime = iterations === 1 ? 5000 : duration * part;
      }
    }, index / FRAMES);
    await page.screenshot({
      path: path.join(frames, `${String(index).padStart(3, '0')}.png`),
    });
  }
  execFileSync(
    process.platform === 'win32' ? 'python' : 'python3',
    [
      '-c',
      `import sys, glob
from PIL import Image
files = sorted(glob.glob(sys.argv[1] + '/*.png'))
images = [Image.open(f).convert('RGB') for f in files]
palette = images[0].quantize(255, method=Image.Quantize.MEDIANCUT)
images = [i.quantize(palette=palette, dither=Image.Dither.NONE) for i in images]
images[0].save(sys.argv[2], save_all=True, append_images=images[1:], duration=int(sys.argv[3]), loop=0, optimize=True)`,
      frames,
      path.join(out, 'setup.gif'),
      String(Math.round(LOOP_MS / FRAMES / 10) * 10),
    ],
    { stdio: 'inherit' },
  );

  // ---- The .msi wizard: Windows Installer writes black text on the light part of both ----------
  const mark = readFileSync(
    path.join(root, 'docs', 'brand', 'fulldots-mark.svg'),
  ).toString('base64');
  const image = (size) =>
    `<img width="${size}" height="${size}" src="data:image/svg+xml;base64,${mark}">`;
  for (const [name, width, height, body] of [
    [
      'wizard-side.jpg',
      493,
      312,
      `<div style="width:164px;height:312px;background:#0e0e0e;display:grid;place-items:center">${image(104)}</div>`,
    ],
    [
      'wizard-top.jpg',
      493,
      58,
      `<div style="position:absolute;right:12px;top:9px">${image(40)}</div>`,
    ],
  ]) {
    const picture = await browser.newPage({ viewport: { width, height } });
    await picture.setContent(
      `<body style="margin:0;background:#fff">${body}</body>`,
    );
    await picture.screenshot({
      path: path.join(out, name),
      type: 'jpeg',
      quality: 95,
    });
  }
} finally {
  await browser.close();
  await server.close();
  rmSync(frames, { recursive: true, force: true });
}
