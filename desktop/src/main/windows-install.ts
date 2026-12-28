// What the system updater on Windows says while it installs a version this app downloaded, as the
// notice a person sees. Needs no Electron, so it is tested with a stand-in.
import type { DesktopUpdate } from '../../../src/shared/desktop-bridge';
import type { Log } from './log';
import { versionInName } from './update-feed';

export interface SystemUpdater {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- each event has its own arguments
  on(event: any, listener: (...values: any[]) => void): unknown;
}

export function followInstall(
  updater: SystemUpdater,
  log: Pick<Log, 'warn' | 'error'>,
  set: (update: DesktopUpdate) => void,
): void {
  updater.on('update-downloaded', (_event, _notes, name) =>
    set({ status: 'ready', version: versionInName(name) }),
  );
  // It is only asked about a version newer than this one. No news means that version is on the disk
  // already and an older copy is running.
  updater.on('update-not-available', () => {
    log.warn('The newer version is installed, but this one is running.');
    set({
      status: 'error',
      message:
        'The newest version is installed. Quit FullDots from its tray icon and open it again.',
    });
  });
  updater.on('error', (error) => {
    log.error('The system updater failed', error);
    set({ status: 'error', message: 'The update could not be installed.' });
  });
}
