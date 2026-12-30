import type { DockerSetup } from './docker-setup.js';
import { ComputerService } from './computer-service.js';
import { ChannelService } from './channels/service.js';
import { defaultLimits } from './limits.js';
import { PageService } from './page-service.js';
import { PracticeService } from './practice-service.js';
import { LessonService } from './lessons/service.js';
import { SkillFromChat } from './skills/from-chat.js';
import { BookmarkService } from './bookmark-service.js';
import { BriefService } from './brief/service.js';
import { inboxSnapshot } from './inbox-routes.js';
import { ByHeart } from './by-heart/service.js';
import { Checks } from './checks/checks.js';
import { Managing } from './managing/service.js';
import { NewConnectors } from './new-connectors/new-connectors.js';
import { ConnectorWaiting } from './new-connectors/waiting.js';
import { searchRegistry } from './registry-client.js';
import { DotDeleting } from './dots/deleting.js';
import { OtherDots } from './dots/other-dots.js';
import { Writing } from './dots/writing.js';
import { TemporaryDots } from './dots/temporary.js';
import { trackRecord } from './dots/track-record.js';
import { RoleTries } from './managing/role-tries.js';
import { hasRun, interruptRuns } from './dots/stop-work.js';
import { Routines } from './routines/routines.js';
import { SigningService } from './signing/service.js';
import { ChatSummaries } from './chat-summary.js';
import { withAttachments } from './attachments.js';
import { textWriter, type Writer } from './practice-writer.js';
import type { ModelTokens } from '../shared/costs.js';
import { RunCosts } from './costs/run-costs.js';
import { identityOf } from './costs/turn-usage.js';
import { Handover } from './handover/service.js';
import { ownerTimeZone } from './owner-time.js';
import { ReminderService } from './reminders/service.js';
import { VoiceNotes } from './voice-notes/service.js';
import { LocalReader } from './local-reader/reader.js';
import { randomUUID } from 'node:crypto';
import {
  CopilotRuntime,
  createCopilotHonoHandler,
  type CopilotHonoApp,
} from '@copilotkit/runtime/v2';
import { Store } from './store.js';
import { WorkspaceStore } from './workspace.js';
import { DotAgent } from './dot-agent.js';
import { lastReplySince, runThreadTurn } from './headless.js';
import { setupStatus, type PlatformConfig } from './platform-config.js';
import { validateRuntimeScope } from './runtime-scope.js';
import { SqliteAgentRunner } from './sqlite-runner.js';
import { TurnRegistry } from './turn-registry.js';
import { ConnectorRegistry } from './connectors.js';
import { ConnectorOAuthService } from './connector-oauth.js';
import { ModelProviderRegistry } from './model-providers.js';
import { ResumeQueue } from './resume-queue.js';
import { ApprovalService } from './approval-service.js';
import { HandoffService } from './handoff-service.js';
import { createNotify, type Notify } from './notify.js';
import { TriggerService } from './trigger-service.js';
import { TeamService } from './team-service.js';
import { LaneService } from './lanes.js';
import { TeamRunService } from './teams/team-runs.js';
import { StaticReply, type StaticToolCall } from './teams/static-reply.js';
import { GroupChat } from './group-chat.js';
import { runConflict } from './group-routes.js';
import { included } from './mcp-tools.js';
import { EventBus } from './events.js';
import { tap, wireLiveEvents } from './live-wiring.js';
import { InboxService, type FinishedWork } from './inbox-service.js';
import { DotNotesService } from './dot-notes-service.js';
import type { DotAgentServices } from './dot-agent.js';
import type { Task, TurnMetadata } from '../shared/types.js';
import { readableAttachments } from '../shared/attachments.js';
import { replyAsMarkdown } from '../shared/reply-parts/as-text.js';
const DEFAULT_APPROVAL_TTL_MS = 7 * 24 * 3600_000;
const STOPPED_TURN = 'The owner stopped this turn.';

export class Platform {
  readonly channels: ChannelService;
  readonly pages: PageService;
  readonly computers: ComputerService;
  readonly runner: SqliteAgentRunner;
  readonly handler: CopilotHonoApp;
  readonly connectors: ConnectorRegistry;
  /** Browser sign-in for connectors; tokens live encrypted in workspace.connectorAuth. */
  readonly oauth: ConnectorOAuthService;
  /** Model providers: the `.env` one plus those stored (encrypted) in the workspace. */
  readonly models: ModelProviderRegistry;
  readonly resumes: ResumeQueue;
  readonly approvals: ApprovalService;
  readonly handoffs: HandoffService;
  readonly notify: Notify;
  readonly triggers: TriggerService;
  readonly team: TeamService;
  /** Messages between Dots. */
  readonly writing: Writing;
  private readonly otherDots: OtherDots;
  /** Named teams' runs: start_team_run, direct dispatch, results and cancel. */
  readonly teamRuns: TeamRunService;
  /** Work that one Dot does for another one: how it goes, Stop and Try again. */
  readonly lanes: LaneService;
  /** Set by the app, which has the runner: ends the background run of a task at once. */
  abortTask?: (taskId: string) => void;
  /** Chats whose call is over but not written down there yet. */
  private readonly callsEnding = new Set<string>();
  /** Group chats: participants, the baton tool and the relay cap. */
  readonly group: GroupChat;
  /** The owner's inbox: questions and the results of finished background work. */
  readonly inbox: InboxService;
  readonly reminders: ReminderService;
  readonly brief: BriefService;
  readonly voiceNotes: VoiceNotes;
  readonly localReader: LocalReader;
  /** What a Dot may propose for its note; the owner saves or discards in the inbox. */
  readonly dotNotes: DotNotesService;
  readonly practice: PracticeService;
  /** One model call that can only write text. */
  readonly write: Writer;
  readonly lessons: LessonService;
  readonly skillFromChat: SkillFromChat;
  readonly bookmarks: BookmarkService;
  /** The steps of repeating tasks that no longer need the model. */
  readonly byHeart: ByHeart;
  readonly checks: Checks;
  /** What Dots may change in FullDots itself. */
  readonly managing: Managing;
  /** The owner tries the role of a new Dot before they agree to it. */
  readonly roleTries: RoleTries;
  /** Dots that another one made for one job. */
  readonly temporaryDots: TemporaryDots;
  /** Dots that go on once a connector they asked for is connected. */
  private readonly waiting: ConnectorWaiting;
  /** Deleting a Dot, and bringing it back. */
  readonly deleting: DotDeleting;
  /** What the runs of a task cost, and the most one may use. */
  readonly runCosts: RunCosts;
  readonly signing: SigningService;
  /** Finds what the owner asks for again and again. */
  readonly handover: Handover;
  /** Keeps long chats within what a model can take. */
  readonly summaries: ChatSummaries;
  /** The live event feed (GET /api/events): ids and small enums only. */
  readonly events = new EventBus();
  constructor(
    readonly store: Store,
    readonly workspace: WorkspaceStore,
    readonly config: PlatformConfig,
    chatDatabase = ':memory:',
    readonly turns = new TurnRegistry(),
  ) {
    this.models = new ModelProviderRegistry(workspace.modelProviders, {
      env: config,
      processEnv: process.env,
      privateNames: workspace.privateNames,
      ...(config.publicOrigin ? { publicOrigin: config.publicOrigin } : {}),
    });
    this.computers = new ComputerService(
      workspace,
      config,
      () => store.settings().paused,
    );
    turns.setLookups({
      pendingApprovalThreads: () => workspace.approvals.pendingThreadIds(),
      waitingHandoffDots: () => workspace.handoffs.waitingDotIds(),
      openQuestionThreads: () => workspace.inbox.openQuestionThreadIds(),
    });
    this.computers.setHandoffs(workspace.handoffs);
    this.oauth = new ConnectorOAuthService({
      store: workspace.connectorAuth,
      publicOrigin: config.publicOrigin ?? 'http://127.0.0.1:4310',
      serverUrlFor: (id) => workspace.connectors.get(id)?.url,
    });
    this.connectors = new ConnectorRegistry(workspace.connectors, {
      oauth: this.oauth,
      authInfo: (id) => {
        const record = workspace.connectorAuth.get(id);
        return record ? { authorizedAt: record.authorizedAt } : undefined;
      },
      keys: workspace.connectorKeys,
      onConnected: () => this.waiting.settle(),
      allowStdio: !!config.connectorsAllowStdio,
      resultMaxChars: config.connectorResultMaxChars ?? 20_000,
    });
    this.team = new TeamService({
      workspace,
      store,
      resume: (marker) => void this.resumes.enqueue(marker, true),
      maxDepth: config.teamMaxDepth ?? 2,
      ...(config.teamMessagesMax
        ? { maxMessages: config.teamMessagesMax }
        : {}),
      lastReply: ({ id, childThreadId }) =>
        lastReplySince(this.runner.getThreadMessages(childThreadId), id),
      waitsForOwner: (threadId) => this.waitsForOwner(threadId),
      isWorking: (threadId) =>
        turns.isThreadRunning(threadId) || !!this.runner.liveRun(threadId),
    });
    this.group = new GroupChat({
      workspace,
      resume: (marker) => void this.resumes.enqueue(marker),
      relayMax: config.teamRelayMax ?? 4,
    });
    // A pause of the whole workspace holds background work back just like a pause of one Dot.
    const isPaused = (dotId: string, threadId?: string) =>
      store.settings().paused ||
      !!workspace.dot(dotId)?.paused ||
      // What a deleted Dot had to go on with waits, in case it comes back.
      workspace.isDeleted(dotId) ||
      (!!threadId && workspace.isDeletedChat(threadId));
    const taskOf = (threadId: string) =>
      workspace.team.newestIn(threadId)?.taskId ??
      workspace.threadTask(threadId);
    this.resumes = new ResumeQueue({
      store: workspace.resumes,
      registry: turns,
      inCall: (threadId) =>
        this.callsEnding.has(threadId) || workspace.hasLiveCall(threadId),
      onTurnFinished: (listener) =>
        this.events.subscribe('turn.finished', listener),
      batches: this.team.batches(config.teamResultBatchMs ?? 1500),
      isPaused,
      isDeleted: (dotId) => workspace.isDeleted(dotId),
      belongs: (marker) => {
        try {
          workspace.requireThread(marker.threadId, marker.dotId);
          return true;
        } catch {
          return false;
        }
      },
      isOverBudget: (dotId) => workspace.usage.overBudgetDots().includes(dotId),
      turn: (threadId, prompt, signal, metadata, dotId) =>
        this.turnAs(threadId, dotId, prompt, signal, metadata),
      onGiveUp: (marker, error) => {
        if (marker.kind === 'signing') this.signing.settle(marker.refId);
        // Work for another Dot that cannot go on has to end, or that one waits for ever.
        this.team.settle(
          marker.threadId,
          `It could not go on: ${error.slice(0, 200)}`,
        );
        workspace.computers.record({
          dotId: marker.dotId,
          threadId: marker.threadId,
          tool: `resume_${marker.kind}`,
          actor: 'agent',
          outcome: 'failed',
        });
      },
      onDelivered: (marker, text) => {
        if (marker.kind === 'signing') this.signing.settle(marker.refId);
        // The owner stopped the work that this turn went on with: what it had said by then is no result.
        const newest = workspace.team.newestIn(marker.threadId);
        const isStopped =
          newest?.status === 'stopped' &&
          (newest.finishedAt ?? 0) >= marker.createdAt;
        // Team results, answered questions and signed actions finish background work: the owner gets
        // the result. Not while other answers are to come, which make one more turn, nor in a chat that
        // works for another Dot: its result goes there.
        if (
          (marker.kind === 'delegation' ||
            marker.kind === 'question' ||
            marker.kind === 'signing' ||
            marker.kind === 'connector') &&
          !isStopped &&
          !this.team.isOpen(marker.threadId) &&
          !workspace.team.runningIn(marker.threadId)
        )
          this.inbox.finished({
            dotId: marker.dotId,
            threadId: marker.threadId,
            work: marker.kind,
            text,
          });
        // A chat between two Dots has a task for each message, and this turn can end the last one.
        const taskId = taskOf(marker.threadId);
        // A teammate that waited, for the owner or for another Dot, reports once its resumed turn is done.
        if (text)
          this.team.resumed(
            marker.threadId,
            text,
            this.waitsForOwner(marker.threadId),
          );
        else this.team.settle(marker.threadId, STOPPED_TURN);
        if (taskId)
          store.event(
            taskId,
            null,
            text
              ? `Resumed after the ${marker.kind}: ${text.slice(0, 500)}`
              : STOPPED_TURN,
          );
      },
    });
    const notify = createNotify(
      config.notifyWebhookUrl,
      fetch,
      console.error,
      config.publicOrigin,
    );
    this.notify = notify;
    this.inbox = new InboxService({
      inbox: workspace.inbox,
      resumes: this.resumes,
      dotName: (dotId) => workspace.dot(dotId)?.name,
      notify,
      savePage: ({ dotId, threadId }, page) => {
        const dot = workspace.dot(dotId);
        if (!dot) throw new Error('Its Dot no longer exists.');
        return workspace.pages.create(dot.spaceId, page, threadId, dotId);
      },
      changed: () => this.events.emit('inbox.changed', {}),
      waitsForOwner: (threadId) => this.waitsForOwner(threadId),
      attach: (threadId, itemId) => {
        workspace.assumptions.attach(threadId, itemId);
        workspace.receipts.attach(threadId, itemId);
      },
      redact: (text) => this.models.redact(text),
    });
    this.reminders = new ReminderService({
      reminders: workspace.reminders,
      timeZone: () => ownerTimeZone(store),
      notify,
      tellChannel: (...said) => this.channels.tell(...said),
      changed: () => this.events.emit('inbox.changed', {}),
    });
    this.brief = new BriefService({
      store: workspace.brief,
      records: () => ({
        unread: workspace.inbox
          .list('result')
          .filter(
            ({ readAt, dotId }) =>
              readAt === null && !workspace.isDeleted(dotId),
          ),
        tasks: store
          .tasks()
          .map((task) => ({
            ...task,
            threadId: workspace.taskThread(task.id) ?? null,
          }))
          .filter(({ id }) => !isPaused(workspace.taskDot(id) ?? '')),
        reminders: workspace.reminders.coming(),
      }),
      needsYou: () => inboxSnapshot(workspace).counts.needsYou,
      notify,
      changed: () => this.events.emit('inbox.changed', {}),
    });
    const limits = config.limits ?? defaultLimits;
    const write = (this.write = textWriter({
      models: this.models,
      maxTokens: limits.agentMaxTokens,
      usage: (dotId, used) => this.recordUsage(dotId, used),
    }));
    const documents = {
      workspace,
      write: textWriter({
        models: this.models,
        // A whole document, not a chat reply.
        maxTokens: Math.max(limits.agentMaxTokens, 4000),
        usage: (dotId, used) => this.recordUsage(dotId, used),
      }),
      // Nobody sees this wait, so it ends even when a Dot's turn has no limit.
      timeoutMs: Math.min(Math.max(limits.agentTurnMs, 180_000), 600_000),
    };
    this.practice = new PracticeService({
      ...documents,
      allPaused: () => store.settings().paused,
      changed: () => this.events.emit('workspace.changed', {}),
    });
    this.lessons = new LessonService({
      ...documents,
      settings: () => store.settings(),
    });
    this.skillFromChat = new SkillFromChat({
      ...documents,
      messages: (threadId) => this.runner.getThreadMessages(threadId),
      authors: (threadId) => this.runner.authors(threadId),
      contextTokens: (dot) =>
        this.models.contextLength(this.models.forDot(dot).resolved),
      allPaused: () => store.settings().paused,
    });
    this.bookmarks = new BookmarkService({
      workspace,
      write,
      messages: (threadId) => this.runner.getThreadMessages(threadId),
      allPaused: () => store.settings().paused,
      timeoutMs: 90_000,
      changed: () => this.events.emit('workspace.changed', {}),
    });
    this.localReader = new LocalReader({ models: this.models, write });
    this.voiceNotes = new VoiceNotes({
      notes: workspace.voiceNotes,
      dot: (id) => workspace.dot(id),
      write,
      reminders: this.reminders,
      pages: workspace.pages,
      timeZone: () => ownerTimeZone(store),
      changed: () => this.events.emit('inbox.changed', {}),
    });
    this.byHeart = new ByHeart({
      store: workspace.byHeart,
      repeats: (taskId) =>
        ['repeat', 'check'].includes(store.task(taskId)?.kind ?? ''),
      event: (taskId, text) => store.event(taskId, null, text),
      nameOf: (id) => workspace.nameOf(id),
    });
    this.checks = new Checks((taskId) => store.task(taskId)?.kind === 'check');
    this.runCosts = new RunCosts({
      tasks: store,
      usage: workspace.runUsage,
      costs: workspace.costs,
      modelOf: (taskId) => this.modelOfTask(taskId),
    });
    this.handover = new Handover({
      dismissed: workspace.dismissedRequests,
      // A branch begins with the same message as the chat it was copied from.
      conversations: () =>
        workspace.conversations().filter((chat) => !chat.branchedFrom),
      threads: () =>
        this.runner.listThreads().map(({ id, createdAt }) => ({
          id,
          createdAt: Date.parse(createdAt),
        })),
      messages: (threadId) => this.runner.getThreadMessages(threadId),
      known: () => [
        ...workspace.prompts.list().map(({ body }) => body),
        ...store
          .tasks()
          .filter(
            ({ kind, status }) =>
              ['repeat', 'goal', 'check'].includes(kind) &&
              status !== 'cancelled',
          )
          .map(({ prompt }) => prompt),
      ],
    });
    this.summaries = new ChatSummaries({
      store: workspace.summaries,
      write,
      limitTokens: limits.chatHistoryTokens,
      expand: (threadId, messages) =>
        withAttachments(
          messages,
          (id) => workspace.attachments.find(threadId, id),
          { images: false },
        ) as typeof messages,
      authorName: (threadId) => {
        const authors = this.runner.authors(threadId);
        return (messageId) => workspace.dot(authors[messageId] ?? '')?.name;
      },
      timeoutMs: 90_000,
      totalMs: 300_000,
      changed: () => this.events.emit('workspace.changed', {}),
      log: (line) => console.error(line),
    });
    this.dotNotes = new DotNotesService({
      notes: workspace.notes,
      inbox: workspace.inbox,
      dot: (dotId) => workspace.dot(dotId),
      changed: () => this.events.emit('inbox.changed', {}),
    });
    this.approvals = new ApprovalService({
      approvals: workspace.approvals,
      resumes: this.resumes,
      audit: workspace.computers,
      notify,
      ttlMs: config.approvalTtlMs ?? DEFAULT_APPROVAL_TTL_MS,
      taskOf,
      recordTaskEvent: (taskId, text) => store.event(taskId, null, text),
      expired: () => this.team.settleAll(),
      narrow: (approval, leftOut) => this.managing.narrow(approval, leftOut),
    });
    this.signing = new SigningService({
      store: workspace.signing,
      holds: (threadId) =>
        workspace
          .threadTasks(threadId)
          .some((taskId) => !!store.task(taskId)?.holdOutgoing),
      resumes: this.resumes,
      audit: workspace.computers,
      notify,
      dotName: (dotId) => workspace.dot(dotId)?.name,
      ttlMs: config.approvalTtlMs ?? DEFAULT_APPROVAL_TTL_MS,
      changed: () => this.events.emit('inbox.changed', {}),
    });
    this.waiting = new ConnectorWaiting({
      workspace,
      statusOf: (id) => this.connectors.view(id)?.status,
      isBusy: (dotId) => turns.isDotBusy(dotId) || isPaused(dotId),
      resume: (marker) => void this.resumes.enqueue(marker),
      changed: () => this.events.emit('workspace.changed', {}),
    });
    this.events.subscribe('turn.finished', () => this.waiting.settle());
    const routines = new Routines({
      store,
      workspace,
      timeZone: () => ownerTimeZone(store),
      // As the scheduler sees it: an open takeover holds up all the planned work of its Dot.
      waitsForOwner: (threadId, dotId) =>
        this.waitsForOwner(threadId) ||
        workspace.handoffs.waitingDotIds().includes(dotId),
    });
    this.managing = new Managing({
      areas: [
        routines,
        (this.otherDots = new OtherDots({
          workspace,
          deleting: () => this.deleting,
          connectors: (dotId) =>
            workspace.connectors.usable(dotId).flatMap((grant) => {
              const name = workspace.connectors.get(grant.connectorId)?.name;
              const known = this.connectors.toolsCached(grant.connectorId);
              const tools = known.filter((tool) => included(grant, tool));
              // While it is not connected, nobody knows its tools: then it may be more, not less.
              return name && (tools.length || !known.length)
                ? [
                    {
                      name,
                      writes:
                        !known.length || tools.some((tool) => !tool.readOnly),
                    },
                  ]
                : [];
            }),
          pause: (dotId, paused) => this.pauseDot(dotId, paused),
          routines,
          hasChats: (dotId) => {
            const chats = workspace.threadsOf(dotId);
            // A chat is stored when its turn is over, and the first one can take long.
            return (
              turns.isDotBusy(dotId) ||
              this.runner.listThreads().some(({ id }) => chats.includes(id))
            );
          },
          record: (dot, askerId) =>
            trackRecord({ store, workspace }, dot, askerId),
          changed: () => this.events.emit('workspace.changed', {}),
        })),
        new NewConnectors({
          workspace,
          statusOf: (id) => this.connectors.view(id)?.status,
          refresh: (id) => this.connectors.invalidate(id),
          ...(config.connectorsRegistrySearch
            ? { search: (service: string) => searchRegistry(service) }
            : {}),
          inEnv: (name) => !!process.env[name]?.trim(),
          allowStdio: !!config.connectorsAllowStdio,
          connectedApps: !!config.composioApiKey,
          goOnWhenConnected: (connectorId, by) =>
            workspace.connectorAsks.add({
              connectorId,
              dotId: by.dotId,
              threadId: by.threadId,
              approvalId: by.approvalId ?? '',
            }),
          changed: () => this.events.emit('workspace.changed', {}),
        }),
      ],
      changes: workspace.managedChanges,
      approvals: workspace.approvals,
      dotName: (dotId) => workspace.dot(dotId)?.name,
      workOf: (delegationId) => workspace.team.get(delegationId)?.work,
    });
    this.roleTries = new RoleTries({
      ...documents,
      web: config,
      settings: () => store.settings(),
      roleIn: (approval, id) => this.managing.roleIn(approval, id),
      changed: ({ id, threadId }) =>
        this.events.emit('approval.changed', { id, threadId }),
    });
    this.temporaryDots = new TemporaryDots({
      workspace,
      turns: this.turns,
      hasRun: (dotId) => hasRun(store, workspace, dotId),
      pause: (dotId) => void this.pauseDot(dotId, true),
      notify: this.notify,
      inbox: this.inbox,
      changed: () => this.events.emit('workspace.changed', {}),
    });
    // Its tokens are counted when a turn ends. At once, before the next work of that Dot can begin.
    turns.onRelease(() => this.temporaryDots.look());
    this.events.subscribe('task.changed', ({ status }) => {
      // A run that a crash cut off is noted in the middle of a claim. A pause there comes too late for
      // the task that is claimed next, which would then fail.
      if (status !== 'interrupted') this.temporaryDots.look();
    });
    this.handoffs = new HandoffService({
      handoffs: workspace.handoffs,
      computers: this.computers,
      resumes: this.resumes,
      audit: workspace.computers,
      notify,
    });
    this.triggers = new TriggerService({
      triggers: workspace.triggers,
      createEventTask: (trigger, prompt) => {
        const task = store.createTask(prompt, {
          kind: 'event',
          triggerId: trigger.id,
        });
        workspace.bindTask(task.id, trigger.threadId);
        workspace.outsideText.wasRead(trigger.threadId, [
          { kind: 'trigger', name: trigger.name },
        ]);
        return task.id;
      },
      connectors: this.connectors,
      isPaused,
      isDeleted: (dotId) => workspace.isDeleted(dotId),
      grantAllows: (dotId, connectorId, tool) => {
        const grant = workspace.connectors.usableGrant(dotId, connectorId);
        return !!grant && included(grant, tool);
      },
    });
    // Conversations are stored locally; no hosted thread service is involved.
    this.runner = new SqliteAgentRunner(chatDatabase);
    this.writing = new Writing({
      workspace,
      store,
      turns,
      runner: this.runner,
      team: this.team,
      approvals: workspace.approvals,
      dots: this.otherDots,
    });
    wireLiveEvents(this.events, {
      store,
      workspace,
      turns,
      runner: this.runner,
    });
    // A run whose process is gone cannot tell the owner that it was cut off.
    tap(store, 'recoverExpired', (ids) =>
      ids.forEach((id) => this.failedRun(store.task(id)!)),
    );
    this.events.subscribe('turn.started', ({ threadId, source }) =>
      this.team.started(threadId, source),
    );
    this.events.subscribe('task.changed', ({ taskId }) =>
      this.team.taskEnded(taskId),
    );
    // For example a turn of the owner's own, in a chat whose work had nothing left to wait for.
    this.events.subscribe('turn.finished', ({ threadId }) =>
      this.team.settle(threadId),
    );
    this.teamRuns = new TeamRunService({
      workspace,
      team: this.team,
      resume: (marker) => void this.resumes.enqueue(marker),
      cancelTask: (taskId) => void store.action(taskId, 'cancel'),
      // Direct team chats write the owner's message and the results without a model call.
      post: (message) => this.writeReply(message),
      onTurnFinished: (listener) =>
        this.events.subscribe('turn.finished', listener),
      turns,
      finished: (threadId, text) =>
        this.finishedWork(threadId, 'delegation', text),
      messages: (threadId) => this.runner.getThreadMessages(threadId),
      // A run log page landed in the team's Space: open pages and the sidebar refetch.
      logged: () => this.events.emit('workspace.changed', {}),
    });
    this.team.setRunHook((delegation) =>
      this.teamRuns.stepFinished(delegation),
    );
    this.lanes = new LaneService({
      workspace,
      store,
      turns,
      runner: this.runner,
      team: this.team,
      again: (message, batchKey) => this.writing.again(message, batchKey),
      dropRequests: (threadId) => this.dropRequests(threadId),
      abortTask: (taskId) => this.abortTask?.(taskId),
      cancelRuns: (threadId) => this.teamRuns.cancelThread(threadId),
    });
    this.deleting = new DotDeleting({
      workspace,
      store,
      runner: this.runner,
      turns,
      computers: this.computers,
      team: this.team,
      teamRuns: this.teamRuns,
      channels: () => this.channels,
      changed: () => {
        this.events.emit('workspace.changed', {});
        this.events.emit('inbox.changed', {});
        this.goOn();
      },
    });
    this.pages = new PageService(workspace, () => {
      this.requireReady();
      return {
        getOrCreateThread: async () => undefined,
        getThreadMessages: async ({ threadId }) => ({
          messages: this.runner.getThreadMessages(threadId),
        }),
      };
    });
    const runtime = new CopilotRuntime({
      runner: this.runner,
      identifyUser: async () => ({
        id: workspace.ownerId,
        name: 'FullDots owner',
      }),
      agents: async () =>
        Object.fromEntries(
          workspace
            .dots()
            .map((dot) => [
              dot.id,
              new DotAgent(store, workspace, config, dot.id, this.services()),
            ]),
        ),
    });
    this.handler = createCopilotHonoHandler({
      runtime,
      basePath: '/api/copilotkit',
      cors: { origin: [] },
    });
    this.channels = new ChannelService(this, chatDatabase);
  }
  setup() {
    return setupStatus(
      this.config,
      this.models.hasUsableDefault(),
      this.models.defaultLabel(),
    );
  }
  requireReady() {
    const missing = this.setup().missing;
    if (missing.length)
      throw new Error(`Setup required: ${missing.join(', ')}.`);
  }
  /** Set by the server entry on a local install: the guided Docker setup the owner and Dots can use. */
  dockerSetup?: DockerSetup;
  /** What every Dot turn shares: the turn lock, connectors, approvals and handoffs. */
  services(): DotAgentServices {
    return {
      turns: this.turns,
      connectors: this.connectors,
      approvals: this.approvals,
      handoffs: this.handoffs,
      models: this.models,
      summaries: this.summaries,
      byHeart: this.byHeart,
      checks: this.checks,
      signing: this.signing,
      managing: this.managing,
      writing: this.writing,
      usage: (dotId, used, taskId) => {
        this.recordUsage(dotId, used);
        if (taskId) this.runCosts.record(taskId, used);
      },
      team: this.team,
      teamRuns: this.teamRuns,
      group: this.group,
      questions: this.inbox,
      reminders: this.reminders,
      localReader: this.localReader,
      notes: this.dotNotes,
      history: {
        threads: () =>
          this.runner.listThreads().map((thread) => ({
            id: thread.id,
            updatedAt: Date.parse(thread.updatedAt),
          })),
        messages: (threadId) => this.runner.getThreadMessages(threadId),
        authors: (threadId) => this.runner.authors(threadId),
      },
      ...(this.computers.remoteComputers
        ? { remoteComputers: this.computers.remoteComputers }
        : {}),
      ...(this.dockerSetup ? { dockerSetup: this.dockerSetup } : {}),
      goals: {
        isOpenGoal: (taskId) => {
          const task = this.store.task(taskId);
          return task?.kind === 'goal' && !task.summary;
        },
        complete: (taskId, summary) =>
          !!this.store.completeGoal(taskId, summary),
      },
    };
  }
  /**
   * True while a thread waits for the owner: a pending approval, a waiting handoff, an open question. A
   * change of FullDots that waits for a yes does not count, and neither does what a deleted Dot asked.
   */
  waitsForOwner(threadId: string): boolean {
    const { approvals, handoffs, inbox } = this.workspace;
    return (
      approvals.pendingThreadIds().includes(threadId) ||
      handoffs
        .list({ status: 'waiting' })
        .some(
          (handoff) =>
            handoff.threadId === threadId &&
            !this.workspace.isDeleted(handoff.dotId),
        ) ||
      !!inbox.openQuestion(threadId)
    );
  }
  /** Records the result of a finished background turn in the inbox (never throws). */
  finishedWork(threadId: string, work: FinishedWork, text: string) {
    try {
      const { dotId } = this.workspace.requireThread(threadId);
      this.inbox.finished({ dotId, threadId, work, text });
    } catch (error) {
      console.error(
        'Inbox result skipped:',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
  /**
   * A run of a repeating task failed, or was cut off because FullDots stopped. The owner hears about it
   * once, at the first failure, and again only when the schedule is switched off (never throws).
   */
  failedRun(task: Task) {
    const off = task.nextRunAt === null;
    if (!task.failures || (task.failures > 1 && !off)) return;
    try {
      const threadId = this.workspace.taskThread(task.id);
      if (!threadId) return;
      const { dotId } = this.workspace.requireThread(threadId);
      this.inbox.failed({ dotId, threadId, task });
    } catch (error) {
      console.error(
        'Inbox notice about a failed run skipped:',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
  /** The model the Dot of a task works with now; undefined when it cannot be used. */
  private modelOfTask(taskId: string) {
    const dotId = this.workspace.taskDot(taskId);
    const dot = dotId && this.workspace.dot(dotId);
    try {
      return dot ? identityOf(this.models.forDot(dot).resolved) : undefined;
    } catch {
      return undefined;
    }
  }
  /** Adds a finished turn's tokens and warns the owner once a day when a Dot uses a lot. */
  recordUsage(dotId: string, used: readonly ModelTokens[], now = Date.now()) {
    const usage = this.workspace.usage;
    const total = usage.record(dotId, used, now);
    const budget = usage.budget(dotId);
    const warnAt = Math.min(
      this.config.dailyTokenWarn ?? 2_000_000,
      budget ?? Infinity,
    );
    if (total < warnAt || !usage.claimWarning(dotId, now)) return;
    const name = this.workspace.dot(dotId)?.name ?? 'A Dot';
    const reached = budget !== null && total >= budget;
    void this.notify({
      title: reached
        ? `${name} reached its daily token budget`
        : `${name} has used ${total.toLocaleString('en-US')} tokens today`,
      text: reached
        ? `Its background work waits until tomorrow (UTC). Chat still works. Budget: ${budget.toLocaleString('en-US')} tokens.`
        : `That is above the ${warnAt.toLocaleString('en-US')} token warning level. Check its scheduled work if this is unexpected.`,
      url: '/',
    });
  }
  async start() {
    // First, before the owner can begin a new one.
    this.workspace.closeOpenCalls('FullDots stopped during this call.');
    await this.connectors.start();
    await this.channels.start();
    this.approvals.startSweep();
    this.resumes.start();
    this.team.recover();
    this.teamRuns.recover();
    this.triggers.start();
    this.reminders.start();
    this.brief.start();
    this.deleting.start();
    this.temporaryDots.start();
  }
  /** A paused Dot stops what it does and starts nothing; resumed, it goes on with what waited. */
  pauseDot(dotId: string, paused: boolean) {
    const dot = this.workspace.setDotPaused(dotId, paused);
    if (paused) {
      this.turns.stop(dotId);
      interruptRuns(this.store, this.workspace, dotId, 'the Dot was paused');
    } else this.goOn();
    return dot;
  }
  /** The owner stopped the work of a conversation, so they are not asked for anything there any more. */
  dropRequests(threadId: string) {
    const { approvals, inbox } = this.workspace;
    approvals.close(threadId);
    const question = inbox.openQuestion(threadId);
    if (question) inbox.archive(question.id);
    this.handoffs.drop(threadId);
    this.events.emit('inbox.changed', {});
  }
  /**
   * The owner's Stop. Unlike `turns.stop`, it also ends what would start the same turn again, and the work
   * for another Dot that the turn belongs to, which would come back to that Dot as an answer.
   */
  stopTurn(dotId: string): boolean {
    const turn = this.turns.running().find((item) => item.dotId === dotId);
    if (!turn) return false;
    const { threadId, source } = turn;
    void this.runner.stop({ threadId });
    const row = this.workspace.team.runningIn(threadId);
    // What the owner asks for in the same chat themselves is not that work, and neither is a routine there or
    // what goes on from before a message that was not read yet.
    const goesOn = !['chat', 'task', 'trigger'].includes(source);
    if (goesOn) this.waiting.stopped(threadId);
    if (
      row?.childDotId === dotId &&
      goesOn &&
      this.store.task(row.taskId)?.status !== 'queued'
    )
      this.lanes.stop(row.id);
    this.turns.stop(dotId);
    return true;
  }
  /** The same for whatever runs in a chat. */
  async stopChat(threadId: string): Promise<boolean> {
    const turn = this.turns
      .running()
      .find((item) => item.threadId === threadId);
    return turn
      ? this.stopTurn(turn.dotId)
      : !!(await this.runner.stop({ threadId }));
  }
  /**
   * Keeps the answers of other Dots out of a chat until the call that ends there is written down. A turn
   * that reads one would be in the way, and the note about the call would be lost.
   */
  async beforeAnswers(threadId: string, write: () => Promise<void>) {
    this.callsEnding.add(threadId);
    try {
      await write();
    } finally {
      this.callsEnding.delete(threadId);
      this.resumes.wake();
    }
  }
  /** After a pause or a budget has ended: starts what waited for that. */
  goOn() {
    this.waiting.settle();
    this.resumes.wake();
  }
  /** Why a connector tool cannot be polled for this Dot; undefined when it can. */
  pollProblem(dotId: string, connectorId: string, toolName: string) {
    const connector = this.workspace.connectors.get(connectorId);
    if (!connector) return 'Connector not found.';
    const tool = this.connectors
      .toolsCached(connectorId)
      .find((item) => item.name === toolName);
    if (!tool)
      return 'That tool is not available. Check that the connector is connected.';
    if (!tool.readOnly) return 'Only read-only tools can be polled.';
    const grant = this.workspace.connectors.usableGrant(dotId, connectorId);
    if (!grant || !included(grant, tool))
      return 'This Dot may not use that tool. Choose it in its settings first, under What it may use.';
    return undefined;
  }
  async stop() {
    // Ends the ssh tunnels to the owner's servers that FullDots started.
    this.computers.remoteComputers?.stop();
    this.reminders.stop();
    this.brief.stop();
    this.deleting.stop();
    this.temporaryDots.stop();
    await this.channels.stop();
    // Open event streams first: they would otherwise hold the HTTP server's close.
    this.events.close();
    this.triggers.stop();
    this.bookmarks.stop();
    this.resumes.stop();
    this.approvals.stopSweep();
    await this.connectors.stop();
    this.runner.close();
  }
  async createConversation(dotId: string, title: string) {
    this.requireReady();
    if (!this.workspace.dot(dotId)) throw new Error('Dot not found.');
    return this.workspace.bindThread(randomUUID(), dotId, title);
  }
  async history(threadId: string): Promise<string> {
    this.requireReady();
    this.workspace.requireThread(threadId);
    return this.runner
      .getThreadMessages(threadId)
      .filter((message) => ['user', 'assistant'].includes(message.role))
      .slice(-12)
      .map(
        (message) =>
          `${message.role}: ${typeof message.content !== 'string' ? '' : message.role === 'user' ? readableAttachments(message.content) : replyAsMarkdown(message.content)}`,
      )
      .join('\n')
      .slice(-12000);
  }
  async handle(request: Request): Promise<Response> {
    let body: unknown;
    if (request.method !== 'GET' && request.method !== 'HEAD')
      body = await request
        .clone()
        .json()
        .catch(() => null);
    try {
      validateRuntimeScope(request, this.workspace, body);
    } catch (error) {
      return Response.json(
        {
          error:
            error instanceof Error
              ? error.message
              : 'Conversation scope denied.',
        },
        { status: 403 },
      );
    }
    const conflict = await runConflict(this, request, body);
    if (conflict) return conflict;
    return this.handler.fetch(request);
  }
  /** A server-side turn of the conversation's host Dot. */
  async turn(
    threadId: string,
    prompt: string,
    signal: AbortSignal,
    metadata?: TurnMetadata | Record<string, unknown>,
  ): Promise<string> {
    const thread = this.workspace.requireThread(threadId);
    return this.turnAs(threadId, thread.dotId, prompt, signal, metadata);
  }
  /** Writes a message of the owner and a ready answer into a conversation, without a model. */
  async writeReply(message: {
    threadId: string;
    dotId: string;
    text: string;
    reply: string;
    metadata?: TurnMetadata | Record<string, unknown>;
    toolCall?: StaticToolCall;
  }) {
    await runThreadTurn(
      this.runner,
      new StaticReply(message.reply, message.dotId, message.toolCall),
      message.threadId,
      message.text,
      AbortSignal.timeout(30_000),
      message.metadata,
    );
  }
  /**
   * A server-side turn of one Dot in a conversation: its host, or a participant of a group chat.
   * The Dot's own approval mode, rules, pause, budget and turn lock apply, as in any other turn.
   */
  async turnAs(
    threadId: string,
    dotId: string,
    prompt: string,
    signal: AbortSignal,
    metadata?: TurnMetadata | Record<string, unknown>,
  ): Promise<string> {
    this.requireReady();
    this.workspace.requireThread(threadId, dotId);
    const agent = new DotAgent(
      this.store,
      this.workspace,
      this.config,
      dotId,
      this.services(),
    );
    agent.agentId = dotId;
    return runThreadTurn(
      this.runner,
      agent,
      threadId,
      prompt,
      signal,
      metadata,
    );
  }
}
