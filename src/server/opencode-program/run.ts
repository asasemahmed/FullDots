// Starts OpenCode's own program, which then speaks the Agent Client Protocol on its input and output.
// It gets a home of its own: nothing of the owner's OpenCode, and none of FullDots' settings and keys.
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { Readable, Writable } from 'node:stream';
import { ndJsonStream, type Stream } from '@agentclientprotocol/sdk';

/** How long it may take to stop by itself. */
const STOP_MS = 3000;
const SAID_MAX = 2000;

export interface RunningProgram {
  stream: Stream;
  /** Once it has stopped: what it said about it. */
  stopped: Promise<string>;
  close: () => void;
}

export type RunProgram = (
  file: string,
  options: { cwd: string; env: NodeJS.ProcessEnv },
) => RunningProgram;

/** What the program needs to start and to reach the internet. FullDots' environment also holds keys. */
const PASSED_ON = new Set([
  'PATH',
  'LANG',
  'LC_ALL',
  'TZ',
  'TMPDIR',
  'TEMP',
  'TMP',
  'SYSTEMROOT',
  'SYSTEMDRIVE',
  'WINDIR',
  'COMSPEC',
  'PATHEXT',
  'PROGRAMDATA',
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'NODE_EXTRA_CA_CERTS',
]);

export function programEnv(
  env: NodeJS.ProcessEnv,
  /** Kept between sessions, so that only the first start is slow. */
  profile: string,
  /** The settings of this session. */
  config: string,
): NodeJS.ProcessEnv {
  const passed = Object.fromEntries(
    Object.entries(env).filter(([name]) => PASSED_ON.has(name.toUpperCase())),
  );
  const noProxy = [env.NO_PROXY ?? env.no_proxy, '127.0.0.1', 'localhost']
    .filter(Boolean)
    .join(',');
  return {
    ...passed,
    NO_PROXY: noProxy,
    no_proxy: noProxy,
    HOME: profile,
    USERPROFILE: profile,
    XDG_CONFIG_HOME: config,
    XDG_DATA_HOME: join(profile, 'data'),
    XDG_STATE_HOME: join(profile, 'state'),
    XDG_CACHE_HOME: join(profile, 'cache'),
    // Otherwise it reads settings and instructions from every folder above the one it runs in.
    OPENCODE_CONFIG_PROJECT_DISABLE: '1',
    OPENCODE_DISABLE_CLAUDE_CODE: '1',
    OPENCODE_DISABLE_FILEWATCHER: '1',
  };
}

export const runProgram: RunProgram = (file, options) => {
  // npm installs a batch file on Windows, which only a shell can start. The path is the owner's own.
  const shell = /\.(cmd|bat)$/i.test(file);
  const child = spawn(shell ? `"${file}"` : file, ['acp'], {
    ...options,
    shell,
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
  });
  let said = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => {
    said = (said + text).slice(-SAID_MAX);
  });
  child.stdin.on('error', () => undefined);
  const stopped = new Promise<string>((resolve) => {
    child.once('error', (error) => resolve(error.message));
    child.once('close', () => resolve(said.trim()));
  });
  return {
    stream: ndJsonStream(
      Writable.toWeb(child.stdin) as WritableStream<Uint8Array>,
      Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>,
    ),
    stopped,
    close: () => {
      // The end of its input tells it to stop.
      child.stdin.end();
      const timer = setTimeout(() => child.kill('SIGKILL'), STOP_MS);
      timer.unref();
      void stopped.then(() => clearTimeout(timer));
    },
  };
};
