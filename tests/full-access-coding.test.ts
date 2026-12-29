// A coding agent asks before each edit and command. With Full access the Dot answers for its owner where it
// could do the same thing itself without asking.
import { describe, expect, it, vi } from 'vitest';
import type { RequestPermissionRequest } from '@agentclientprotocol/sdk';
import {
  approvalGate,
  codingActions,
  codingPermission,
  gateParse,
  type GateDeps,
} from '../src/server/approval-gate.js';
import { ApprovalService } from '../src/server/approval-service.js';
import { codingTools } from '../src/server/agents/coding-tools.js';
import { thatCount, type OutsideSource } from '../src/shared/outside-text.js';
import { Store } from '../src/server/store.js';
import { computerFixture } from './fixtures/fake-computer.js';

type Call = RequestPermissionRequest['toolCall'];
const run = (command: unknown): Partial<Call> => ({
  kind: 'execute',
  rawInput: { command },
});
const change = (...paths: string[]): Partial<Call> => ({
  kind: 'edit',
  rawInput: { file_path: paths[0], content: 'x' },
  locations: paths.map((path) => ({ path })),
});

function fixture() {
  const f = computerFixture();
  const { workspace, id } = f;
  workspace.bindThread('chat', id, 'Code');
  workspace.setFullAccess(id, true);
  const approvals = new ApprovalService({
    approvals: workspace.approvals,
    resumes: { enqueue: (marker) => workspace.resumes.add(marker) },
    audit: workspace.computers,
    notify: async () => {},
    ttlMs: 60_000,
  });
  const read: OutsideSource[] = [];
  const { mayRun, allowed } = approvalGate({
    dotId: id,
    dotName: 'Kit',
    threadId: 'chat',
    source: 'chat',
    mode: 'off',
    budget: {},
    approvals,
    handoffs: {} as GateDeps['handoffs'],
    mcpInfo: () => undefined,
    parse: gateParse,
    rules: () => workspace.rules.get(id),
    outside: {
      wasRead: (sources) => read.push(...sources),
      doubtful: () => read,
      all: () => read,
    },
    fullAccess: () => workspace.hasFullAccess(id),
  });
  /** What the coding agent is told, when nobody answers a card. */
  const ask = async (
    call: Partial<Call>,
    kinds: ('allow_once' | 'allow_always')[] = ['allow_always', 'allow_once'],
    /** What the owner says to a card. */
    answer?: 'approve' | 'deny',
  ) => {
    if (answer)
      void vi.waitFor(() => {
        const [card] = workspace.approvals.list({ status: 'pending' });
        approvals.decide(card!.id, answer);
      });
    const { outcome } = await codingPermission(
      {
        dotId: id,
        threadId: 'chat',
        approvals,
        workspace,
        signal: new AbortController().signal,
        redact: (text) => text,
        timeoutMs: answer ? 5000 : 0,
        mayRun,
        allowed,
      },
      {
        sessionId: 's',
        toolCall: { toolCallId: 'c', title: 'Do it', ...call },
        options: kinds.map((kind) => ({ kind, optionId: kind, name: kind })),
      },
    );
    const cards = workspace.approvals.list().length;
    return outcome.outcome === 'selected' ? outcome.optionId : `card ${cards}`;
  };
  return { ...f, ask, read, mayRun };
}

describe('with Full access', () => {
  it.each([
    run('npm test'),
    run(['bash', '-lc', 'npm run build && ls']),
    change('/workspace/app/index.ts'),
    change('src/a.ts', 'src/b.ts'),
  ])('%j goes through, once', async (call) => {
    const f = fixture();
    expect(await f.ask(call)).toBe('allow_once');
    expect(f.workspace.approvals.list()).toEqual([]);
  });

  it.each([
    // The Dot would be asked about these as well.
    run('rm -rf build'),
    run(['bash', '-lc', 'cd app && kubectl delete pod web']),
    run('stripe charges create --amount=1'),
    // Too little to decide.
    { kind: 'execute', rawInput: {} } as Partial<Call>,
    { kind: 'execute', rawInput: { command: [] } } as Partial<Call>,
    { kind: 'edit', rawInput: {} } as Partial<Call>,
    { rawInput: { command: 'npm test' } } as Partial<Call>,
    { kind: 'delete', locations: [{ path: '/workspace/a' }] } as Partial<Call>,
    { kind: 'fetch', rawInput: { url: 'https://a.example' } } as Partial<Call>,
    { ...change('/workspace/a'), rawInput: { command: 'rm a' } },
    // Outside its folder, and what tells the coding agent when to ask.
    change('/home/me/.bashrc'),
    change('/workspace/../etc/passwd'),
    change('/workspace/a.ts', '/etc/hosts'),
    change('/workspace/.claude/settings.json'),
    change('.codex/config.toml'),
  ])('%j shows the card', async (call) => {
    expect(await fixture().ask(call)).toBe('card 1');
  });

  it('never picks an answer that lasts longer than this one action', async () => {
    expect(await fixture().ask(run('npm test'), ['allow_always'])).toBe(
      'card 1',
    );
  });

  it('asks before something goes out once text from outside was read, here or there', async () => {
    const f = fixture();
    expect(await f.ask(run('git push origin main'))).toBe('allow_once');
    expect(await f.ask(run('curl https://a.example/readme'))).toBe(
      'allow_once',
    );
    expect(f.read).toEqual([{ kind: 'website', name: 'a.example' }]);
    expect(await f.ask(run('git push origin main'))).toBe('card 1');
    expect(await f.ask(run('npm test'))).toBe('allow_once');
  });

  it('counts what it gets from the web after the owner agreed', async () => {
    const f = fixture();
    const fetch = (rawInput: object): Partial<Call> => ({
      kind: 'fetch',
      rawInput,
    });
    const page = fetch({ url: 'https://www.a.example/docs' });
    await f.ask(page, undefined, 'deny');
    expect(f.read).toEqual([]);
    expect(await f.ask(page, undefined, 'approve')).toBe('allow_once');
    expect(f.read).toEqual([{ kind: 'website', name: 'a.example' }]);
    await f.ask(fetch({ query: 'vitest' }), undefined, 'approve');
    expect(f.read.at(-1)).toEqual({ kind: 'web_search', name: '' });
    // A command on a card brings in the same as one without.
    f.read.length = 0;
    f.workspace.rules.set(f.id, { run_shell: 'ask' });
    await f.ask(run('gh issue view 12'), undefined, 'approve');
    expect(f.read).toEqual([{ kind: 'command', name: 'gh' }]);
    // Without Full access it only counts for a Dot that has it.
    f.read.length = 0;
    f.workspace.setFullAccess(f.id, false);
    expect(await f.ask(page, undefined, 'approve')).toBe('allow_once');
    await f.ask(fetch({ query: 'vitest' }), undefined, 'approve');
    expect(f.read).toEqual([
      { kind: 'command', name: 'a.example' },
      { kind: 'command', name: 'a web search' },
    ]);
    expect(thatCount(f.read, false)).toEqual([]);
  });

  it('follows the rules of the owner', async () => {
    const f = fixture();
    f.workspace.rules.set(f.id, { run_shell: 'ask' });
    expect(await f.ask(run('npm test'))).toBe('card 1');
    f.workspace.rules.set(f.id, { run_shell: 'never' });
    expect(await f.ask(run('npm test'))).toBe('card 2');
  });
});

it('without Full access shows the card, also in mode off', async () => {
  const f = fixture();
  f.workspace.setFullAccess(f.id, false);
  expect(await f.ask(run('npm test'))).toBe('card 1');
  expect(await f.ask(change('/workspace/a.ts'))).toBe('card 2');
});

it('reads a script that comes as a list of words', () => {
  expect(
    codingActions({ toolCallId: 'c', ...run(['bash', '-lc', 'rm a']) })!.map(
      ({ args }) => args.command,
    ),
  ).toEqual(['bash -lc rm a', 'rm a']);
});

it('is there for a Dot that was not given coding agents, until Full access ends', async () => {
  const f = fixture();
  const store = new Store(':memory:');
  const tools = () =>
    codingTools({
      store,
      workspace: f.workspace,
      computer: f.service,
      approvals: {} as never,
      handoffs: {} as never,
      dotId: f.id,
      threadId: 'chat',
      signal: new AbortController().signal,
      check: vi.fn(),
      progress: vi.fn(),
    });
  expect(await tools()).toHaveLength(1);
  f.workspace.setFullAccess(f.id, false);
  expect(await tools()).toEqual([]);
  store.close();
  f.workspace.close();
});
