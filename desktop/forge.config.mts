import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type { ForgeConfig } from '@electron-forge/shared-types';
import { MakerSquirrel } from '@electron-forge/maker-squirrel';
import { MakerZIP } from '@electron-forge/maker-zip';
import { MakerDMG } from '@electron-forge/maker-dmg';
import { MakerDeb } from '@electron-forge/maker-deb';
import { MakerRpm } from '@electron-forge/maker-rpm';
import { VitePlugin } from '@electron-forge/plugin-vite';
import { notarize } from '@electron/notarize';
import { sign } from '@electron/windows-sign';
import { FusesPlugin } from '@electron-forge/plugin-fuses';
import { FuseV1Options, FuseVersion } from '@electron/fuses';

// One version for the web app and the desktop app: the repository root's package.json. This
// package's own "version" is a placeholder, stamped below, so there is nothing to keep in step.
const root = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string; license: string };
const version = root.version;

const DESCRIPTION =
  'Self-hosted, local-first AI coworkers with their own computers.';
const HOMEPAGE = 'https://github.com/asasemahmed/FullDots';
const linux = {
  name: 'fulldots',
  productName: 'FullDots',
  genericName: 'AI Workspace',
  description: DESCRIPTION,
  bin: 'fulldots',
  icon: 'assets/icons/icon.png',
  categories: ['Office' as const, 'Utility' as const],
  homepage: HOMEPAGE,
};

// Signing is switched on by the environment, so a contributor's build needs no certificates and
// the release workflow signs when its secrets are present (see desktop/README.md).
const windowsCertificate = process.env.WINDOWS_CERTIFICATE_FILE;
const windowsSigning = windowsCertificate
  ? {
      certificateFile: windowsCertificate,
      certificatePassword: process.env.WINDOWS_CERTIFICATE_PASSWORD,
    }
  : {};

// macOS: the workflow loads the certificate and names it here, so a build signs with it or not at
// all. Signed but not checked by Apple is no better than unsigned, so the rest has to be there too.
const appleIdentity = process.env.APPLE_SIGNING_IDENTITY;
const apple = (name: string) => {
  const value = process.env[name];
  if (!value)
    throw new Error(`APPLE_SIGNING_IDENTITY is set, but ${name} is not.`);
  return value;
};
const notarization = appleIdentity
  ? {
      appleId: apple('APPLE_ID'),
      appleIdPassword: apple('APPLE_APP_SPECIFIC_PASSWORD'),
      teamId: apple('APPLE_TEAM_ID'),
    }
  : undefined;

// The window of the .dmg. The picture behind the icons is drawn from the same numbers
// (scripts/make-dmg-art.mts).
const dmgWindow = JSON.parse(
  readFileSync(
    new URL('assets/installer/dmg-window.json', import.meta.url),
    'utf8',
  ),
) as {
  width: number;
  height: number;
  iconSize: number;
  app: { x: number; y: number };
  applications: { x: number; y: number };
};

// The .msi is built with the WiX Toolset 3, whose installer sets WIX to its folder. Without it,
// only Setup.exe is made.
const wix = process.env.WIX;

/** Wraps Setup.exe in an .msi beside it (resources/msi.wxs), signed when Setup.exe is. */
async function makeMsi(setup: string): Promise<string> {
  const object = path.join(path.dirname(setup), 'msi.wixobj');
  const msi = path.join(path.dirname(setup), `FullDots-${version}.msi`);
  const run = (tool: string, args: string[]) =>
    execFileSync(path.join(wix!, 'bin', tool), ['-nologo', ...args], {
      stdio: 'inherit',
    });
  run('candle.exe', [
    '-arch',
    'x64',
    // Windows Installer versions are numbers only: no "-rc.1".
    `-dVersion=${version.split('-')[0]}`,
    `-dSetup=${setup}`,
    '-out',
    object,
    'resources/msi.wxs',
  ]);
  run('light.exe', [
    '-ext',
    'WixUIExtension',
    // Not mistakes: resources/msi.wxs switches off the steps these two ask for.
    '-sw1008',
    '-sice:ICE82',
    '-spdb',
    '-out',
    msi,
    object,
  ]);
  rmSync(object);
  if (windowsCertificate) await sign({ files: [msi], ...windowsSigning });
  return msi;
}

const config: ForgeConfig = {
  packagerConfig: {
    asar: true,
    name: 'FullDots',
    executableName: 'fulldots',
    appBundleId: 'com.fulldots.desktop',
    appCategoryType: 'public.app-category.productivity',
    appVersion: version,
    appCopyright: `Copyright © ${new Date().getFullYear()} FullDots contributors`,
    // .ico on Windows, .icns on macOS; the extension is added per platform.
    icon: 'assets/icons/icon',
    // The server build, its node_modules and the web client, staged by scripts/stage-server.mjs.
    // They sit beside the app, not inside its archive: a server needs real files to serve.
    extraResource: ['.stage/server'],
    extendInfo: {
      NSMicrophoneUsageDescription:
        'FullDots uses the microphone when you talk to a Dot.',
    },
    win32metadata: {
      CompanyName: 'FullDots',
      FileDescription: 'FullDots',
      ProductName: 'FullDots',
    },
    ...(notarization
      ? {
          // Without continueOnError: false, a failure to sign is only a warning.
          osxSign: { identity: appleIdentity, continueOnError: false },
          osxNotarize: notarization,
        }
      : {
          // No certificate: sign with no identity ("-"). Packaging renames Electron's app and
          // rewrites its Info.plist, which breaks the signature it came with, and macOS calls a
          // downloaded app with a broken signature damaged and offers no way to open it. Signed
          // like this, it can be allowed in System Settings.
          osxSign: {
            identity: '-',
            identityValidation: false,
            continueOnError: false,
            // The hardened runtime loads only libraries of the app's own team, and there is none.
            optionsForFile: () => ({
              hardenedRuntime: false,
              timestamp: 'none',
            }),
          },
        }),
  },
  rebuildConfig: {},
  hooks: {
    // What the makers read: installers are named and versioned from the root version.
    readPackageJson: async (_config, packageJson) => ({
      ...packageJson,
      version,
    }),
    // What the installed app reads (`app.getVersion()`, which the updater compares against).
    // After pruning, not after copying: the Vite plugin writes package.json in its own
    // after-copy step, which runs later than this file's.
    packageAfterPrune: async (_config, buildPath) => {
      const file = path.join(buildPath, 'package.json');
      const packaged = JSON.parse(readFileSync(file, 'utf8'));
      writeFileSync(
        file,
        `${JSON.stringify({ ...packaged, version }, null, 2)}\n`,
      );
    },
    postMake: async (_config, results) => {
      // Signed, checked by Apple and stapled, or none of it: macOS refuses a .dmg that is only signed.
      for (const file of results.flatMap(({ artifacts }) => artifacts)) {
        if (!appleIdentity || !notarization || !file.endsWith('.dmg')) continue;
        const id = 'com.fulldots.desktop.dmg';
        execFileSync(
          'codesign',
          ['--sign', appleIdentity, '--timestamp', '--identifier', id, file],
          { stdio: 'inherit' },
        );
        await notarize({ appPath: file, ...notarization });
      }
      for (const { artifacts } of wix ? results : []) {
        const setup = artifacts.find((file) => file.endsWith('-Setup.exe'));
        if (setup) artifacts.push(await makeMsi(setup));
      }
      return results;
    },
  },
  makers: [
    new MakerSquirrel({
      name: 'FullDots',
      exe: 'fulldots.exe',
      setupExe: `FullDots-${version}-Setup.exe`,
      setupIcon: 'assets/icons/icon.ico',
      iconUrl: `https://raw.githubusercontent.com/asasemahmed/FullDots/main/desktop/assets/icons/icon.ico`,
      authors: 'FullDots',
      description: DESCRIPTION,
      // Shown while Setup.exe works: the app's own loader (scripts/make-installer-art.mjs).
      loadingGif: 'assets/installer/setup.gif',
      // Squirrel's own .msi only unpacks Setup.exe for the next sign-in; makeMsi's installs now.
      noMsi: true,
      ...windowsSigning,
    }),
    // macOS: the .zip is what the updater downloads; the .dmg is what a person does.
    new MakerZIP({}, ['darwin']),
    new MakerDMG((arch) => ({
      icon: 'assets/icons/icon.icns',
      format: 'ULFO',
      // Also the title of the window. Both Mac builds are made at the same time, and the second
      // open volume of one name gets another path, which its picture is then looked up under.
      title: arch === 'x64' ? 'FullDots Intel' : 'FullDots',
      // While the app is not signed, the picture says how to open it the first time.
      background: `assets/installer/dmg${notarization ? '-signed' : ''}.png`,
      iconSize: dmgWindow.iconSize,
      contents: ({ appPath }) => [
        { ...dmgWindow.app, type: 'file', path: appPath },
        { ...dmgWindow.applications, type: 'link', path: '/Applications' },
        // Below the window, for people whose Finder shows hidden files.
        { x: 180, y: 640, type: 'position', path: '.background' },
        { x: 480, y: 640, type: 'position', path: '.VolumeIcon.icns' },
      ],
      additionalDMGOptions: {
        window: {
          position: { x: 320, y: 220 },
          size: { width: dmgWindow.width, height: dmgWindow.height },
        },
      },
    })),
    new MakerRpm({ options: { ...linux, license: root.license } }),
    new MakerDeb({
      options: { ...linux, maintainer: 'FullDots', section: 'utils' },
    }),
  ],
  plugins: [
    new VitePlugin({
      // `build` can specify multiple entry builds, which can be Main process, Preload scripts, Worker process, etc.
      // If you are familiar with Vite configuration, it will look really familiar.
      build: [
        {
          // `entry` is just an alias for `build.lib.entry` in the corresponding file of `config`.
          entry: 'src/main.ts',
          config: 'vite.main.config.mts',
          target: 'main',
        },
        {
          entry: 'src/preload.ts',
          config: 'vite.preload.config.mts',
          target: 'preload',
        },
      ],
      renderer: [
        {
          name: 'main_window',
          config: 'vite.renderer.config.mts',
        },
      ],
    }),
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};

export default config;
