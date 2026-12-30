import { afterEach, describe, expect, it, vi } from 'vitest';
import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import type { RunAgentInput } from '@ag-ui/core';
import { lastValueFrom, toArray } from 'rxjs';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';
import { Platform } from '../src/server/platform.js';
import { createApp } from '../src/server/app.js';
import { Runner } from '../src/server/runner.js';
import { DotAgent } from '../src/server/dot-agent.js';
import { ResumeStore } from '../src/server/resume-store.js';
import { ResumeQueue } from '../src/server/resume-queue.js';
import { TurnRegistry } from '../src/server/turn-registry.js';
import { TriggerStore } from '../src/server/trigger-store.js';
import { TriggerService } from '../src/server/trigger-service.js';
import type { PlatformConfig } from '../src/server/platform-config.js';

const closers: Array<{ close(): void }> = [];
afterEach(() => {
  vi.restoreAllMocks();
  closers.splice(0).forEach((closer) => closer.close());
});

const config: PlatformConfig = {
  apiKey: 'fixture',
  model: 'custom-model',
  baseUrl: 'https://unused.invalid/v1',
  voiceName: 'marin',
};
const json = (method: string, body: unknown) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

function setup() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  closers.push(store, workspace);
  const platform = new Platform(store, workspace, config);
  const app = createApp({
    store,
    runner: new Runner(store, { mode: 'sample', baseUrl: '' }),
    config: { mode: 'sample', baseUrl: '' },
    platform,
  });
  return { store, workspace, platform, app, dot: workspace.dots()[0] };
}

describe('pausing one Dot', () => {
  it('pauses and resumes through the API', async () => {
    const { app, workspace, dot } = setup();
    const paused = await app.request(
      `/api/dots/${dot.id}/pause`,
      json('POST', { paused: true }),
    );
    expect(paused.status).toBe(200);
    expect(((await paused.json()) as { paused: boolean }).paused).toBe(true);
    expect(workspace.pausedDotIds()).toEqual([dot.id]);
    await app.request(
      `/api/dots/${dot.id}/pause`,
      json('POST', { paused: false }),
    );
    expect(workspace.dot(dot.id)!.paused).toBe(false);
    expect(
      (
        await app.request(
          '/api/dots/nope/pause',
          json('POST', { paused: true }),
        )
      ).status,
    ).toBe(404);
    expect(
      (await app.request(`/api/dots/${dot.id}/pause`, json('POST', {}))).status,
    ).toBe(400);
  });

  it('interrupts the background runs of the paused Dot only', async () => {
    const { app, store, workspace, dot } = setup();
    const other = workspace.createDot(
      dot.spaceId,
      'Other',
      'Help.',
      true,
      true,
    );
    workspace.bindThread('mine', dot.id, 'Mine');
    workspace.bindThread('theirs', other.id, 'Theirs');
    const mine = store.createTask('Mine');
    const theirs = store.createTask('Theirs');
    workspace.bindTask(mine.id, 'mine');
    workspace.bindTask(theirs.id, 'theirs');
    store.claim();
    store.claim();
    await app.request(
      `/api/dots/${dot.id}/pause`,
      json('POST', { paused: true }),
    );
    expect(store.task(mine.id)!.status).toBe('interrupted');
    expect(store.task(mine.id)!.error).toContain('the Dot was paused');
    expect(store.task(theirs.id)!.status).toBe('running');
  });

  it('refuses a turn with a clear reason', async () => {
    const { store, workspace, dot } = setup();
    workspace.bindThread('thread', dot.id, 'Chat');
    workspace.setDotPaused(dot.id, true);
    const fetch = vi.spyOn(globalThis, 'fetch');
    const agent = new DotAgent(store, workspace, config, dot.id);
    const input: RunAgentInput = {
      threadId: 'thread',
      runId: 'run',
      state: {},
      context: [],
      messages: [{ id: 'u', role: 'user', content: 'Hello' }],
      tools: [],
      forwardedProps: {},
    };
    const events = await lastValueFrom(agent.run(input).pipe(toArray()));
    expect(JSON.stringify(events)).toContain(`${dot.name} is paused`);
    // No model request was made (telemetry is switched off by privacy.ts in the real server).
    expect(
      fetch.mock.calls.filter((c) =>
        String(c[0]).startsWith('https://unused.invalid'),
      ),
    ).toEqual([]);
  });

  it('defers resume turns until the Dot is resumed', async () => {
    const db = new DatabaseSync(':memory:');
    const resumes = new ResumeStore(db);
    let paused = true;
    const turn = vi.fn().mockResolvedValue('done');
    const queue = new ResumeQueue({
      store: resumes,
      registry: new TurnRegistry(),
      turn,
      isPaused: () => paused,
      sweepMs: 3_600_000,
    });
    const marker = resumes.add({
      kind: 'approval',
      refId: 'a1',
      threadId: 't1',
      dotId: 'scout',
      prompt: 'Go on.',
      source: 'approval',
    });
    expect(await queue.attempt(marker.id)).toBe('deferred');
    expect(turn).not.toHaveBeenCalled();
    paused = false;
    expect(await queue.attempt(marker.id)).toBe('delivered');
    queue.stop();
  });

  it.each(['the workspace', 'the Dot'] as const)(
    'keeps an approval given while %s is paused, and uses it when the pause ends',
    async (what) => {
      const { app, workspace, platform, dot } = setup();
      workspace.bindThread('thread', dot.id, 'Chat');
      const turn = vi.spyOn(platform, 'turnAs').mockResolvedValue('done');
      const pause = (paused: boolean) =>
        what === 'the Dot'
          ? app.request(`/api/dots/${dot.id}/pause`, json('POST', { paused }))
          : app.request('/api/settings', json('PATCH', { paused }));
      const approval = platform.approvals.request({
        dotId: dot.id,
        threadId: 'thread',
        toolCallId: 'call',
        tool: 'computer_exec',
        argsHash: 'hash',
        summary: 'Dot wants to run a shell command',
        argsRedacted: 'npm test',
      });
      expect((await pause(true)).status).toBe(200);
      const decided = await app.request(
        `/api/approvals/${approval.id}`,
        json('POST', { decision: 'approve' }),
      );
      expect(decided.status).toBe(200);
      // More tries than a failing resume gets before it is given up.
      for (let i = 0; i < 12; i++) {
        const [marker] = workspace.resumes.all();
        expect(await platform.resumes.attempt(marker!.id)).toBe('deferred');
      }
      expect(turn).not.toHaveBeenCalled();
      expect(workspace.resumes.all()).toMatchObject([{ attempts: 0 }]);
      expect(workspace.approvals.get(approval.id)!.status).toBe('approved');

      // No sweep runs in this test: the end of the pause itself starts the turn.
      expect((await pause(false)).status).toBe(200);
      await vi.waitFor(() => expect(workspace.resumes.all()).toEqual([]));
      expect(turn).toHaveBeenCalledTimes(1);
    },
  );

  it('holds polls back while the workspace is paused', async () => {
    const { store, workspace, platform, dot } = setup();
    workspace.bindThread('thread', dot.id, 'Chat');
    const call = vi.spyOn(platform.connectors, 'call');
    platform.triggers.create({
      dotId: dot.id,
      threadId: 'thread',
      kind: 'poll',
      name: 'Poll',
      prompt: 'Check.',
      connectorId: 'c',
      tool: 'list',
    });
    const before = workspace.triggers.duePolls(1_000);
    expect(before).toHaveLength(1);
    store.updateSettings({ paused: true });
    await platform.triggers.pollDue(1_000);
    expect(call).not.toHaveBeenCalled();
    // Still due as before: the skipped poll was not counted as a failed one.
    expect(workspace.triggers.duePolls(1_000)).toEqual(before);
  });

  it('skips polls of a paused Dot', async () => {
    const call = vi.fn();
    const triggers = new TriggerService({
      triggers: new TriggerStore(new DatabaseSync(':memory:'), randomBytes(32)),
      createEventTask: () => 'task',
      connectors: { call, toolsCached: () => [] },
      isPaused: () => true,
    });
    triggers.create({
      dotId: 'scout',
      threadId: 't',
      kind: 'poll',
      name: 'Poll',
      prompt: 'Check.',
      connectorId: 'c',
      tool: 'list',
    });
    await triggers.pollDue(1_000);
    expect(call).not.toHaveBeenCalled();
  });
});
