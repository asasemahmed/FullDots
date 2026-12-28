// Deleting a Dot, bringing it back, and removing it for good. A deleted Dot keeps everything it has, but the
// stores no longer list it, so nothing starts it and nobody sees it. Only what others would miss it in is
// taken apart, and noted, so that it can be put back: its place in teams and its Slack or Telegram link.
import {
  DELETED_KEPT_DAYS,
  type DeletedDot,
  type DotBelongings,
  type RestoredDot,
} from '../../shared/deleted-dots.js';
import { isRoutineKind } from '../../shared/routine.js';
import type { ChannelService } from '../channels/service.js';
import type { ComputerService } from '../computer-service.js';
import { deleteTask } from '../routines/routines.js';
import { setupOf, type Store } from '../store.js';
import type { SqliteAgentRunner } from '../sqlite-runner.js';
import type { TeamService } from '../team-service.js';
import type { TeamRunService } from '../teams/team-runs.js';
import type { TurnRegistry } from '../turn-registry.js';
import type { WorkspaceStore } from '../workspace.js';
import { interruptRuns } from './stop-work.js';

/** How often FullDots looks for Dots whose time is up. */
const LOOK_MS = 6 * 3_600_000;

/** Why a Dot cannot be deleted or brought back, in a sentence for the owner. */
export class DotDeletingError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 409 = 409,
  ) {
    super(message);
  }
}

export interface DotDeletingDeps {
  workspace: WorkspaceStore;
  store: Store;
  runner: Pick<SqliteAgentRunner, 'deleteThread'>;
  turns: Pick<TurnRegistry, 'running' | 'stop'>;
  computers: Pick<ComputerService, 'configuredFor' | 'halt'>;
  team: Pick<TeamService, 'cancelFrom' | 'chatDeleted'>;
  teamRuns: Pick<TeamRunService, 'cancelThread'>;
  channels: () => Pick<ChannelService, 'settings' | 'release' | 'takeBack'>;
  changed: () => void;
  now?: () => number;
}

const CHANNEL_NAMES = { slack: 'Slack', telegram: 'Telegram' } as const;

export class DotDeleting {
  private timer?: ReturnType<typeof setInterval>;
  constructor(private deps: DotDeletingDeps) {}

  private now = () => (this.deps.now ?? Date.now)();

  belongings(id: string): DotBelongings {
    const { workspace, store, turns } = this.deps;
    this.known(id);
    return {
      chats: workspace.threadsOf(id).length,
      routines: store
        .tasks()
        .filter(
          (task) =>
            isRoutineKind(task.kind) &&
            ['on', 'paused'].includes(setupOf(task).state) &&
            workspace.taskDot(task.id) === id,
        ).length,
      triggers: workspace.triggers.list().filter(({ dotId }) => dotId === id)
        .length,
      leads: workspace.teams.ledBy(id).map(({ name }) => name),
      channels: this.answersIn(id).map((channel) => CHANNEL_NAMES[channel]),
      working: turns.running().some(({ dotId }) => dotId === id),
      computer: workspace.computers.has(id),
    };
  }

  private answersIn = (id: string) =>
    this.deps
      .channels()
      .settings()
      .filter(({ enabled, dotId }) => enabled && dotId === id)
      .map(({ provider }) => provider);

  /** Why it cannot be deleted now; undefined when it can. */
  problem(id: string): string | undefined {
    const { workspace } = this.deps;
    if (workspace.dots().length < 2)
      return 'This is your only Dot. Create another one first.';
    return workspace.threadsOf(id).some((chat) => workspace.hasLiveCall(chat))
      ? 'You are in a call with this Dot. End the call first.'
      : undefined;
  }

  delete(id: string) {
    const { workspace, store, turns, team, teamRuns, computers, channels } =
      this.deps;
    this.known(id);
    const problem = this.problem(id);
    if (problem) throw new DotDeletingError(problem);
    // Before it is out of sight, while the computer service still knows it.
    if (workspace.computers.has(id) && computers.configuredFor(id))
      void computers.halt(id).catch((error: unknown) => {
        console.error(
          'The computer of a deleted Dot is still running:',
          error instanceof Error ? error.message : 'unknown error',
        );
      });
    turns.stop(id);
    const chats = workspace.threadsOf(id);
    // Others can be at work in its chats.
    for (const turn of turns.running())
      if (chats.includes(turn.threadId)) turns.stop(turn.dotId);
    interruptRuns(store, workspace, id, 'the Dot was deleted');
    for (const chat of chats) {
      teamRuns.cancelThread(chat);
      team.cancelFrom(chat);
      team.chatDeleted(chat, 'The owner deleted this Dot.');
    }
    const places = workspace.teams.placesOf(id);
    workspace.teams.dotRemoved(id);
    const left = { places, channels: this.answersIn(id) };
    workspace.hideDot(id, left, this.now());
    channels().release(id);
    this.deps.changed();
  }

  /**
   * With its chats, its work, its place in the teams and its Slack or Telegram link. What came due meanwhile
   * runs once.
   */
  restore(id: string): RestoredDot {
    const { workspace, channels } = this.deps;
    const left = workspace.showDot(id);
    if (!left)
      throw new DotDeletingError('This Dot is not here any more.', 404);
    workspace.teams.takeBack(id, left.places);
    const stillOff = (left.channels ?? []).filter(
      (channel) => !channels().takeBack(id, channel),
    );
    this.deps.changed();
    return { stillOff: stillOff.map((channel) => CHANNEL_NAMES[channel]) };
  }

  list(): DeletedDot[] {
    const { workspace } = this.deps;
    return workspace.deletedDots().map((dot) => ({
      ...dot,
      computer: workspace.computers.has(dot.id),
    }));
  }

  /** Removes a deleted Dot with its chats, its work and everything else it had. */
  erase(id: string) {
    const { workspace } = this.deps;
    if (!workspace.isDeleted(id))
      throw new DotDeletingError('This Dot is not here any more.', 404);
    workspace.startErasing(id);
    this.finishErasing(id);
  }

  /** What it does not finish, because a chat is still being written or FullDots is closed, it does later. */
  private finishErasing(id: string) {
    const { workspace, store, runner, changed } = this.deps;
    try {
      for (const chat of workspace.threadsOf(id)) {
        // First, because it refuses while a reply is still coming in.
        runner.deleteThread(chat);
        for (const task of workspace.threadTasks(chat))
          deleteTask({ store, workspace }, task);
      }
      workspace.eraseDot(id);
    } catch (error) {
      console.error(
        'A deleted Dot could not be removed yet:',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
    changed();
  }

  /** Erases every Dot that was deleted long enough ago. */
  eraseOld() {
    const until = this.now() - DELETED_KEPT_DAYS * 86_400_000;
    for (const id of this.deps.workspace.dotsToErase(until)) this.erase(id);
  }

  start() {
    this.eraseOld();
    this.timer = setInterval(() => this.eraseOld(), LOOK_MS);
    this.timer.unref();
  }

  stop() {
    clearInterval(this.timer);
  }

  private known(id: string) {
    if (!this.deps.workspace.dot(id))
      throw new DotDeletingError('Dot not found.', 404);
  }
}
