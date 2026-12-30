// A hand-off whose task ends outside the teammate's own turn (cancelled in the task list, its chat
// deleted, the server gone) still ends, tells the Dot that asked, and lets a team run finish.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/server/app.js';
import { Platform } from '../src/server/platform.js';
import type { PlatformConfig } from '../src/server/platform-config.js';
import { Runner } from '../src/server/runner.js';
import { Store } from '../src/server/store.js';
import { WorkspaceStore } from '../src/server/workspace.js';

const TOKEN = 'stuck-handoffs-owner-token-0123456789';
const config: PlatformConfig = {
  apiKey: 'fixture',
  model: 'custom-model',
  baseUrl: 'https://unused.invalid/v1',
  voiceName: 'marin',
};

const cleanups: Array<() => unknown> = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.restoreAllMocks();
});

function setup() {
  const store = new Store(':memory:');
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const space = workspace.spaces()[0].id;
  const lead = workspace.dots()[0];
  const scout = workspace.createDot(space, 'Scout', 'Research.', true, true);
  const writer = workspace.createDot(space, 'Writer', 'Writes.', true, true);
  workspace.team.setDelegates(lead.id, [scout.id, writer.id]);
  workspace.team.setDelegates(scout.id, [writer.id]);
  workspace.bindThread('lead-thread', lead.id, 'Launch');
  const platform = new Platform(store, workspace, config);
  // What the lead would be told, without running its turn.
  const enqueued = vi
    .spyOn(platform.resumes, 'enqueue')
    .mockImplementation(((marker: unknown) => marker) as never);
  const research = { mode: 'sample' as const, baseUrl: '' };
  const runner = new Runner(store, research);
  const app = createApp({
    store,
    runner,
    config: research,
    ownerToken: TOKEN,
    platform,
  });
  cleanups.push(async () => {
    await platform.stop();
    store.close();
    workspace.close();
  });
  const call = (path: string, method: string, body: unknown = {}) =>
    app.request(`/api${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
  const hand = (to: string, fromDotId = lead.id, threadId = 'lead-thread') =>
    platform.team.delegate({
      fromDotId,
      threadId,
      to,
      brief: 'Research the launch carefully.',
      deliverable: 'Notes.',
    });
  const told = () => enqueued.mock.calls.map(([marker]) => marker.prompt);
  return { store, workspace, platform, call, hand, told, lead, scout, writer };
}

/** A team of Scout and Writer with a run in which Scout is done and Writer still works. */
function teamRun(s: ReturnType<typeof setup>) {
  const team = s.workspace.teams.create({
    name: 'Crew',
    emoji: '🚀',
    color: 'coral',
    leadDotId: s.lead.id,
    members: [
      { dotId: s.scout.id, role: 'Research' },
      { dotId: s.writer.id, role: 'Writing' },
    ],
  });
  const run = s.platform.teamRuns.startFromBriefs(team, 'lead-thread', {
    shared: 'Prepare the launch notes.',
  });
  const of = (dotId: string) =>
    s.workspace.team
      .forParent('lead-thread')
      .find((delegation) => delegation.childDotId === dotId)!;
  s.platform.team.completed(of(s.scout.id).taskId, 'Three competitors.');
  expect(s.workspace.teams.run(run.id)!.status).toBe('running');
  return { run, waiting: of(s.writer.id) };
}

describe('a hand-off that ends outside its own turn', () => {
  it('ends when the owner cancels its task, and the team run gives the lead the rest', async () => {
    const s = setup();
    const { run, waiting } = teamRun(s);
    const response = await s.call(`/tasks/${waiting.taskId}/actions`, 'POST', {
      action: 'cancel',
    });
    expect(response.status).toBe(200);
    expect(s.workspace.team.get(waiting.id)).toMatchObject({
      status: 'failed',
      result: 'The owner cancelled this work.',
    });
    expect(s.workspace.teams.run(run.id)!.status).toBe('done');
    expect(s.told()).toHaveLength(1);
    expect(s.told()[0]).toContain('Three competitors.');
    expect(s.told()[0]).toContain('The owner cancelled this work.');
  });

  it("ends when the teammate's chat is deleted", async () => {
    const s = setup();
    const { run, waiting } = teamRun(s);
    const response = await s.call(
      `/conversations/${waiting.childThreadId}`,
      'DELETE',
    );
    expect(response.status).toBe(200);
    expect(s.workspace.team.get(waiting.id)!.status).toBe('failed');
    expect(s.store.task(waiting.taskId)!.status).toBe('cancelled');
    expect(s.workspace.teams.run(run.id)!.status).toBe('done');
    expect(s.told()).toHaveLength(1);
    expect(s.told()[0]).toContain('deleted the conversation');
  });

  it('ends once the lease of a crashed run is over, and can be tried again', async () => {
    const s = setup();
    const delegation = s.hand('Scout');
    // The server that claimed the task is gone; the next one finds nothing else to do.
    expect(s.store.claim(Date.now(), 1_000)!.id).toBe(delegation.taskId);
    expect(s.store.claim(Date.now() + 2_000)).toBeNull();
    expect(s.store.task(delegation.taskId)!.status).toBe('interrupted');
    expect(s.workspace.team.get(delegation.id)!.status).toBe('failed');
    expect(s.told()).toHaveLength(1);
    // The reason that is stored with the task, without what it tells the owner to do.
    expect(s.told()[0]).toContain('(FullDots stopped during this run.)');
    const retry = await s.call(`/delegations/${delegation.id}/retry`, 'POST');
    expect(retry.status).toBe(201);
  });

  it('finds hand-offs that were already stuck when the server starts', async () => {
    const s = setup();
    const cancelled = s.hand('Scout');
    const orphan = s.hand('Writer');
    const working = s.hand('Writer');
    // As an earlier version left them: the change was made with nobody listening.
    const quiet = vi
      .spyOn(s.platform.events, 'emit')
      .mockImplementation(() => undefined as never);
    s.store.action(cancelled.taskId, 'cancel');
    s.workspace.deleteThread(orphan.childThreadId);
    quiet.mockRestore();
    expect(s.workspace.team.get(cancelled.id)!.status).toBe('running');
    await s.platform.start();
    expect(s.workspace.team.get(cancelled.id)!.status).toBe('failed');
    expect(s.workspace.team.get(orphan.id)!.status).toBe('failed');
    expect(s.workspace.team.get(working.id)!.status).toBe('running');
    expect(s.told()).toHaveLength(2);
  });

  it('stops what a hand-off handed on when the chat at the top is deleted', async () => {
    const s = setup();
    const first = s.hand('Scout');
    const below = s.hand('Writer', s.scout.id, first.childThreadId);
    const response = await s.call('/conversations/lead-thread', 'DELETE');
    expect(response.status).toBe(200);
    for (const delegation of [first, below]) {
      expect(s.workspace.team.get(delegation.id)!.status).toBe('failed');
      expect(s.store.task(delegation.taskId)!.status).toBe('cancelled');
    }
    // Nobody is left to tell.
    expect(s.told()).toEqual([]);
  });

  it('stays open while its task is paused, queued again or waiting for the owner', () => {
    const s = setup();
    const delegation = s.hand('Scout');
    s.store.action(delegation.taskId, 'pause');
    s.store.action(delegation.taskId, 'run');
    const claim = s.store.claim()!;
    s.store.release(claim, 'The Dot was busy.');
    const again = s.store.claim()!;
    s.store.finish(again, { text: 'Waiting.', sources: [], sample: false });
    expect(s.workspace.team.get(delegation.id)!.status).toBe('running');
    expect(s.told()).toEqual([]);
  });
});

describe('results that arrive while the server stops', () => {
  it('are stored for the next start instead of starting a turn', async () => {
    const s = setup();
    vi.mocked(s.platform.resumes.enqueue).mockRestore();
    const turn = vi.spyOn(s.platform, 'turnAs').mockResolvedValue('ok');
    const settle = () => new Promise((resolve) => setTimeout(resolve, 50));
    s.platform.team.failed(s.hand('Scout').taskId, 'Broken.');
    await settle();
    expect(turn).toHaveBeenCalledOnce();
    s.platform.resumes.stop();
    s.platform.team.failed(s.hand('Scout').taskId, 'The server stopped.');
    await settle();
    expect(turn).toHaveBeenCalledOnce();
    expect(s.workspace.resumes.all()).toHaveLength(1);
    s.platform.resumes.start();
    await settle();
    expect(turn).toHaveBeenCalledTimes(2);
  });
});
