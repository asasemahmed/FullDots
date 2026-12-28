// @vitest-environment node
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clientFiles } from '../src/server/client-files';

describe('The built web client', () => {
  let root: string;
  beforeAll(() => {
    // A folder named "assets" above the client must not make its files look unchanging.
    root = path.join(
      mkdtempSync(path.join(tmpdir(), 'fulldots-client-')),
      'assets',
      'client',
    );
    mkdirSync(path.join(root, 'assets'), { recursive: true });
    writeFileSync(path.join(root, 'index.html'), '<title>FullDots</title>');
    writeFileSync(path.join(root, 'theme-init.js'), 'theme()');
    writeFileSync(path.join(root, 'assets', 'index-Ab1.js'), 'app()');
  });
  afterAll(() =>
    rmSync(path.dirname(path.dirname(root)), { recursive: true, force: true }),
  );
  const get = (address: string) => clientFiles(root).request(address);

  it.each(['/', '/index.html', '/a/page/of/the/app', '/theme-init.js'])(
    'makes the browser ask again for %s, so an update shows at once',
    async (address) => {
      const response = await get(address);
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-cache');
    },
  );

  it('lets the browser keep files whose name changes with their contents', async () => {
    const response = await get('/assets/index-Ab1.js');
    expect(await response.text()).toBe('app()');
    expect(response.headers.get('cache-control')).toContain('immutable');
  });

  it('never keeps the page that stands in for a missing file', async () => {
    const response = await get('/assets/index-Old.js');
    expect(await response.text()).toContain('FullDots');
    expect(response.headers.get('cache-control')).toBe('no-cache');
  });
});
