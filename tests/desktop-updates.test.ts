// @vitest-environment node
import { EventEmitter } from 'node:events';
import { expect, it, vi } from 'vitest';
import { followInstall } from '../desktop/src/main/windows-install';
import type { DesktopUpdate } from '../src/shared/desktop-bridge';

const install = () => {
  const system = new EventEmitter();
  const seen: DesktopUpdate[] = [];
  const log = { warn: vi.fn(), error: vi.fn() };
  followInstall(system, log, (update) => seen.push(update));
  return { system, seen, log };
};

it('offers the restart once Windows has installed the download', () => {
  const { system, seen } = install();
  system.emit('update-downloaded', {}, '', '2.9.1');
  expect(seen).toEqual([{ status: 'ready', version: '2.9.1' }]);
});

it('says what to do when the newer version is installed but an older one is running', () => {
  const { system, seen } = install();
  system.emit('update-not-available');
  expect(seen).toEqual([
    {
      status: 'error',
      message:
        'The newest version is installed. Quit FullDots from its tray icon and open it again.',
    },
  ]);
});

it('says when an update could not be installed', () => {
  const { system, seen, log } = install();
  system.emit('error', new Error('Can not find Squirrel'));
  expect(seen).toEqual([
    { status: 'error', message: 'The update could not be installed.' },
  ]);
  expect(log.error).toHaveBeenCalledOnce();
});
