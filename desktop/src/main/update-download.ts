// Fetches a Windows update into a folder the system updater can install from. That updater can
// download by itself, but it has no time limit and starts from zero: a line that goes quiet leaves
// it waiting for ever. This one goes on where it stopped, also after the app was closed.
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import {
  mkdir,
  open,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';

/** The release has no Windows files: its installers are still being built, or failed to. */
export class NoWindowsFiles extends Error {}

/** The full package named in Squirrel's RELEASES file. */
export function packageIn(releases: string, version: string) {
  const name = `FullDots-${version}-full.nupkg`;
  for (const line of releases.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const [sha1, file, size] = line.trim().split(/\s+/);
    if (file === name && /^[0-9a-f]{40}$/i.test(sha1) && Number(size) > 0)
      return { name, sha1: sha1.toLowerCase(), size: Number(size), line };
  }
  return undefined;
}

const sizeOf = (file: string) =>
  stat(file).then(
    (info) => info.size,
    () => 0,
  );

/** Downloads `version` below `root` and answers with the folder to install from. */
export async function downloadUpdate(options: {
  version: string;
  /** Where the release's files are. */
  source: string;
  root: string;
  fetch: (url: string, init: RequestInit) => Promise<Response>;
  onProgress: (percent: number) => void;
  /** A line that brings nothing for this long is dropped and dialled again. */
  quietMs?: number;
  /** Tries in a row that bring nothing before giving up until the next check. */
  tries?: number;
  waitMs?: number;
}): Promise<string> {
  const { version, source, root, onProgress } = options;
  const { quietMs = 60_000, tries = 5, waitMs = 5_000 } = options;
  const list = await options.fetch(`${source}/RELEASES`, {
    signal: AbortSignal.timeout(quietMs),
  });
  if (list.status === 404) throw new NoWindowsFiles(`${version} has no files.`);
  if (!list.ok) throw new Error(`GitHub answered ${list.status}.`);
  const wanted = packageIn(await list.text(), version);
  if (!wanted) throw new NoWindowsFiles(`${version} has no Windows package.`);

  const folder = path.join(root, version);
  await mkdir(folder, { recursive: true });
  for (const old of await readdir(root))
    if (old !== version)
      await rm(path.join(root, old), { recursive: true, force: true });
  const file = path.join(folder, wanted.name);
  const part = `${file}.part`;

  if ((await sizeOf(file)) !== wanted.size) {
    let have = await sizeOf(part);
    for (let failed = 0; have !== wanted.size;) {
      const before = have;
      const quiet = new AbortController();
      let timer = setTimeout(() => quiet.abort(), quietMs);
      try {
        // Longer than the package can be: not this package.
        if (have > wanted.size) await rm(part, { force: true });
        have = await sizeOf(part);
        const response = await options.fetch(`${source}/${wanted.name}`, {
          headers: have ? { Range: `bytes=${have}-` } : {},
          signal: quiet.signal,
        });
        if (!response.ok || !response.body)
          throw new Error(`GitHub answered ${response.status}.`);
        // Any answer but "the rest" is the file from its start.
        if (response.status !== 206) have = 0;
        const out = await open(part, have ? 'a' : 'w');
        try {
          for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
            clearTimeout(timer);
            timer = setTimeout(() => quiet.abort(), quietMs);
            await out.writeFile(chunk);
            have += chunk.length;
            if (have > wanted.size) throw new Error('The file is too long.');
            onProgress(Math.floor((have / wanted.size) * 100));
          }
        } finally {
          await out.close();
        }
        if (have !== wanted.size) throw new Error('The download broke off.');
      } catch (error) {
        failed = have > before ? 0 : failed + 1;
        if (failed >= tries) throw error;
        await new Promise((resolve) => setTimeout(resolve, waitMs));
      } finally {
        clearTimeout(timer);
      }
    }
    await rename(part, file);
  }

  const hash = createHash('sha1');
  await pipeline(createReadStream(file), hash);
  if (hash.digest('hex') !== wanted.sha1) {
    await rm(file, { force: true });
    throw new Error('The downloaded update is damaged.');
  }
  await writeFile(path.join(folder, 'RELEASES'), wanted.line);
  return folder;
}
