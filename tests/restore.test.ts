import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200,
    });
});
const temp = () => {
  const dir = mkdtempSync(join(tmpdir(), 'fulldots-restore-'));
  dirs.push(dir);
  return dir;
};
const env = (path: string) => ({
  ...process.env,
  DATABASE_PATH: path,
  CONNECTOR_SECRET_KEY: '',
});
const backup = (path: string, out: string) => {
  execFileSync(process.execPath, ['scripts/backup.mjs', out], {
    env: env(path),
  });
  return join(
    out,
    readdirSync(out).find((name) => name.endsWith('.sqlite'))!,
  );
};
const restore = (path: string, file: string) =>
  spawnSync(process.execPath, ['scripts/restore.mjs', file], {
    env: env(path),
    encoding: 'utf8',
  });
const tasks = (path: string) => {
  const store = new Store(path);
  try {
    return store
      .tasks()
      .map((task) => task.prompt)
      .sort();
  } finally {
    store.close();
  }
};
const open = (path: string) => {
  const store = new Store(path);
  const workspace = new WorkspaceStore(path, 'owner', {
    connectorKey: Buffer.alloc(32, 7),
  });
  return {
    store,
    close: () => {
      store.close();
      workspace.close();
    },
  };
};

describe('npm run restore', () => {
  it('gives back exactly the backup, with a -wal file left by a crash', () => {
    const data = temp();
    const path = join(data, 'opendots.sqlite');
    writeFileSync(join(data, 'connector.key'), 'first key');
    const app = open(path);
    app.store.createTask('Before the backup');
    const file = backup(path, temp());
    app.store.createTask('After the backup');
    // What a crash leaves: the newer change is still only in the -wal file.
    const wal = readFileSync(`${path}-wal`);
    const main = readFileSync(path);
    app.close();
    writeFileSync(path, main);
    writeFileSync(`${path}-wal`, wal);
    writeFileSync(join(data, 'connector.key'), 'later key');

    const result = restore(path, file);
    expect(result.stderr).toBe('');
    expect(result.status).toBe(0);
    expect(tasks(path)).toEqual(['Before the backup']);
    expect(readFileSync(join(data, 'connector.key'), 'utf8')).toBe('first key');

    // Nothing is lost: the data from before the restore is beside it, complete.
    const names = readdirSync(data);
    const kept = names.find((name) => /\.before-restore-[^.]+$/.test(name))!;
    const old = names.find((name) =>
      name.startsWith('opendots.sqlite.before'),
    )!;
    expect(kept).toBeDefined();
    expect(tasks(join(data, old))).toEqual([
      'After the backup',
      'Before the backup',
    ]);
  });

  it('refuses while FullDots has the database open, and changes nothing', () => {
    const path = join(temp(), 'opendots.sqlite');
    const app = open(path);
    app.store.createTask('Before the backup');
    const file = backup(path, temp());
    app.store.createTask('After the backup');
    try {
      const result = restore(path, file);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain('still running');
      expect(app.store.tasks()).toHaveLength(2);
    } finally {
      app.close();
    }
  });

  it('refuses a file that is not a FullDots database', () => {
    const data = temp();
    const path = join(data, 'opendots.sqlite');
    open(path).close();
    const wrong = join(temp(), 'notes.sqlite');
    writeFileSync(wrong, 'not a database');
    expect(restore(path, wrong).stderr).toContain('Nothing was changed');
    expect(restore(path, join(data, 'missing')).stderr).toContain('No backup');
    expect(readdirSync(data)).toEqual(['opendots.sqlite']);
  });

  it('restores into an empty folder', () => {
    const path = join(temp(), 'opendots.sqlite');
    const app = open(path);
    app.store.createTask('Move me');
    const file = backup(path, temp());
    app.close();
    const fresh = join(temp(), 'data', 'opendots.sqlite');
    expect(restore(fresh, file).status).toBe(0);
    expect(tasks(fresh)).toEqual(['Move me']);
  });
});

// Windows has no SIGTERM: the process is ended without a chance to tidy up.
it.skipIf(process.platform === 'win32')(
  'leaves no -wal file after a normal stop, so copying a backup over the database is safe',
  async () => {
    const data = temp();
    const path = join(data, 'opendots.sqlite');
    const probe = createServer();
    await new Promise<void>((resolve) => probe.listen(0, '127.0.0.1', resolve));
    const { port } = probe.address() as AddressInfo;
    await new Promise((resolve) => probe.close(resolve));
    const server = spawn(
      process.execPath,
      ['--import', 'tsx', 'src/server/index.ts'],
      {
        env: { ...env(path), HOST: '127.0.0.1', PORT: String(port) },
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    let output = '';
    server.stdout.on('data', (part) => (output += String(part)));
    server.stderr.on('data', (part) => (output += String(part)));
    const ended = new Promise((resolve) => server.once('exit', resolve));
    try {
      await expect
        .poll(() => output, { timeout: 40_000, interval: 100 })
        .toContain('listening on');
      expect(existsSync(`${path}-wal`)).toBe(true);
      server.kill('SIGTERM');
      expect(await ended).toBe(0);
    } finally {
      server.kill('SIGKILL');
    }
    expect(readdirSync(data).sort()).toEqual([
      'connector.key',
      'opendots.sqlite',
    ]);
  },
  60_000,
);
