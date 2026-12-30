// @vitest-environment node
import { createHash } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  downloadUpdate,
  NoWindowsFiles,
} from '../desktop/src/main/update-download';

const file = Buffer.from('a new version of FullDots, all of it');
const name = 'FullDots-2.9.0-full.nupkg';
const sha1 = createHash('sha1').update(file).digest('hex');
const releases = `\uFEFF${sha1.toUpperCase()} ${name} ${file.length}\n`;

let root: string;
beforeEach(async () => {
  root = await mkdtemp(path.join(tmpdir(), 'fulldots-update-'));
});
afterEach(() => rm(root, { recursive: true, force: true }));

/** Sends `bytes`, then ends, or goes quiet until the reader gives up. */
const answer = (bytes: Buffer, status: number, quiet?: AbortSignal) =>
  new Response(
    new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(bytes));
        if (!quiet) controller.close();
        else
          quiet.addEventListener('abort', () =>
            controller.error(new Error('quiet')),
          );
      },
    }),
    { status },
  );

const run = (
  serve: (from: number, signal: AbortSignal) => Response,
  list = new Response(releases),
) => {
  const asked: number[] = [];
  const seen: number[] = [];
  const result = downloadUpdate({
    version: '2.9.0',
    source: 'https://example.test',
    root,
    quietMs: 40,
    waitMs: 0,
    tries: 3,
    onProgress: (percent) => seen.push(percent),
    fetch: async (url, init) => {
      if (url.endsWith('/RELEASES')) return list;
      const range = (init.headers as Record<string, string>).Range;
      const from = Number(/\d+/.exec(range ?? '')?.[0] ?? 0);
      asked.push(from);
      return serve(from, init.signal!);
    },
  });
  return { result, asked, seen };
};

describe('The Windows update download', () => {
  it('goes on where it stopped when the line goes quiet', async () => {
    const { result, asked, seen } = run((from, signal) =>
      from
        ? answer(file.subarray(from), 206)
        : answer(file.subarray(0, 9), 200, signal),
    );
    const folder = await result;
    expect(asked).toEqual([0, 9]);
    expect(seen.at(-1)).toBe(100);
    expect(await readFile(path.join(folder, name))).toEqual(file);
    expect(await readFile(path.join(folder, 'RELEASES'), 'utf8')).toBe(
      `${sha1.toUpperCase()} ${name} ${file.length}`,
    );
  });

  it('keeps what it has for the next run, and drops older versions', async () => {
    await writeFile(path.join(root, '2.7.0'), 'old');
    let cut = true;
    const serve = (from: number) => {
      if (from && cut) throw new Error('offline');
      return answer(from ? file.subarray(from) : file.subarray(0, 9), 206);
    };
    await expect(run(serve).result).rejects.toThrow('offline');
    cut = false;
    const again = run(serve);
    await again.result;
    expect(again.asked).toEqual([9]);
    expect(await readdir(root)).toEqual(['2.9.0']);
  });

  it('starts over when the server sends the whole file again', async () => {
    const { result } = run((from, signal) =>
      from ? answer(file, 200) : answer(file.subarray(0, 9), 200, signal),
    );
    expect(await readFile(path.join(await result, name))).toEqual(file);
  });

  it('never installs a damaged file', async () => {
    const { result } = run(() => answer(Buffer.alloc(file.length, 1), 200));
    await expect(result).rejects.toThrow('damaged');
    expect(await readdir(path.join(root, '2.9.0'))).toEqual([]);
  });

  it('waits for a release whose installers are not there yet', async () => {
    const { result } = run(
      () => answer(file, 200),
      new Response('', { status: 404 }),
    );
    await expect(result).rejects.toBeInstanceOf(NoWindowsFiles);
  });
});
