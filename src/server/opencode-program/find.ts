// Where OpenCode's own program is on this computer.
import { accessSync, constants, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { delimiter, isAbsolute, join } from 'node:path';

/** Says where the program is, when FullDots does not find it by itself. */
const PATH_ENV = 'OPENCODE_PATH';

/** Where installers put it. An app that was not started from a terminal has a short PATH. */
const usualFolders = (
  env: NodeJS.ProcessEnv,
  home: string,
  windows: boolean,
) =>
  windows
    ? [
        join(home, '.opencode', 'bin'),
        join(env.APPDATA ?? join(home, 'AppData', 'Roaming'), 'npm'),
        join(
          env.LOCALAPPDATA ?? join(home, 'AppData', 'Local'),
          'Microsoft',
          'WinGet',
          'Links',
        ),
        join(home, 'scoop', 'shims'),
        join(home, '.bun', 'bin'),
      ]
    : [
        join(home, '.opencode', 'bin'),
        join(home, '.local', 'bin'),
        join(home, '.bun', 'bin'),
        join(home, '.npm-global', 'bin'),
        '/opt/homebrew/bin',
        '/usr/local/bin',
        '/home/linuxbrew/.linuxbrew/bin',
      ];

function isProgram(path: string): boolean {
  try {
    accessSync(path, constants.X_OK);
    return statSync(path).isFile();
  } catch {
    return false;
  }
}

export function findOpencode(
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  const named = env[PATH_ENV]?.trim();
  if (named) return isProgram(named) ? named : undefined;
  const windows = platform === 'win32';
  const names = windows ? ['opencode.exe', 'opencode.cmd'] : ['opencode'];
  return [
    ...(env.PATH ?? env.Path ?? '').split(delimiter),
    ...usualFolders(env, home, windows),
  ]
    .filter((folder) => isAbsolute(folder))
    .flatMap((folder) => names.map((name) => join(folder, name)))
    .find(isProgram);
}
