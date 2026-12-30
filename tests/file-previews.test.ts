import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.js';
import { filePreviewRoutes } from '../src/server/file-previews.js';
import { readLimits } from '../src/server/limits.js';
import { Platform } from '../src/server/platform.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { delimiterOf, isNumber, sortRows } from '../src/client/csv.js';
import { formatNumber } from '../src/client/office/number-format.js';
import { columnOf } from '../src/client/office/sheet.js';
import { openZip } from '../src/client/office/zip.js';

const cleanup: (() => void)[] = [];
afterEach(() => cleanup.splice(0).forEach((fn) => fn()));

const TOKEN = 'owner-token-for-this-test-only-0123456789';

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
    limits: readLimits({}),
  });
  const app = createApp({
    store,
    runner: new Runner(store, config),
    config,
    platform,
    ownerToken: TOKEN,
  });
  const spaceId = ws.spaces()[0]!.id;
  const save = (name: string, text: string) =>
    ws.spaceFiles.create(
      spaceId,
      { name, data: Buffer.from(text) },
      { maxBytes: 1_000_000 },
    );
  return { app, platform, spaceId, save };
}
const post = (body: unknown, token?: string) => ({
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  },
  body: JSON.stringify(body),
});

describe('live HTML previews', () => {
  const page = '<h1>Hi</h1><script>document.title = 1</script>';

  it('shows a page by its ticket alone, in a sandbox that reaches nothing', async () => {
    const { app, spaceId, save } = fixture();
    const file = save('page.html', page);
    const path = `/api/spaces/${spaceId}/files/${file.id}/preview`;
    expect((await app.request(path, post({ web: false }))).status).toBe(401);
    const made = await app.request(path, post({ web: false }, TOKEN));
    expect(made.status).toBe(201);
    const { url } = (await made.json()) as { url: string };
    const shown = await app.request(url);
    expect(shown.status).toBe(200);
    expect(await shown.text()).toBe(page);
    const policy = shown.headers.get('content-security-policy')!;
    expect(policy).toContain('sandbox allow-scripts;');
    expect(policy).not.toContain('allow-same-origin');
    expect(policy).toContain("default-src 'none'");
    expect(policy).not.toContain('https:');
    // A guessed ticket shows nothing, and the exemption is for reading only.
    expect(
      (await app.request(`/api/file-previews/${'0'.repeat(48)}`)).status,
    ).toBe(404);
    expect((await app.request(url, post({}))).status).toBe(401);
  });

  it('loads from the web only when asked, refuses other files and ends', async () => {
    const { platform, spaceId, save } = fixture();
    let now = 0;
    const app = filePreviewRoutes(platform, () => now);
    const at = (id: string) => `/spaces/${spaceId}/files/${id}/preview`;
    const made = await app.request(
      at(save('page.html', page).id),
      post({ web: true }),
    );
    const path = ((await made.json()) as { url: string }).url.slice(4);
    const shown = await app.request(path);
    const policy = shown.headers.get('content-security-policy')!;
    expect(policy).toContain("script-src 'unsafe-inline' 'unsafe-eval' https:");
    // Still nowhere to send anything it computes.
    expect(policy).not.toContain('connect-src');
    now = 10 * 60_000;
    expect((await app.request(path)).status).toBe(404);
    const text = save('notes.txt', 'x');
    expect((await app.request(at(text.id), post({ web: false }))).status).toBe(
      400,
    );
  });
});

/** A ZIP archive with one packed piece, as Word and Excel write them. */
function zip(name: string, text: string) {
  const data = deflateRawSync(Buffer.from(text));
  const local = Buffer.alloc(30 + name.length);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(name.length, 26);
  local.write(name, 30);
  const entry = Buffer.alloc(46 + name.length);
  entry.writeUInt32LE(0x02014b50, 0);
  entry.writeUInt16LE(8, 10);
  entry.writeUInt32LE(data.length, 20);
  entry.writeUInt16LE(name.length, 28);
  entry.write(name, 46);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(local.length + data.length, 16);
  return new Uint8Array(Buffer.concat([local, data, entry, end]));
}

describe('Word, Excel and CSV files', () => {
  it('unpacks a piece, and stops one that grows too large', async () => {
    const bytes = zip('a.xml', '<a/>'.repeat(1000));
    const piece = await openZip(bytes)('a.xml');
    expect(new TextDecoder().decode(piece)).toBe('<a/>'.repeat(1000));
    expect(await openZip(bytes)('b.xml')).toBeUndefined();
    await expect(openZip(bytes, 100)('a.xml')).rejects.toThrow('too large');
    expect(() => openZip(new Uint8Array(100))).toThrow('damaged');
  });

  it('reads cell places', () => {
    expect([columnOf('A1'), columnOf('Z9'), columnOf('AB12')]).toEqual([
      0, 25, 27,
    ]);
  });

  it.each<[string, number, number, string?]>([
    // Dates and the time of a day.
    ['2024-01-01', 45292, 14],
    ['2024-01-01', 45292.5, 164, 'dd/mm/yyyy'],
    ['2024-01-01 12:00', 45292.5, 22],
    ['2024-01-01', 45292, 164, '[$-407]d. mmmm yyyy'],
    ['06:00', 0.25, 20],
    ['06:00:30', 0.25 + 30 / 86400, 21],
    // Hours that go on past a day, as in a list of working hours.
    ['36:30', 36.5 / 24, 46 + 118, '[h]:mm'],
    ['36:30:00', 36.5 / 24, 46],
    ['-1:15', -1.25 / 24, 164, '[h]:mm;-[h]:mm'],
    ['90', 1.5 / 24, 164, '[mm]'],
    ['4:54', 294 / 86400, 45],
    // Shares and money.
    ['19%', 0.19, 9],
    ['12.50%', 0.125, 10],
    ['1,234.50', 1234.5, 4],
    ['1,234.50 €', 1234.5, 164, '#,##0.00\\ "€"'],
    ['€ 1,234.50', 1234.5, 164, '_-[$€-413] * #,##0.00_-'],
    ['-$5.00', -5, 164, '"$"#,##0.00'],
    ['($5.00)', -5, 164, '"$"#,##0.00_);[Red]\\("$"#,##0.00\\)'],
    ['-5.00', -5, 164, '0.00;[Red]0.00'],
    ['-', 0, 164, '_-* #,##0.00_-;-* #,##0.00_-;_-* "-"??_-;_-@_-'],
    ['7 days', 7, 164, '0 "days"'],
    ['007', 7, 164, '000'],
    ['12K', 12_300, 164, '0,"K"'],
    ['', 5, 164, ';;;'],
    // No format, or one that the plain number says as well.
    ['19.99', 19.989999999999998, 0],
    ['0.5', 0.5, 12],
    ['301234567', 301234567, 164, '000-000-0000'],
    ['5 kg', 5, 164, 'General" kg"'],
  ])('shows %s as Excel does', (text, value, id, code) => {
    expect(formatNumber(value, id, code)).toBe(text);
  });

  it('counts dates from 1904 where the workbook does, but not hours', () => {
    expect(formatNumber(43830, 14, undefined, true)).toBe('2024-01-01');
    expect(formatNumber(0.25, 20, undefined, true)).toBe('06:00');
    expect(formatNumber(1.5, 46, undefined, true)).toBe('36:00:00');
  });

  it('sorts money and shares by their size', () => {
    const sorted = (values: string[]) =>
      sortRows(
        values.map((value) => [value]),
        0,
        'asc',
      ).flat();
    expect(sorted(['€1,200.50', '€300.00', '-€5.00'])).toEqual([
      '-€5.00',
      '€300.00',
      '€1,200.50',
    ]);
    expect(sorted(['12%', '9%'])).toEqual(['9%', '12%']);
    expect(sorted(['(20.00)', '3.00'])).toEqual(['(20.00)', '3.00']);
    // A decimal comma is not a thousand.
    expect(sorted(['2', '1,5'])).toEqual(['1,5', '2']);
  });

  it('tells semicolons from commas and numbers from words', () => {
    expect(delimiterOf('a;b;c\n1,5;2;3')).toBe(';');
    expect(delimiterOf('a,b\n1;2')).toBe(',');
    expect(['1,200', '-3.5', '€12', '40%'].every(isNumber)).toBe(true);
    expect(['', 'v2', '2024-01-01'].some(isNumber)).toBe(false);
  });
});
