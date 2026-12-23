// "Test connection": one ssh login to an alias the owner typed, before anything is saved or set up.
// It runs `true` on the server and nothing else. It opens no tunnel and stores nothing, and it uses
// the same fixed options as every other ssh call (batch mode, strict host key checking).
import {
  classifySsh,
  configuredForwards,
  requireAlias,
  spawnSsh,
  sshArgs,
  sshProblemMessage,
  timeoutOptions,
  type SshChild,
  type SshProblem,
  type SshSettings,
  type SshSpawner,
} from './remote-ssh.js';
import { effectiveSshConfig } from './remote-tunnel.js';
import type { RemoteConnectionTest } from '../shared/remote-computer-types.js';

/** Longer than ssh's own connect timeout, so ssh normally says itself what went wrong. */
const TEST_MS = 30_000;
const STDERR_TAIL = 4000;

type Outcome =
  | { kind: 'exit'; code: number | null; stderr: string }
  | { kind: 'not-started' }
  | { kind: 'timeout' };

function login(
  file: string,
  args: string[],
  spawn: SshSpawner,
  timeoutMs: number,
): Promise<Outcome> {
  return new Promise((resolve) => {
    let child: SshChild;
    try {
      child = spawn(file, args);
    } catch {
      resolve({ kind: 'not-started' });
      return;
    }
    let stderr = '';
    const finish = (outcome: Outcome) => {
      clearTimeout(timer);
      resolve(outcome);
    };
    const timer = setTimeout(() => {
      finish({ kind: 'timeout' });
      child.kill();
    }, timeoutMs);
    timer.unref();
    child.stderr?.on('data', (chunk: Buffer) => {
      stderr = (stderr + chunk.toString('utf8')).slice(-STDERR_TAIL);
    });
    // Read and dropped: a full pipe would keep ssh from ending.
    child.stdout?.on('data', () => undefined);
    child.stdin?.on('error', () => undefined);
    child.on('error', () => finish({ kind: 'not-started' }));
    // 'close' waits for the output streams to end, so the reason is never cut off.
    child.once('close', (code: number | null) =>
      finish({ kind: 'exit', code, stderr }),
    );
    child.stdin?.end();
  });
}

export async function testConnection(
  alias: string,
  settings: SshSettings,
  spawn: SshSpawner = spawnSsh,
  timeoutMs = TEST_MS,
): Promise<RemoteConnectionTest> {
  requireAlias(alias);
  const failed = (problem: SshProblem): RemoteConnectionTest => ({
    alias,
    ok: false,
    message: sshProblemMessage(problem, alias),
    ...(problem === 'ssh_missing' || problem === 'forwards_set'
      ? {}
      : { command: `ssh ${alias} true` }),
  });
  // Prints the effective config and connects nowhere.
  const effective = await effectiveSshConfig(settings, spawn)(alias);
  if (configuredForwards(effective).length) return failed('forwards_set');
  const outcome = await login(
    settings.command ?? 'ssh',
    sshArgs(alias, settings, {
      timeouts: timeoutOptions(effective),
      remote: 'true',
    }),
    spawn,
    timeoutMs,
  );
  if (outcome.kind === 'not-started') return failed('ssh_missing');
  if (outcome.kind === 'timeout') return failed('unreachable');
  if (outcome.code === 0)
    return { alias, ok: true, message: `ssh to ${alias} works.` };
  return failed(classifySsh(outcome.stderr));
}
