// App updates. Windows and signed macOS builds update themselves through Electron's updater. On
// Windows it installs from a folder this app downloads the release into; on macOS it is fed by
// update.electronjs.org from this repository's GitHub releases. Where that cannot install for
// us (Linux packages, unsigned macOS builds) the app still looks for a newer release and offers
// the download page. Either way the page is told, and shows its own notice.
import { app, autoUpdater, net, shell } from 'electron';
import { rm } from 'node:fs/promises';
import { updateElectronApp, UpdateSourceType } from 'update-electron-app';
import type { DesktopUpdate } from '../../../src/shared/desktop-bridge';
import type { Log } from './log';
import { downloadUpdate, NoWindowsFiles } from './update-download';
import {
  latestReleaseUrl,
  needsSignature,
  newerRelease,
  RELEASE_REPOSITORY,
  versionInName,
} from './update-feed';
import { followInstall } from './windows-install';

export interface Updates {
  start(): void;
  state(): DesktopUpdate;
  /** Looks now; resolves with where that ended up. */
  check(): Promise<DesktopUpdate>;
  /** Restarts into a downloaded update, or opens the download page. */
  install(): Promise<void>;
}

const WINDOWS_INTERVAL_MS = 60 * 60 * 1000;
const MANUAL_INTERVAL_MS = 6 * 60 * 60 * 1000;
const CHECK_TIMEOUT_MS = 45_000;
const INSTALL_TIMEOUT_MS = 30_000;
const settled = (update: DesktopUpdate) =>
  update.status !== 'checking' && update.status !== 'idle';

export function createUpdates(options: {
  version: string;
  /** Where Windows updates are downloaded to. */
  downloads: string;
  log: Log;
  onChange: (update: DesktopUpdate) => void;
  /** Shows the update screen and stops the server before the app quits to install. */
  beforeInstall: (version: string) => Promise<void>;
  /** The app is still here well after it should have quit to install. */
  onStuck: () => void;
}): Updates {
  const { log, version } = options;
  let current: DesktopUpdate = { status: 'idle' };
  const windows = process.platform === 'win32';
  // Electron's updater handles macOS alone, but only for a signed app: an unsigned one would
  // download each version and then refuse it. A failure moves this run over to the release lookup.
  let native =
    app.isPackaged && process.platform === 'darwin' && __MAC_SIGNED__;
  const waiting = new Set<(update: DesktopUpdate) => void>();

  const set = (next: DesktopUpdate) => {
    // A downloaded update stays offered whatever a later check says.
    if (current.status === 'ready' && next.status !== 'ready') return;
    current = next;
    options.onChange(next);
    if (settled(next)) {
      for (const resolve of waiting) resolve(next);
      waiting.clear();
    }
  };

  const latest = async () => {
    const response = await net.fetch(latestReleaseUrl(), {
      headers: { Accept: 'application/vnd.github+json' },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status}.`);
    return newerRelease(await response.json(), version);
  };

  /** Windows: looks, downloads, and has Squirrel put the new version beside this one. */
  const updateWindows = async () => {
    if (['checking', 'downloading', 'ready'].includes(current.status)) return;
    set({ status: 'checking' });
    try {
      const release = await latest();
      if (!release) {
        set({ status: 'current' });
        await rm(options.downloads, { recursive: true, force: true });
        return;
      }
      log.info(`Downloading FullDots ${release.version}.`);
      let shown = -1;
      const folder = await downloadUpdate({
        version: release.version,
        source: `https://github.com/${RELEASE_REPOSITORY}/releases/download/v${release.version}`,
        root: options.downloads,
        fetch: (url, init) => net.fetch(url, init),
        onProgress: (percent) => {
          if (percent === shown) return;
          shown = percent;
          set({ status: 'downloading', percent });
        },
      });
      set({ status: 'downloading', percent: 100 });
      autoUpdater.setFeedURL({ url: folder });
      autoUpdater.checkForUpdates();
    } catch (error) {
      if (error instanceof NoWindowsFiles) {
        log.warn(error.message);
        set({ status: 'current' });
        return;
      }
      log.error('The update could not be downloaded', error);
      set({
        status: 'error',
        message:
          'The update could not be downloaded. FullDots goes on with it within the hour.',
      });
    }
  };

  const lookUp = async () => {
    set({ status: 'checking' });
    try {
      const release = await latest();
      set(
        release ? { status: 'available', ...release } : { status: 'current' },
      );
    } catch (error) {
      log.error('Update lookup failed', error);
      set({ status: 'error', message: 'Could not check for updates.' });
    }
  };

  return {
    start() {
      if (!app.isPackaged) return;
      if (windows) {
        followInstall(autoUpdater, log, set);
        void updateWindows();
        setInterval(() => void updateWindows(), WINDOWS_INTERVAL_MS).unref();
        return;
      }
      if (!native) {
        void lookUp();
        setInterval(() => void lookUp(), MANUAL_INTERVAL_MS).unref();
        return;
      }
      autoUpdater.on('checking-for-update', () => set({ status: 'checking' }));
      autoUpdater.on('update-available', () => set({ status: 'downloading' }));
      autoUpdater.on('update-not-available', () => set({ status: 'current' }));
      autoUpdater.on('update-downloaded', (_event, _notes, name) =>
        set({ status: 'ready', version: versionInName(name) }),
      );
      let stopped = false;
      autoUpdater.on('error', (error) => {
        log.error('The system updater failed', error);
        native = false;
        void lookUp();
        if (stopped || !needsSignature(error)) return;
        stopped = true;
        // Later, because this error can come before updateElectronApp has returned.
        setImmediate(() => updater.stopUpdates());
        setInterval(() => void lookUp(), MANUAL_INTERVAL_MS).unref();
      });
      const updater = updateElectronApp({
        updateSource: {
          type: UpdateSourceType.ElectronPublicUpdateService,
          repo: RELEASE_REPOSITORY,
        },
        updateInterval: '1 hour',
        // The page shows the notice; no system dialog interrupts the person.
        notifyUser: false,
        logger: {
          log: (message) => log.info(String(message)),
          info: (message) => log.info(String(message)),
          warn: (message) => log.warn(String(message)),
          error: (message) => log.error(String(message)),
        },
      });
    },
    state: () => current,
    check() {
      if (!app.isPackaged)
        return Promise.resolve<DesktopUpdate>({
          status: 'error',
          message: 'Updates are checked in an installed copy of FullDots.',
        });
      if (current.status === 'ready' || current.status === 'downloading')
        return Promise.resolve(current);
      const result = new Promise<DesktopUpdate>((resolve) => {
        const timer = setTimeout(() => {
          waiting.delete(finish);
          resolve(current);
        }, CHECK_TIMEOUT_MS);
        const finish = (update: DesktopUpdate) => {
          clearTimeout(timer);
          resolve(update);
        };
        waiting.add(finish);
      });
      if (windows) void updateWindows();
      else if (native) {
        try {
          autoUpdater.checkForUpdates();
        } catch (error) {
          // Thrown while Squirrel is still finishing an install on first run.
          log.error('Could not start an update check', error);
          set({ status: 'error', message: 'Could not check for updates.' });
        }
      } else void lookUp();
      return result;
    },
    async install() {
      if (current.status === 'available') {
        await shell.openExternal(current.url);
        return;
      }
      if (current.status !== 'ready') return;
      await options.beforeInstall(current.version);
      setTimeout(options.onStuck, INSTALL_TIMEOUT_MS);
      autoUpdater.quitAndInstall();
    },
  };
}
