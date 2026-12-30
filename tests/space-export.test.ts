import { afterEach, describe, expect, it, vi } from 'vitest';
import { crc32, inflateRawSync } from 'node:zlib';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { safeName, spaceFiles } from '../src/server/space-export.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { zip } from '../src/server/zip.js';

const cleanup: (() => void)[] = [];
afterEach(() => {
  cleanup.splice(0).forEach((fn) => fn());
  vi.unstubAllGlobals();
});

/** Reads a ZIP from its central directory, as unpacking programs do. */
function unzip(data: Buffer): Record<string, string> {
  const end = data.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1'));
  const files: Record<string, string> = {};
  let at = data.readUInt32LE(end + 16);
  for (let left = data.readUInt16LE(end + 10); left > 0; left--) {
    expect(data.readUInt32LE(at)).toBe(0x02014b50);
    // Made on Unix, as a readable file: otherwise `unzip` garbles names that are not ASCII.
    expect(data[at + 5]).toBe(3);
    expect(data.readUInt32LE(at + 38) >>> 16).toBe(0o100644);
    const crc = data.readUInt32LE(at + 16);
    const packed = data.readUInt32LE(at + 20);
    const size = data.readUInt32LE(at + 24);
    const nameLength = data.readUInt16LE(at + 28);
    const local = data.readUInt32LE(at + 42);
    const name = data.toString('utf8', at + 46, at + 46 + nameLength);
    expect(data.readUInt32LE(local)).toBe(0x04034b50);
    const start = local + 30 + data.readUInt16LE(local + 26);
    const content = inflateRawSync(data.subarray(start, start + packed));
    expect(content).toHaveLength(size);
    expect(crc32(content)).toBe(crc);
    files[name] = content.toString('utf8');
    at += 46 + nameLength;
  }
  expect(at).toBe(end);
  return files;
}

const page = (id: string, title: string, parentId: string | null = null) => ({
  id,
  parentId,
  title,
  content: `# ${title}`,
  updatedAt: Date.UTC(2026, 11, 23),
});
const names = (pages: Parameters<typeof spaceFiles>[0]) =>
  spaceFiles(pages).map((file) => file.name);

describe('ZIP of a Space', () => {
  it('writes files another program can read back', () => {
    const files = {
      'Plan.md': 'Grüße, 日本 🐧\n'.repeat(500),
      'Plan/Pläne.md': '',
    };
    const data = zip(
      Object.entries(files).map(([name, text]) => ({
        name,
        data: Buffer.from(text),
        modifiedAt: 0,
      })),
    );
    expect(unzip(data)).toEqual(files);
  });

  it('puts subpages in a folder named after their page', () => {
    expect(
      names([
        page('c', 'Budget', 'b'),
        page('a', 'Launch'),
        page('b', 'Week 1', 'a'),
        page('d', 'Lost', 'deleted'),
      ]),
    ).toEqual([
      'Launch.md',
      'Lost.md',
      'Launch/Week 1.md',
      'Launch/Week 1/Budget.md',
    ]);
  });

  it('keeps pages with the same name apart, whatever the case', () => {
    expect(
      names([
        page('a', 'Notes'),
        page('b', 'notes'),
        page('c', 'Notes'),
        page('d', 'Inside', 'b'),
      ]),
    ).toEqual([
      'Notes.md',
      'notes (2).md',
      'Notes (3).md',
      'notes (2)/Inside.md',
    ]);
  });

  it('never lets a title choose where a file is unpacked', () => {
    expect(names([page('a', '../../etc/passwd'), page('b', '..')])).toEqual([
      'etcpasswd.md',
      'Untitled page.md',
    ]);
    expect(safeName('con', 'x')).toBe('con page');
    expect(safeName('🐧'.repeat(3), 'x')).toBe('x');
    expect(Array.from(safeName('ä'.repeat(200), 'x'))).toHaveLength(60);
  });

  it('keeps every page of a very deep tree', () => {
    const pages = Array.from({ length: 40 }, (_, n) =>
      page(`p${n}`, 'Same', n ? `p${n - 1}` : null),
    );
    const paths = names(pages);
    expect(new Set(paths).size).toBe(40);
    expect(Math.max(...paths.map((path) => path.split('/').length))).toBe(9);
  });
});

function fixture() {
  const store = new Store(':memory:');
  const ws = new WorkspaceStore(':memory:', 'owner');
  cleanup.push(() => {
    store.close();
    ws.close();
  });
  const config = { mode: 'live' as const, baseUrl: 'https://example.com' };
  const platform = new Platform(store, ws, {
    baseUrl: config.baseUrl,
    voiceName: 'marin',
  });
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
    ownerToken: 'secret',
  });
  const get = (path: string, token = 'secret') =>
    app.request(path, { headers: { Authorization: `Bearer ${token}` } });
  return { ws, get };
}

it('downloads every page of one Space, and only that Space', async () => {
  const { ws, get } = fixture();
  const space = ws.createSpace('Kunden: März', '');
  const other = ws.createSpace('Other', '');
  const plan = ws.pages.create(space.id, { title: 'Plan', content: 'One' });
  ws.pages.create(space.id, {
    title: 'Step',
    content: 'Two',
    parentId: plan.id,
  });
  ws.pages.create(other.id, { title: 'Private', content: 'Three' });
  const path = `/api/spaces/${space.id}/export.zip`;
  const response = await get(path);
  expect(response.status).toBe(200);
  expect(response.headers.get('Content-Type')).toBe('application/zip');
  expect(response.headers.get('Content-Disposition')).toContain(
    "filename*=UTF-8''Kunden%20M%C3%A4rz.zip",
  );
  expect(unzip(Buffer.from(await response.arrayBuffer()))).toEqual({
    'Plan.md': 'One',
    'Plan/Step.md': 'Two',
  });
  expect((await get(path, 'wrong')).status).toBe(401);
});

it('says so when there is nothing to download', async () => {
  const { ws, get } = fixture();
  const space = ws.createSpace('Empty', '');
  const empty = await get(`/api/spaces/${space.id}/export.zip`);
  expect(empty.status).toBe(404);
  expect(await empty.json()).toEqual({ error: 'This Space has no pages yet.' });
  const missing = await get('/api/spaces/nope/export.zip');
  expect(await missing.json()).toEqual({ error: 'Space not found.' });
});
