import { computerRoutes } from './computer-routes.js';
import { channelRoutes } from './channels/routes.js';
import { codingRoutes } from './agents/coding-routes.js';
import { dockerSetupRoutes } from './docker-setup-routes.js';
import type { DockerSetup } from './docker-setup.js';
import { computerReplayRoutes } from './computer-replay-routes.js';
import { connectorRoutes } from './connector-routes.js';
import { connectRoutes } from './new-connectors/routes.js';
import { composioRoutes } from './composio-routes.js';
import { connectorAuthRoutes } from './connector-auth-routes.js';
import { modelSignInRoutes } from './model-sign-in/routes.js';
import { ModelSignIn, SIGN_IN_CALLBACK_PATH } from './model-sign-in/service.js';
import { modelProviderRoutes } from './model-provider-routes.js';
import { isTimeZone } from '../shared/clock-schedule.js';
import { wasProposed } from './schedules/propose.js';
import { TOPIC_MAX, TOPICS_MAX } from '../shared/first-try.js';
import { connectorPresets } from '../shared/connector-presets.js';
import { approvalRoutes } from './approval-routes.js';
import { usageRoutes } from './usage-routes.js';
import { hookRoutes, triggerRoutes } from './trigger-routes.js';
import { teamRoutes } from './team-routes.js';
import { laneRoutes } from './lane-routes.js';
import { namedTeamRoutes } from './teams/named-team-routes.js';
import { teamGroups } from './teams/team-groups.js';
import { groupRoutes } from './group-routes.js';
import { ruleRoutes } from './rule-routes.js';
import { outsideTextRoutes } from './outside-text/routes.js';
import { dotDraftRoutes } from './dot-draft.js';
import { dotPackRoutes } from './dot-pack-routes.js';
import { promptRoutes } from './prompt-routes.js';
import { skillRoutes } from './skills/routes.js';
import { searchRoutes } from './search-routes.js';
import { messageActionRoutes } from './message-action-routes.js';
import { turnRoutes } from './turn-routes.js';
import { dotRoutes } from './dots/routes.js';
import { interruptRuns } from './dots/stop-work.js';
import { readBefore } from './managing/area.js';
import { liveRoutes, workspaceChanges } from './live-routes.js';
import { inboxRoutes } from './inbox-routes.js';
import { dotNotesRoutes } from './dot-notes-routes.js';
import { assumptionRoutes } from './assumption-routes.js';
import { bookmarkRoutes } from './bookmark-routes.js';
import { briefRoutes } from './brief/routes.js';
import { byHeartRoutes } from './by-heart/routes.js';
import { clockInput } from './clock-input.js';
import { checkProblem } from './checks/checks.js';
import { runCostRoutes } from './costs/run-cost-routes.js';
import { handoverRoutes } from './handover/routes.js';
import { receiptRoutes } from './receipt/routes.js';
import { reminderRoutes } from './reminders/routes.js';
import { isRoutineKind } from '../shared/routine.js';
import type { Task } from '../shared/types.js';
import { signingRoutes } from './signing/routes.js';
import { deleteTask } from './routines/routines.js';
import { privateNameRoutes } from './private-names/routes.js';
import { voiceNoteRoutes } from './voice-notes/routes.js';
import { exportRoutes } from './export-routes.js';
import {
  IMPORT_BODY_BYTES,
  importRoutes,
  isImportUpload,
} from './chat-import.js';
import { pictureRoutes } from './picture-search.js';
import {
  ATTACHMENT_BODY_BYTES,
  attachmentRoutes,
  isAttachmentUpload,
} from './attachment-routes.js';
import { missionRoutes } from './mission.js';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { timingSafeEqual } from 'node:crypto';
import { PREVIEW_PATH, filePreviewRoutes } from './file-previews.js';
import { z } from 'zod';
import { Store } from './store.js';
import { Runner } from './runner.js';
import { configured, type Config } from './research.js';
import type { Platform } from './platform.js';
import { VoiceService } from './voice.js';
import { workspaceRoutes } from './workspace-routes.js';
import { originAllowed } from './origins.js';
const interval = z.number().int().min(60).max(31_536_000).nullable();
export interface AppOptions {
  store: Store;
  runner: Runner;
  config: Config;
  ownerToken?: string;
  origin?: string;
  platform?: Platform;
  /** Guided Docker setup for Dot computers; only offered to a local owner. */
  dockerSetup?: DockerSetup;
}
export function createApp({
  store,
  runner,
  config,
  ownerToken,
  origin,
  platform,
  dockerSetup,
}: AppOptions) {
  const app = new Hono();
  // Webhooks first: they carry their own secret and limits instead of the owner checks below.
  if (platform)
    app.route(
      '/api',
      hookRoutes({ triggers: platform.triggers, ownerToken, origin }),
    );
  const tooLarge = (c: Context) =>
    c.json({ error: 'Request is too large.' }, 413);
  const generalLimit = bodyLimit({
    // Leave room for the largest computer file write (UTF-8, JSON-encoded).
    maxSize: Math.max(
      1_000_000,
      (platform?.config.limits?.fileChars ?? 0) * 4 + 64_000,
    ),
    onError: tooLarge,
  });
  // A file kept in a Space arrives as base64 JSON, a third larger than the file itself.
  const fileBytes = platform?.config.limits?.spaceFileBytes ?? 10_485_760;
  const uploadLimit = bodyLimit({
    maxSize: Math.ceil((fileBytes * 4) / 3) + 64_000,
    onError: (c) =>
      c.json(
        {
          error: `Files can be at most ${Math.floor(fileBytes / 1024 / 1024)} MB. Raise SPACE_FILE_MAX_MB to allow more.`,
        },
        413,
      ),
  });
  const isUpload = (c: Context) =>
    c.req.method === 'POST' && /^\/api\/spaces\/[^/]+\/files$/.test(c.req.path);
  const attachmentLimit = bodyLimit({
    maxSize: ATTACHMENT_BODY_BYTES,
    onError: (c) =>
      c.json({ error: 'The file is too large to attach to a message.' }, 413),
  });
  const importLimit = bodyLimit({
    maxSize: IMPORT_BODY_BYTES,
    onError: tooLarge,
  });
  app.use('/api/*', (c, next) => {
    if (isUpload(c)) return uploadLimit(c, next);
    if (isImportUpload(c.req.method, c.req.path)) return importLimit(c, next);
    if (isAttachmentUpload(c.req.method, c.req.path))
      return attachmentLimit(c, next);
    return generalLimit(c, next);
  });
  app.use('/api/*', async (c, next) => {
    c.header('Cache-Control', 'no-store');
    c.header('X-Content-Type-Options', 'nosniff');
    const requestUrl = new URL(c.req.url);
    const allowedHosts = new Set([
      'localhost',
      '127.0.0.1',
      '[::1]',
      ...(origin ? [new URL(origin).hostname] : []),
    ]);
    if (!ownerToken && !allowedHosts.has(requestUrl.hostname))
      return c.json({ error: 'Unrecognized host.' }, 403);
    // The OAuth provider redirects the owner's browser here: a cross-site navigation that cannot
    // carry a Bearer header. Exact method and path; the route only consumes a pending state.
    const callback =
      c.req.method === 'GET' &&
      ['/api/connectors/oauth/callback', SIGN_IN_CALLBACK_PATH].includes(
        requestUrl.pathname,
      );
    // A frame cannot carry one either: a live HTML preview has its own short-lived ticket.
    const preview =
      c.req.method === 'GET' && PREVIEW_PATH.test(requestUrl.pathname);
    const requestOrigin = c.req.header('origin');
    const expectedOrigin = origin ?? new URL(c.req.url).origin;
    if (requestOrigin && !originAllowed(requestOrigin, expectedOrigin))
      return c.json({ error: 'Cross-origin requests are not allowed.' }, 403);
    if (!callback && c.req.header('sec-fetch-site') === 'cross-site')
      return c.json({ error: 'Cross-site requests are not allowed.' }, 403);
    if (ownerToken && !callback && !preview) {
      const expected = Buffer.from(ownerToken);
      const supplied = Buffer.from(
        c.req.header('authorization')?.replace(/^Bearer /, '') ?? '',
      );
      if (
        expected.length !== supplied.length ||
        !timingSafeEqual(expected, supplied)
      )
        return c.json(
          { error: 'Enter your owner access token to unlock FullDots.' },
          401,
        );
    }
    if (
      !['GET', 'HEAD'].includes(c.req.method) &&
      !c.req.header('content-type')?.includes('application/json')
    )
      return c.json({ error: 'Use application/json.' }, 415);
    await next();
  });
  if (dockerSetup) app.route('/api', dockerSetupRoutes(dockerSetup));
  if (platform) {
    const publicOrigin =
      platform.config.publicOrigin ?? origin ?? 'http://127.0.0.1:4310';
    const modelSignIn = new ModelSignIn({
      store: platform.workspace.modelProviders,
      registry: platform.models,
      publicOrigin,
    });
    app.route('/api', modelSignInRoutes(modelSignIn, publicOrigin));
    app.use('/api/*', workspaceChanges(platform));
    app.route('/api', liveRoutes(platform));
    app.route('/api', codingRoutes(platform));
    app.route('/api', channelRoutes(platform));
    app.route(
      '/api',
      computerRoutes(platform.computers, {
        onRelease: (dotId) => {
          try {
            platform.handoffs.released(dotId);
          } catch (error) {
            console.error(
              'Handoff release failed:',
              error instanceof Error ? error.message : 'unknown error',
            );
          }
        },
      }),
    );
    app.route('/api', computerReplayRoutes(platform.workspace));
    app.route(
      '/api',
      turnRoutes(
        platform.turns,
        platform.workspace,
        (dotId) =>
          interruptRuns(store, platform.workspace, dotId, 'the Dot was paused'),
        () => platform.goOn(),
        (dotId) => platform.stopTurn(dotId),
      ),
    );
    app.route(
      '/api',
      connectorRoutes({
        store: platform.workspace.connectors,
        registry: platform.connectors,
        workspace: platform.workspace,
        connectorAuth: platform.workspace.connectorAuth,
        connectorKeys: platform.workspace.connectorKeys,
        allowStdio: !!platform.config.connectorsAllowStdio,
        registrySearch: !!platform.config.connectorsRegistrySearch,
      }),
    );
    app.route(
      '/api',
      connectRoutes({
        workspace: platform.workspace,
        registry: platform.connectors,
        goOn: () => platform.goOn(),
        changed: () => platform.events.emit('workspace.changed', {}),
      }),
    );
    app.route(
      '/api',
      modelProviderRoutes({
        registry: platform.models,
        store: platform.workspace.modelProviders,
        usage: (providerId) => [
          ...platform.workspace
            .dots()
            .filter((dot) =>
              [dot.modelProviderId, dot.fallbackProviderId].includes(
                providerId,
              ),
            )
            .map((dot) => dot.name),
          ...(platform.workspace.modelProviders.getDefaultModel()
            ?.providerId === providerId
            ? ['default model']
            : []),
        ],
        deletedUsage: (id) => platform.workspace.deletedDotsOn(id),
        onForget: (id) => modelSignIn.forget(id),
      }),
    );
    app.route(
      '/api',
      connectorAuthRoutes({
        store: platform.workspace.connectors,
        registry: platform.connectors,
        oauth: platform.oauth,
        auth: platform.workspace.connectorAuth,
        presets: connectorPresets,
        publicOrigin,
      }),
    );
    app.route(
      '/api',
      approvalRoutes({
        approvals: platform.approvals,
        approvalStore: platform.workspace.approvals,
        handoffs: platform.handoffs,
        handoffStore: platform.workspace.handoffs,
        roleTries: platform.roleTries,
        isDeleted: (dotId) => platform.workspace.isDeleted(dotId),
      }),
    );
  }
  if (platform)
    app.route(
      '/api',
      triggerRoutes({
        triggers: platform.triggers,
        workspace: platform.workspace,
        publicOrigin:
          platform.config.publicOrigin ?? origin ?? 'http://127.0.0.1:4310',
        pollTool: (dotId, connectorId, tool) =>
          platform.pollProblem(dotId, connectorId, tool),
      }),
    );
  if (platform) {
    app.route(
      '/api',
      inboxRoutes({
        workspace: platform.workspace,
        inbox: platform.inbox,
        roleTries: platform.roleTries,
      }),
    );
    app.route(
      '/api',
      dotNotesRoutes({
        workspace: platform.workspace,
        notes: platform.dotNotes,
      }),
    );
    app.route('/api', bookmarkRoutes(platform.bookmarks));
    app.route('/api', byHeartRoutes(platform.byHeart));
    app.route('/api', runCostRoutes(platform.runCosts));
    app.route('/api', handoverRoutes(platform.handover));
    app.route('/api', receiptRoutes(platform.workspace));
    app.route('/api', reminderRoutes(platform.reminders));
    app.route('/api', briefRoutes(platform.brief));
    app.route('/api', signingRoutes(platform.signing));
    app.route('/api', voiceNoteRoutes(platform.voiceNotes));
    app.route('/api', privateNameRoutes(platform.workspace.privateNames));
    app.route(
      '/api',
      assumptionRoutes({
        workspace: platform.workspace,
        changed: () => platform.events.emit('inbox.changed', {}),
      }),
    );
    app.route(
      '/api',
      missionRoutes({
        store,
        workspace: platform.workspace,
        turns: platform.turns,
        // Dots grouped under their named teams (a Dot in several appears under each).
        groups: (ids) => teamGroups(platform.workspace.teams.list(), ids),
      }),
    );
  }
  if (platform) app.route('/api', teamRoutes(platform.workspace));
  if (platform) {
    platform.abortTask = (taskId) => runner.abort(taskId);
    app.route(
      '/api',
      laneRoutes(platform.lanes, platform.workspace, (threadId) =>
        platform.teamRuns.bands(threadId),
      ),
    );
  }
  if (platform)
    app.route(
      '/api',
      namedTeamRoutes({
        workspace: platform.workspace,
        runs: platform.teamRuns,
        turns: platform.turns,
      }),
    );
  if (platform) app.route('/api', groupRoutes(platform));
  if (platform) app.route('/api', ruleRoutes(platform.workspace));
  if (platform) app.route('/api', outsideTextRoutes(platform.workspace));
  if (platform) app.route('/api', skillRoutes(platform.workspace));
  if (platform) {
    app.route('/api', dotPackRoutes(platform.workspace));
    app.route(
      '/api',
      dotRoutes(platform.deleting, platform.workspace, {
        resume: (dotId) => void platform.pauseDot(dotId, false),
        changed: () => platform.events.emit('workspace.changed', {}),
      }),
    );
  }
  if (platform)
    app.route('/api', dotDraftRoutes(platform.workspace, platform.write));
  if (platform) {
    app.route(
      '/api',
      promptRoutes(platform.workspace, {
        // Only an active team can own a prompt.
        teamExists: (id) => {
          const team = platform.workspace.teams.get(id);
          return !!team && !team.archivedAt;
        },
      }),
    );
    app.route('/api', searchRoutes(platform.workspace, platform.runner));
    app.route('/api', messageActionRoutes(platform));
    app.route('/api', exportRoutes(platform));
    app.route('/api', attachmentRoutes(platform));
    app.route('/api', pictureRoutes(platform.config));
    app.route('/api', filePreviewRoutes(platform));
    app.route(
      '/api',
      importRoutes({
        workspace: platform.workspace,
        runner: platform.runner,
        changed: () => platform.events.emit('workspace.changed', {}),
      }),
    );
  }
  if (platform)
    app.route(
      '/api',
      usageRoutes({
        workspace: platform.workspace,
        warnAt: platform.config.dailyTokenWarn ?? 2_000_000,
      }),
    );
  const voice = platform ? new VoiceService(platform) : undefined;
  if (platform && voice) app.route('/api', workspaceRoutes(platform, voice));
  if (platform) app.route('/api', composioRoutes(platform));
  app.get('/api/state', (c) => {
    const byHeart = platform?.byHeart.known();
    // The work of a deleted Dot waits with it, out of sight.
    const away = new Set(
      platform?.workspace.taskIdsFor({
        threadIds: [],
        dotIds: platform.workspace.deletedDotIds(),
      }),
    );
    return c.json({
      settings: store.settings(),
      // The conversation a task runs in, so the task list can show what it waits for.
      tasks: store
        .tasks()
        .filter(({ id }) => !away.has(id))
        .map((task) => ({
          ...task,
          threadId: platform?.workspace.taskThread(task.id) ?? null,
          byHeart: !!byHeart?.has(task.id),
        })),
      memories: store.memories(),
      mode: config.mode,
      configured: configured(config),
    });
  });
  app.post('/api/tasks', async (c) => {
    const parsed = z
      .object({
        prompt: z.string().trim().min(3).max(4000),
        intervalSeconds: interval.optional(),
        clock: clockInput.nullable().optional(),
        threadId: z.string().optional(),
        kind: z.enum(['once', 'repeat', 'goal', 'check']).optional(),
        maxRuns: z.number().int().min(1).max(1000).nullable().optional(),
        holdOutgoing: z.boolean().optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        {
          error:
            'Enter a request between 3 and 4,000 characters; repeat intervals must be at least 60 seconds, and a time of day needs a time, at least one day and a time zone.',
        },
        400,
      );
    if (parsed.data.clock && parsed.data.intervalSeconds)
      return c.json(
        { error: 'Choose either an interval or a time of day.' },
        400,
      );
    const repeats = !!parsed.data.intervalSeconds || !!parsed.data.clock;
    if (parsed.data.kind === 'goal' && !repeats)
      return c.json(
        { error: 'Choose how often the Dot checks on the goal.' },
        400,
      );
    if (parsed.data.kind === 'check' && !repeats)
      return c.json({ error: 'Choose how often the Dot looks.' }, 400);
    if (!store.settings().researchAllowed)
      return c.json({ error: 'Research is disabled in Settings.' }, 403);
    // A text that the owner took as a Dot had proposed it is the Dot's, until its owner has read it.
    let author: Partial<Pick<Task, 'createdBy' | 'wroteAfter'>> = {};
    if (platform) {
      if (platform.setup().missing.length)
        return c.json(
          { error: `Setup required: ${platform.setup().missing.join(', ')}.` },
          503,
        );
      if (!parsed.data.threadId)
        return c.json(
          { error: 'Select a conversation for this scheduled task.' },
          400,
        );
      let dotId: string;
      try {
        ({ dotId } = platform.workspace.requireThread(parsed.data.threadId));
      } catch {
        return c.json(
          { error: 'Conversation is not owned by this workspace.' },
          403,
        );
      }
      const problem =
        parsed.data.kind === 'check' &&
        checkProblem(platform.workspace.dot(dotId));
      if (problem) return c.json({ error: problem }, 400);
      if (
        wasProposed(
          platform.runner.getThreadMessages(parsed.data.threadId),
          parsed.data.prompt,
        )
      )
        author = {
          createdBy: dotId,
          wroteAfter: readBefore(platform.workspace, {
            dotId,
            threadId: parsed.data.threadId,
          }),
        };
    }
    const task = store.createTask(parsed.data.prompt, {
      ...author,
      kind: parsed.data.kind ?? (repeats ? 'repeat' : 'once'),
      ...(parsed.data.kind === 'once'
        ? {}
        : {
            intervalSeconds: parsed.data.intervalSeconds ?? null,
            clock: parsed.data.clock ?? null,
          }),
      maxRuns: parsed.data.maxRuns ?? null,
      holdOutgoing: parsed.data.holdOutgoing,
    });
    if (platform && parsed.data.threadId)
      platform.workspace.bindTask(task.id, parsed.data.threadId);
    return c.json(task, 201);
  });
  app.get('/api/runs', (c) => c.json({ runs: store.recentRuns() }));
  app.get('/api/tasks/:id', (c) => {
    const detail = store.detail(c.req.param('id'));
    return detail ? c.json(detail) : c.json({ error: 'Task not found.' }, 404);
  });
  app.post('/api/tasks/:id/actions', async (c) => {
    const parsed = z
      .object({ action: z.enum(['run', 'pause', 'cancel']) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Unknown task action.' }, 400);
    if (parsed.data.action === 'run' && !store.settings().researchAllowed)
      return c.json({ error: 'Research is disabled in Settings.' }, 403);
    // Its result would go nowhere: the Dot that asked has its answer.
    const handed = platform?.workspace.team.byTask(c.req.param('id'));
    if (parsed.data.action === 'run' && handed && handed.status !== 'running')
      return c.json(
        {
          error:
            'This was work for another Dot, and it is over. Ask for it again in the chat it came from.',
        },
        409,
      );
    const task = store.action(c.req.param('id'), parsed.data.action);
    if (parsed.data.action !== 'run') runner.abort(c.req.param('id'));
    return task ? c.json(task) : c.json({ error: 'Task not found.' }, 404);
  });
  app.put('/api/tasks/:id/schedule', async (c) => {
    const parsed = z
      .union([
        z.object({ intervalSeconds: interval }).strict(),
        z.object({ clock: clockInput }).strict(),
      ])
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        {
          error:
            'Repeat interval must be 60 seconds to one year, or null. A time of day needs a time, at least one day and a time zone.',
        },
        400,
      );
    const task = store.schedule(
      c.req.param('id'),
      'clock' in parsed.data ? parsed.data.clock : parsed.data.intervalSeconds,
    );
    return task ? c.json(task) : c.json({ error: 'Task not found.' }, 404);
  });
  app.put('/api/tasks/:id/prompt', async (c) => {
    const parsed = z
      .object({ prompt: z.string().trim().min(3).max(4000) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: 'Enter what to do, in 3 to 4,000 characters.' },
        400,
      );
    const id = c.req.param('id');
    // The words of a trigger or a teammate are not the owner's to change afterwards.
    const kind = store.task(id)?.kind;
    if (kind && !isRoutineKind(kind))
      return c.json({ error: 'The text of this task cannot be changed.' }, 400);
    const task = store.setText(id, parsed.data.prompt);
    return task ? c.json(task) : c.json({ error: 'Task not found.' }, 404);
  });
  /** The owner has read what a Dot wrote for this task, and keeps it. */
  app.post('/api/tasks/:id/confirm', (c) => {
    const task = store.confirmText(c.req.param('id'));
    return task ? c.json(task) : c.json({ error: 'Task not found.' }, 404);
  });
  app.delete('/api/tasks/:id', (c) => {
    const id = c.req.param('id');
    const task = store.task(id);
    if (!task) return c.json({ error: 'Task not found.' }, 404);
    if (task.kind === 'delegation')
      return c.json(
        { error: 'This is work for a teammate. Cancel it instead.' },
        400,
      );
    deleteTask({ store, workspace: platform?.workspace }, id);
    runner.abort(id);
    return c.json({ ok: true });
  });
  app.put('/api/tasks/:id/hold-outgoing', async (c) => {
    const parsed = z
      .object({ hold: z.boolean() })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json({ error: 'Choose on or off for this task.' }, 400);
    const task = store.setHoldOutgoing(c.req.param('id'), parsed.data.hold);
    return task ? c.json(task) : c.json({ error: 'Task not found.' }, 404);
  });
  app.patch('/api/settings', async (c) => {
    const parsed = z
      .object({
        name: z.string().trim().min(1).max(40).optional(),
        paused: z.boolean().optional(),
        researchAllowed: z.boolean().optional(),
        memoryAllowed: z.boolean().optional(),
        composioAllowed: z.boolean().optional(),
        timeZone: z.string().max(100).refine(isTimeZone).optional(),
        tryFirst: z
          .array(z.string().trim().min(1).max(TOPIC_MAX))
          .max(TOPICS_MAX)
          .optional(),
        speechModel: z
          .object({
            providerId: z.string().min(1).max(100),
            model: z.string().trim().min(1).max(200),
          })
          .strict()
          .nullable()
          .optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Invalid settings.' }, 400);
    const previous = store.settings();
    const settings = store.updateSettings(parsed.data);
    if (
      settings.paused ||
      !settings.researchAllowed ||
      previous.memoryAllowed !== settings.memoryAllowed ||
      !!previous.composioAllowed !== !!settings.composioAllowed
    )
      runner.abortAll();
    if (settings.paused) voice?.abortAll();
    else {
      void voice?.resumePending();
      if (previous.paused) platform?.goOn();
    }
    return c.json(settings);
  });
  app.post('/api/memories', async (c) => {
    const parsed = z
      .object({ text: z.string().trim().min(1).max(2000) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: 'Memory must be between 1 and 2,000 characters.' },
        400,
      );
    return c.json(store.saveMemory(parsed.data.text), 201);
  });
  app.put('/api/memories/:id', async (c) => {
    const parsed = z
      .object({ text: z.string().trim().min(1).max(2000) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: 'Memory must be between 1 and 2,000 characters.' },
        400,
      );
    if (!store.memories().some((m) => m.id === c.req.param('id')))
      return c.json({ error: 'Memory not found.' }, 404);
    return c.json(store.saveMemory(parsed.data.text, c.req.param('id')));
  });
  app.delete('/api/memories/:id', (c) =>
    store.deleteMemory(c.req.param('id'))
      ? c.json({ ok: true })
      : c.json({ error: 'Memory not found.' }, 404),
  );
  app.onError((error, c) => {
    console.error('API request failed:', error.name);
    return c.json(
      {
        error:
          'The server could not complete this request. Check server logs and database access.',
      },
      500,
    );
  });
  return app;
}
