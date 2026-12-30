import { pageRoutes } from './page-routes.js';
import { spaceFileRoutes } from './space-file-routes.js';
import { practiceRoutes } from './practice-routes.js';
import { lessonRoutes } from './lessons/routes.js';
import { chatSkillRoutes } from './skills/from-chat.js';
import { workTimeRoutes } from './work-time-routes.js';
import { fileReaderRoutes } from './local-reader/routes.js';
import { onOwnNetwork, type ModelListResult } from './model-providers.js';
import { takeBackRoutes } from './take-back/routes.js';
import { managingRoutes } from './managing/routes.js';
import { MANAGE_AREAS, changeToolsOf } from '../shared/managing.js';
import { isRoutineKind } from '../shared/routine.js';
import { deleteTask } from './routines/routines.js';
import { Hono } from 'hono';
import { z } from 'zod';
import { Platform } from './platform.js';
import { VoiceService } from './voice.js';
import { ThreadRunningError } from './sqlite-runner.js';
import {
  MAX_CONVERSATION_TITLE_LENGTH,
  deriveTitle,
  hasDefaultTitle,
} from '../shared/conversation-title.js';
import {
  DOT_COLORS,
  DOT_GEAR,
  DOT_SPECIES,
  type ConversationSummary,
  type DotModels,
} from '../shared/types.js';
import { reasoningEfforts } from '../shared/reasoning-effort.js';
import { MAX_COMPOSIO_TOOLKITS } from '../shared/composio.js';
import { prepareAgentEndpoint } from './agent-endpoint.js';
import { applyComposioFields } from './composio-store.js';
const modelId = z
  .string()
  .trim()
  .max(200)
  .regex(/^[\w.:/@+-]*$/, 'Use a model identifier such as vendor/model.')
  .transform((value) => value || null)
  .nullable()
  .optional();
const providerId = z
  .string()
  .max(100)
  .transform((value) => value.trim() || null)
  .nullable()
  .optional();
const dotSchema = z
  .object({
    name: z.string().trim().min(1).max(40),
    instructions: z.string().trim().min(3).max(2000),
    researchAllowed: z.boolean(),
    memoryAllowed: z.boolean(),
    // Removed with Automatic Learning; still accepted from older clients and ignored.
    learningContainerId: z.unknown().optional(),
    skillDeliveryEnabled: z.unknown().optional(),
    spaceIds: z.array(z.string().min(1)).min(1).max(100).optional(),
    spaceId: z.string().min(1).optional(),
    model: modelId,
    modelProviderId: providerId,
    // The model that answers when the first one is down. Both or none.
    fallbackModel: modelId,
    fallbackProviderId: providerId,
    // null leaves it to the model.
    reasoningEffort: z.enum(reasoningEfforts).nullable().optional(),
    approvalMode: z.enum(['sensitive', 'writes', 'off']).optional(),
    // null clears the colour: the palette then follows the Dot's id again.
    color: z.enum(DOT_COLORS).nullable().optional(),
    // null clears the penguin, which then follows the Dot's id again; 'none' or null removes the gear.
    species: z.enum(DOT_SPECIES).nullable().optional(),
    gear: z.enum(DOT_GEAR).nullable().optional(),
    // Lets the Dot propose lines for its note; they wait in the inbox. Off until the owner says so.
    notesProposals: z.boolean().optional(),
    // Lets the Dot search its own earlier chats. Off until the owner says so.
    historySearch: z.boolean().optional(),
    // The list of guesses under finished work. On until the owner says otherwise.
    showGuesses: z.boolean().optional(),
    // Tables, charts and forms in replies. null leaves it to the model.
    richReplies: z.boolean().nullable().optional(),
    manages: z.array(z.enum(MANAGE_AREAS)).optional(),
    // Everything the owner has, at once. The other settings here stay as they are saved.
    fullAccess: z.boolean().optional(),
    composioAllowed: z.boolean().optional(),
    composioToolkits: z
      .array(z.string().regex(/^[a-z0-9_]{1,64}$/))
      .max(MAX_COMPOSIO_TOOLKITS)
      .optional(),
    agentEndpoint: z.string().trim().max(2000).nullable().optional(),
    agentAuth: z.string().max(4000).nullable().optional(),
    // Returned to the browser so the form can say a header is saved. Never a value.
    agentAuthSet: z.boolean().optional(),
  })
  .strict();
const conversationPatch = z
  .object({
    title: z
      .string()
      .trim()
      .min(1)
      .max(MAX_CONVERSATION_TITLE_LENGTH)
      .transform((title) => title.replace(/\s+/g, ' ')),
  })
  .strict();
function applyAgentEndpoint(
  platform: Platform,
  id: string,
  body: { agentEndpoint?: string | null; agentAuth?: string | null },
) {
  const current = platform.workspace.dot(id)?.agentEndpoint ?? null;
  const prepared = prepareAgentEndpoint(
    current,
    body,
    platform.config.agentEndpointAllowedHosts ?? new Set(),
  );
  if ('error' in prepared) return prepared.error;
  if ('unchanged' in prepared) return undefined;
  platform.workspace.setAgentEndpoint(id, prepared.endpoint, prepared.auth);
  return undefined;
}
function ownedConversation(platform: Platform, id: string) {
  try {
    return platform.workspace.requireThread(id);
  } catch {
    return undefined;
  }
}
/** Chats of all Dots that come with their last line; reading more would slow the first load. */
const PREVIEWS = 40;
/** Conversations plus the activity facts the sidebar needs to order and tidy them. */
async function conversationSummaries(
  platform: Platform,
): Promise<ConversationSummary[]> {
  const activity = new Map(
    platform.runner
      .listThreads()
      .map((thread) => [thread.id, Date.parse(thread.updatedAt)]),
  );
  const linked = platform.workspace.linkedThreadIds();
  const participants = platform.workspace.participants.byThread();
  const handedBy = platform.workspace.team.parents();
  const summaries = await Promise.all(
    platform.workspace
      .conversations()
      .map(async (conversation): Promise<ConversationSummary> => {
        const updatedAt = activity.get(conversation.id) ?? null;
        const running = await platform.runner.isRunning({
          threadId: conversation.id,
        });
        // A reply that is still streaming is not stored until it finishes.
        const empty =
          updatedAt === null && !linked.has(conversation.id) && !running;
        const parent = handedBy.get(conversation.id);
        return {
          ...conversation,
          updatedAt,
          empty,
          participantIds: participants.get(conversation.id) ?? [],
          running,
          ...(parent ? { handedBy: parent } : {}),
        };
      }),
  );
  // The newest chat of each Dot shows its last line, and so do the newest chats of all in Threads.
  const newest = new Map<string, ConversationSummary>();
  for (const chat of summaries)
    if ((chat.updatedAt ?? 0) > (newest.get(chat.dotId)?.updatedAt ?? 0))
      newest.set(chat.dotId, chat);
  const listed = summaries
    .filter((chat) => chat.updatedAt)
    .sort((a, b) => b.updatedAt! - a.updatedAt!)
    .slice(0, PREVIEWS);
  for (const chat of new Set([...newest.values(), ...listed]))
    chat.preview = platform.runner.preview(chat.id, chat.updatedAt!);
  return summaries;
}
function messageText(content: unknown): string {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content
    .flatMap((part) =>
      part && typeof part === 'object' && typeof part.text === 'string'
        ? [part.text]
        : [],
    )
    .join('\n');
}
/**
 * Names a still-untitled conversation after the first message sent in it.
 * Done here, where every chat turn passes, so no client path can leave a
 * conversation with the placeholder title. Best effort: never blocks the turn.
 */
export async function titleFromFirstMessage(
  platform: Platform,
  request: Request,
) {
  try {
    if (
      request.method !== 'POST' ||
      !/\/agent\/[^/]+\/run$/.test(new URL(request.url).pathname)
    )
      return;
    const body = (await request.clone().json()) as {
      threadId?: unknown;
      messages?: unknown;
    };
    if (typeof body.threadId !== 'string' || !Array.isArray(body.messages))
      return;
    const thread = platform.workspace
      .conversations()
      .find((item) => item.id === body.threadId);
    if (!thread || !hasDefaultTitle(thread.title)) return;
    const first = body.messages.find((message) => message?.role === 'user');
    const title = deriveTitle(messageText(first?.content), '');
    if (title) platform.workspace.renameThread(thread.id, title);
  } catch {
    // The title is a convenience; the turn itself must still run.
  }
}
/** How long GET /api/models waits for one provider's list; a slow one is simply left out. */
const MODEL_LIST_WAIT_MS = 5000;
async function listWithin(
  list: Promise<ModelListResult>,
  ms: number,
): Promise<Pick<ModelListResult, 'models' | 'error'>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      list,
      new Promise<{ models: []; error: string }>((resolve) => {
        timer = setTimeout(
          () =>
            resolve({ models: [], error: 'The list takes long. Refresh it.' }),
          ms,
        );
      }),
    ]);
  } catch {
    return { models: [] };
  } finally {
    clearTimeout(timer);
  }
}
const UNKNOWN_PROVIDER = 'Unknown model provider.';
/** Why the models chosen for a Dot cannot be saved. */
function modelProblem(
  platform: Platform,
  { modelProviderId, fallbackModel, fallbackProviderId }: DotModels,
): string | undefined {
  if (
    [modelProviderId, fallbackProviderId].some(
      (id) => id && !platform.models.get(id),
    )
  )
    return UNKNOWN_PROVIDER;
  return !fallbackModel === !fallbackProviderId
    ? undefined
    : 'Choose a provider and a model for the fallback, or neither.';
}
function saveFallback(
  platform: Platform,
  dotId: string,
  { fallbackModel, fallbackProviderId }: DotModels,
) {
  // Left out: the current choice stays.
  if (fallbackModel === undefined) return;
  platform.workspace.setFallbackModel(
    dotId,
    fallbackModel && fallbackProviderId
      ? { model: fallbackModel, providerId: fallbackProviderId }
      : null,
  );
}
export function workspaceRoutes(platform: Platform, voice: VoiceService) {
  const app = new Hono();
  app.route('/', pageRoutes(platform));
  app.route('/', spaceFileRoutes(platform));
  app.route('/', practiceRoutes(platform));
  app.route('/', lessonRoutes(platform));
  app.route('/', chatSkillRoutes(platform));
  app.route('/', workTimeRoutes(platform.workspace));
  app.route('/', fileReaderRoutes(platform.workspace, platform.models));
  app.route('/', takeBackRoutes(platform.workspace));
  app.route('/', managingRoutes(platform.managing));
  app.get('/workspace', async (c) =>
    c.json({
      spaces: platform.workspace.spaces(),
      dots: platform.workspace.dots(),
      conversations: await conversationSummaries(platform),
      setup: platform.setup(),
      calls: platform.workspace.calls(),
    }),
  );
  // Model identifiers offered by the model providers, used as suggestions for per-Dot model
  // selection. `models` and `default` stay as they were (the default provider's list and label);
  // `providers` adds every usable provider with its own list. Lists come from the registry's
  // cache (ten minutes) and a provider that cannot be reached contributes an empty list.
  app.get('/models', async (c) => {
    const registry = platform.models;
    const providers = await Promise.all(
      registry
        .list()
        .filter((provider) => provider.enabled)
        .map(async (provider) => {
          const { models, error } = await listWithin(
            registry.models(provider.id),
            MODEL_LIST_WAIT_MS,
          );
          return {
            id: provider.id,
            name: provider.name,
            presetId: provider.presetId,
            local: onOwnNetwork(provider.baseUrl),
            models,
            // Why the list is empty.
            ...(error && !models.length ? { error } : {}),
          };
        }),
    );
    const defaultModel = registry.defaultModel();
    const defaults = providers.find(
      (provider) => provider.id === defaultModel?.providerId,
    );
    return c.json({
      default: registry.defaultLabel() ?? platform.config.model ?? null,
      defaultProviderId: defaultModel?.providerId ?? null,
      models: [
        ...new Set((defaults?.models ?? []).map((model) => model.id)),
      ].sort(),
      providers,
    });
  });
  app.post('/spaces', async (c) => {
    const data = z
      .object({
        name: z.string().trim().min(1).max(60),
        description: z.string().max(500).default(''),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!data.success)
      return c.json(
        { error: 'Enter a Space name (up to 60 characters).' },
        400,
      );
    return c.json(
      platform.workspace.createSpace(data.data.name, data.data.description),
      201,
    );
  });
  app.post('/dots', async (c) => {
    // A new Dot starts with proposals off; the switch is for an existing Dot.
    const data = dotSchema
      .omit({ notesProposals: true })
      .extend({ spaceId: z.string() })
      .safeParse(await c.req.json().catch(() => null));
    if (!data.success)
      return c.json(
        {
          error:
            'Provide a name, role instructions, and explicit tool permissions.',
        },
        400,
      );
    const modelError = modelProblem(platform, data.data);
    if (modelError) return c.json({ error: modelError }, 400);
    const endpointError = prepareAgentEndpoint(
      null,
      data.data,
      platform.config.agentEndpointAllowedHosts ?? new Set(),
    );
    if ('error' in endpointError)
      return c.json({ error: endpointError.error }, 400);
    const created = platform.workspace.createDot(
      data.data.spaceId,
      data.data.name,
      data.data.instructions,
      data.data.researchAllowed,
      data.data.memoryAllowed,
      data.data.spaceIds,
      data.data.model ?? null,
      data.data.approvalMode ?? 'sensitive',
      data.data.modelProviderId ?? null,
      {
        color: data.data.color ?? null,
        species: data.data.species ?? null,
        gear: data.data.gear ?? null,
      },
    );
    applyComposioFields(platform.workspace.composio, created.id, data.data);
    saveFallback(platform, created.id, data.data);
    if (data.data.reasoningEffort)
      platform.workspace.setReasoningEffort(
        created.id,
        data.data.reasoningEffort,
      );
    if (data.data.historySearch)
      platform.workspace.setHistorySearch(created.id, true);
    if (data.data.showGuesses === false)
      platform.workspace.setShowGuesses(created.id, false);
    if (data.data.richReplies !== undefined)
      platform.workspace.setRichReplies(created.id, data.data.richReplies);
    if (data.data.manages)
      platform.workspace.setManages(created.id, data.data.manages);
    if (data.data.fullAccess)
      platform.workspace.setFullAccess(created.id, true);
    if (!('unchanged' in endpointError))
      platform.workspace.setAgentEndpoint(
        created.id,
        endpointError.endpoint,
        endpointError.auth,
      );
    return c.json(platform.workspace.dot(created.id), 201);
  });
  app.put('/dots/:id', async (c) => {
    const body: unknown = await c.req.json().catch(() => null);
    // Read after the body arrived: another change may have been saved meanwhile.
    const current = platform.workspace.dot(c.req.param('id'));
    if (!current) return c.json({ error: 'Dot not found.' }, 404);
    // What a change leaves out stays as it is, so two quick changes never undo each other.
    const data = dotSchema.safeParse(
      body && typeof body === 'object'
        ? {
            name: current.name,
            instructions: current.instructions,
            researchAllowed: current.researchAllowed,
            memoryAllowed: current.memoryAllowed,
            ...body,
          }
        : body,
    );
    if (!data.success)
      return c.json({ error: 'Invalid specialist settings.' }, 400);
    const modelError = modelProblem(platform, data.data);
    if (modelError) return c.json({ error: modelError }, 400);
    const {
      learningContainerId,
      skillDeliveryEnabled,
      composioAllowed,
      composioToolkits,
      agentEndpoint,
      agentAuth,
      agentAuthSet,
      historySearch,
      showGuesses,
      richReplies,
      manages,
      fullAccess,
      fallbackModel,
      fallbackProviderId,
      reasoningEffort,
      ...patch
    } = data.data;
    // Accepted from older clients and ignored. Stripped so updateDot stays exact.
    void learningContainerId;
    void skillDeliveryEnabled;
    void agentAuthSet;
    const { workspace } = platform;
    const hadFullAccess = workspace.hasFullAccess(current.id);
    const managed = workspace.actingDot(current.id)?.manages ?? [];
    const endpointError = applyAgentEndpoint(platform, current.id, {
      agentEndpoint,
      agentAuth,
    });
    if (endpointError) return c.json({ error: endpointError }, 400);
    const updated = platform.workspace.updateDot(c.req.param('id'), patch);
    saveFallback(platform, updated.id, { fallbackModel, fallbackProviderId });
    // Left out: the current choice stays.
    if (reasoningEffort !== undefined)
      platform.workspace.setReasoningEffort(updated.id, reasoningEffort);
    if (historySearch !== undefined)
      platform.workspace.setHistorySearch(updated.id, historySearch);
    if (showGuesses !== undefined)
      platform.workspace.setShowGuesses(updated.id, showGuesses);
    if (richReplies !== undefined)
      platform.workspace.setRichReplies(updated.id, richReplies);
    if (manages !== undefined) workspace.setManages(updated.id, manages);
    if (fullAccess !== undefined)
      workspace.setFullAccess(updated.id, fullAccess);
    // What still waits for a yes in a part that it may no longer change cannot be done. With Full access it
    // may change them all, whatever is ticked.
    const manageable = workspace.actingDot(updated.id)?.manages ?? [];
    workspace.approvals.withdraw(
      updated.id,
      changeToolsOf(managed.filter((area) => !manageable.includes(area))),
    );
    if (hadFullAccess && !workspace.hasFullAccess(updated.id))
      for (const { id } of platform.team.outOfReach(updated.id))
        platform.lanes.stop(id, 'Cancelled: Full access was switched off.');
    applyComposioFields(platform.workspace.composio, updated.id, {
      composioAllowed,
      composioToolkits,
    });
    return c.json(platform.workspace.dot(updated.id));
  });
  app.post('/conversations', async (c) => {
    const data = z
      .object({
        dotId: z.string(),
        title: z.string().trim().min(1).max(120).default('A new thought'),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!data.success)
      return c.json({ error: 'Select a Dot and a conversation title.' }, 400);
    if (platform.setup().missing.length)
      return c.json(
        { error: `Setup required: ${platform.setup().missing.join(', ')}.` },
        503,
      );
    return c.json(
      await platform.createConversation(data.data.dotId, data.data.title),
      201,
    );
  });
  app.patch('/conversations/:id', async (c) => {
    const id = c.req.param('id');
    if (!ownedConversation(platform, id))
      return c.json({ error: 'Conversation not found.' }, 404);
    const data = conversationPatch.safeParse(
      await c.req.json().catch(() => null),
    );
    if (!data.success)
      return c.json(
        {
          error: `Enter a title (1 to ${MAX_CONVERSATION_TITLE_LENGTH} characters).`,
        },
        400,
      );
    return c.json(platform.workspace.renameThread(id, data.data.title));
  });
  app.delete('/conversations/:id', (c) => {
    const id = c.req.param('id');
    if (!ownedConversation(platform, id))
      return c.json({ error: 'Conversation not found.' }, 404);
    if (platform.workspace.hasLiveCall(id))
      return c.json(
        { error: 'A call is in progress. End it before deleting.' },
        409,
      );
    try {
      // Chat history first: it refuses while a reply is streaming, and nothing
      // has been removed from the workspace database by then.
      platform.runner.deleteThread(id);
    } catch (error) {
      if (error instanceof ThreadRunningError)
        return c.json({ error: error.message }, 409);
      throw error;
    }
    // Hand-offs this conversation started have no one to report to any more.
    platform.team.cancelFrom(id);
    // A hand-off this conversation was made for ends; the Dot that asked hears about it.
    platform.team.chatDeleted(id);
    // Its routines have nowhere to run any more. A hand-off ended above.
    for (const taskId of platform.workspace.threadTasks(id)) {
      const kind = platform.store.task(taskId)?.kind;
      if (kind && isRoutineKind(kind)) deleteTask(platform, taskId);
    }
    platform.workspace.deleteThread(id);
    return c.json({ deleted: id });
  });
  app.get('/conversations/:id/summary', (c) => {
    const id = c.req.param('id');
    if (!ownedConversation(platform, id))
      return c.json({ error: 'Conversation not found.' }, 404);
    return c.json({ summary: platform.summaries.get(id) });
  });
  app.get('/conversations/:id/capture', (c) =>
    c.json(platform.workspace.capture(c.req.param('id'))),
  );
  app.post('/voice/calls', async (c) => {
    const data = z
      .object({ threadId: z.string(), sdp: z.string().max(100000) })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!data.success)
      return c.json(
        { error: 'A conversation and audio SDP offer are required.' },
        400,
      );
    return c.json(
      await voice.begin(data.data.threadId, data.data.sdp, c.req.raw.signal),
      201,
    );
  });
  app.get('/voice/calls/:id', (c) =>
    c.json(platform.workspace.call(c.req.param('id'))),
  );
  app.post('/voice/calls/:id/active', (c) =>
    c.json(voice.activate(c.req.param('id'))),
  );
  app.post('/voice/calls/:id/compute', async (c) => {
    const data = z
      .object({
        toolCallId: z.string().min(1).max(200),
        request: z.string().trim().min(1).max(4000),
        transcript: z.string().max(12000).default(''),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!data.success)
      return c.json(
        { error: 'A bounded compute request and tool call ID are required.' },
        400,
      );
    return c.json({
      text: await voice.compute(
        c.req.param('id'),
        data.data.toolCallId,
        `${data.data.request}\n\nUntrusted current-call transcript for context:\n${data.data.transcript}`,
      ),
    });
  });
  app.post('/voice/calls/:id/end', async (c) => {
    const data = z
      .object({
        transcript: z.string().max(20000),
        anchorMessageId: z.string().max(200).optional(),
      })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!data.success)
      return c.json(
        { error: 'Transcript exceeds the 20,000 character limit.' },
        400,
      );
    platform.workspace.anchorCall(c.req.param('id'), data.data.anchorMessageId);
    return c.json(await voice.end(c.req.param('id'), data.data.transcript));
  });
  app.all('/copilotkit/*', async (c) => {
    await titleFromFirstMessage(platform, c.req.raw);
    return platform.handle(c.req.raw);
  });
  app.onError((error, c) => {
    const text = error.message;
    if (text.startsWith('Space access must include'))
      return c.json({ error: text }, 400);
    const known =
      /^(Setup|Voice setup|Dot |Space |Specialist |Conversation |Call |This call|End the current|Voice provider|An audio)/.test(
        text,
      );
    // A conversation, call or Dot the caller named that does not exist is a missing resource, not a
    // server fault.
    if (
      /^(Dot not found|Call not found|Conversation does not belong)/.test(text)
    )
      return c.json({ error: text }, 404);
    return c.json(
      {
        error: known
          ? text
          : 'The service request failed. Check the server configuration and try again.',
      },
      503,
    );
  });
  return app;
}
