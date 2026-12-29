import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  keyTarget,
  validateConnectorConfig,
} from '../shared/connector-config.js';
import { connectorPresets } from '../shared/connector-presets.js';
import type {
  Connector,
  ConnectorConfig,
  ConnectorView,
} from '../shared/types.js';
import { CONNECTOR_CATEGORIES } from '../shared/rules.js';
import type { ConnectorAuthStore } from './connector-auth-store.js';
import {
  MIN_KEY_LENGTH,
  type ConnectorKeyStore,
} from './connector-key-store.js';
import type { ConnectorStore } from './connector-store.js';
import type { ConnectorRegistry } from './connectors.js';
import type { WorkspaceStore } from './workspace.js';
import { askedConnector } from './new-connectors/asked.js';
import { RegistryError, searchRegistry } from './registry-client.js';

export interface ConnectorRoutesDeps {
  store: ConnectorStore;
  registry: ConnectorRegistry;
  workspace: Pick<
    WorkspaceStore,
    'dot' | 'actingDot' | 'hasFullAccess' | 'connectorAsks'
  >;
  /** Changing a connector's url or auth drops its stored authorization. */
  connectorAuth: Pick<ConnectorAuthStore, 'clear'>;
  /** Keys the owner pastes. They come in with a connector and never go out again. */
  connectorKeys: Pick<ConnectorKeyStore, 'set' | 'remove' | 'keepOnly'>;
  allowStdio: boolean;
  /** CONNECTORS_REGISTRY_SEARCH=true lets the Discover tab search the public registry. */
  registrySearch?: boolean;
}

const REGISTRY_OFF =
  'Searching the public MCP registry is off. Set CONNECTORS_REGISTRY_SEARCH=true on the server and restart FullDots to turn it on.';
const registryQuery = z.object({
  q: z.string().trim().min(1).max(100),
  cursor: z.string().min(1).max(1000).optional(),
});

const ENV_NAME = /^[A-Z_][A-Z0-9_]{0,99}$/;
const MAX_GRANTS = 100;
const MAX_TOOLS = 500;
const PATCHABLE = new Set([
  'name',
  'transport',
  'url',
  'command',
  'args',
  'cwd',
  'headers',
  'env',
  'callTimeoutMs',
  'enabled',
  'presetId',
  'auth',
]);

const toolName = z.string().min(1).max(200);
const grantsBody = z
  .object({
    grants: z
      .array(
        z
          .object({
            connectorId: z.string().min(1).max(100),
            tools: z.union([z.literal('*'), z.array(toolName).max(MAX_TOOLS)]),
            overrides: z
              .record(toolName, z.enum(['allow', 'ask', 'deny']))
              .refine((all) => Object.keys(all).length <= MAX_TOOLS, {
                error: `at most ${MAX_TOOLS} overrides`,
              })
              .optional(),
            // "Treat as": pins a tool to a rule category for the Dot's rules.
            categories: z
              .record(toolName, z.enum(CONNECTOR_CATEGORIES))
              .refine((all) => Object.keys(all).length <= MAX_TOOLS, {
                error: `at most ${MAX_TOOLS} categories`,
              })
              .optional(),
          })
          .strict(),
      )
      .max(MAX_GRANTS),
  })
  .strict();

/** Pasted keys by the variable they stand in for; null removes one. No message repeats the key. */
const keysBody = z
  .record(
    z.string().regex(ENV_NAME, { error: 'not the name of a variable' }),
    z
      .string({ error: 'must be text' })
      .trim()
      .min(MIN_KEY_LENGTH, {
        error: `a key has at least ${MIN_KEY_LENGTH} characters`,
      })
      .max(4000, { error: 'a key has at most 4000 characters' })
      .regex(/^[\x20-\x7e]+$/, {
        error: 'the key has a line break or a character that no key has',
      })
      // "Bearer ab": only the part after the scheme is the secret.
      .refine((key) => key.split(' ').at(-1)!.length >= MIN_KEY_LENGTH, {
        error: `a key has at least ${MIN_KEY_LENGTH} characters`,
      })
      .nullable(),
  )
  .refine((all) => Object.keys(all).length <= 20, { error: 'at most 20 keys' });
type Keys = z.infer<typeof keysBody>;

/** The variables a config refers to: the only names a key can be stored under. */
const variablesOf = (config: Pick<ConnectorConfig, 'headers' | 'env'>) =>
  [config.headers, config.env].flatMap((record) =>
    Object.values(record ?? {}).flatMap((value) =>
      'env' in value ? [value.env] : [],
    ),
  );

/** Splits the keys off, so that no check of the rest can repeat one. */
function takeKeys(body: unknown): { rest: unknown; keys: Keys } {
  if (!isObject(body) || !('keys' in body)) return { rest: body, keys: {} };
  const { keys, ...rest } = body;
  const parsed = keysBody.safeParse(keys);
  if (parsed.success) return { rest, keys: parsed.data };
  // A secret can stand where the name belongs, so the message does not say where it was found.
  const [issue] = parsed.error.issues;
  throw new KeysError(
    issue?.code === 'invalid_key'
      ? 'Keys: one is not the name of a variable.'
      : `Keys: ${issue?.message}.`,
  );
}
/** Why pasted keys are refused, without a word of them. */
class KeysError extends Error {}

const strangeKey = (keys: Keys, config: ConnectorConfig) => {
  const known = variablesOf(config);
  return Object.keys(keys).some((key) => !known.includes(key))
    ? 'Keys: one has a name that no header or variable of this connector uses.'
    : undefined;
};

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A stored connector as the config the validator understands (null columns become absent keys). */
function configOf(connector: Connector): Record<string, unknown> {
  const config: Record<string, unknown> = {
    name: connector.name,
    transport: connector.transport,
    args: connector.args,
    headers: connector.headers,
    env: connector.env,
    callTimeoutMs: connector.callTimeoutMs,
    enabled: connector.enabled,
    auth: connector.auth,
  };
  if (connector.url !== null) config.url = connector.url;
  if (connector.command !== null) config.command = connector.command;
  if (connector.cwd !== null) config.cwd = connector.cwd;
  if (connector.presetId !== null) config.presetId = connector.presetId;
  return config;
}

const invalidMessage = (error: z.ZodError) =>
  `Invalid request: ${error.issues
    .slice(0, 5)
    .map((issue) => {
      const path = issue.path.map(String).join('.');
      return path ? `${path}: ${issue.message}` : issue.message;
    })
    .join('; ')}`.slice(0, 400);

export function connectorRoutes(deps: ConnectorRoutesDeps) {
  const { store, registry, workspace, connectorAuth, connectorKeys } = deps;
  const { allowStdio } = deps;
  const { connectorAsks } = workspace;
  const registrySearch = !!deps.registrySearch;
  const app = new Hono();

  // Every body goes through the registry's redaction: no resolved secret leaves this module.
  const send = (
    c: Context,
    body: unknown,
    status: 200 | 201 | 400 | 403 | 404 | 502,
  ) =>
    c.body(registry.redact(JSON.stringify(body)), status, {
      'Content-Type': 'application/json',
    });
  const fail = (
    c: Context,
    status: 400 | 404,
    error: string,
    errors: string[] = [error],
    warnings: string[] = [],
  ) => send(c, { error, errors, warnings }, status);
  /** With the Dot that waits for it, so that its page can lead back to the chat. */
  const withDot = (view: ConnectorView): ConnectorView => {
    const ask = connectorAsks.waiting(view.id).at(-1);
    if (
      !ask ||
      !workspace.actingDot(ask.dotId)?.manages?.includes('connectors')
    )
      return view;
    const { dotId, threadId } = ask;
    return { ...view, waitingDot: { dotId, threadId } };
  };
  const viewOf = (id: string) => {
    const view = registry.view(id);
    return view && withDot(view);
  };
  const readBody = async (c: Context): Promise<unknown> =>
    c.req.json().catch(() => undefined);
  const saveKeys = (id: string, keys: Keys) => {
    const target = keyTarget(store.get(id)!);
    for (const [name, value] of Object.entries(keys))
      if (value === null) connectorKeys.remove(id, name);
      else connectorKeys.set(id, name, value, target);
  };

  app.onError((error, c) => {
    if (error instanceof KeysError) return fail(c, 400, error.message);
    if (error instanceof z.ZodError)
      return send(c, { error: invalidMessage(error) }, 400);
    return c.json(
      {
        error:
          'The connector request failed. Check the server configuration and try again.',
      },
      503,
    );
  });

  app.get('/connectors', (c) =>
    send(
      c,
      {
        connectors: registry.views().map(withDot),
        presets: connectorPresets,
        allowStdio,
        registrySearch,
      },
      200,
    ),
  );

  // Read-only: it lists servers and never installs one.
  app.get('/connectors/registry/search', async (c) => {
    if (!registrySearch) return send(c, { error: REGISTRY_OFF }, 403);
    const parsed = registryQuery.safeParse({
      q: c.req.query('q') ?? '',
      cursor: c.req.query('cursor') || undefined,
    });
    if (!parsed.success)
      return send(c, { error: 'Enter a search of 1 to 100 characters.' }, 400);
    try {
      return send(
        c,
        await searchRegistry(parsed.data.q, parsed.data.cursor),
        200,
      );
    } catch (error) {
      if (error instanceof RegistryError)
        return send(c, { error: error.message }, 502);
      throw error;
    }
  });

  app.get('/connectors/:id', (c) => {
    const view = viewOf(c.req.param('id'));
    return view ? send(c, view, 200) : fail(c, 404, 'Connector not found.');
  });

  app.post('/connectors', async (c) => {
    const { rest, keys } = takeKeys(await readBody(c));
    const result = validateConnectorConfig(rest, { allowStdio });
    if (result.errors.length)
      return fail(c, 400, result.errors[0], result.errors, result.warnings);
    const config: ConnectorConfig = { ...result.config };
    const strange = strangeKey(keys, config);
    if (strange) return fail(c, 400, strange);
    if (config.cwd === '') delete config.cwd;
    let created: Connector;
    try {
      created = store.create(config);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'A connector with that name exists.'
      )
        return fail(c, 400, error.message, [error.message], result.warnings);
      throw error;
    }
    saveKeys(created.id, keys);
    registry.invalidate(created.id);
    const view = registry.view(created.id);
    return send(
      c,
      result.warnings.length ? { ...view, warnings: result.warnings } : view,
      201,
    );
  });

  app.patch('/connectors/:id', async (c) => {
    const id = c.req.param('id');
    const existing = store.get(id);
    if (!existing) return fail(c, 404, 'Connector not found.');
    const { rest: patch, keys } = takeKeys(await readBody(c));
    if (!isObject(patch)) return fail(c, 400, 'Send a JSON object.');
    const fields = Object.keys(patch);
    const unknown = fields.filter((key) => !PATCHABLE.has(key));
    if (unknown.length)
      return fail(c, 400, `Unknown field: ${unknown[0].slice(0, 60)}.`);
    if ('transport' in patch && patch.transport !== existing.transport)
      return fail(c, 400, 'The transport of a connector cannot be changed.');
    if (!fields.length && !Object.keys(keys).length)
      return send(c, viewOf(id), 200);
    // Switching a connector off must work even when stdio is off, or the owner could not disable it.
    const enabledOnly =
      fields.length === 1 &&
      fields[0] === 'enabled' &&
      !Object.keys(keys).length;
    const result = validateConnectorConfig(
      { ...configOf(existing), ...patch },
      { allowStdio: allowStdio || enabledOnly },
    );
    if (result.errors.length)
      return fail(c, 400, result.errors[0], result.errors, result.warnings);
    const strange = strangeKey(keys, result.config);
    if (strange) return fail(c, 400, strange);
    const changes: Record<string, unknown> = {};
    for (const key of fields) {
      const value = (result.config as unknown as Record<string, unknown>)[key];
      // The store reads an explicit null as "clear"; an empty string means the same here.
      changes[key] = key === 'cwd' && value === '' ? null : value;
    }
    try {
      store.update(id, changes as Partial<ConnectorConfig>);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === 'A connector with that name exists.'
      )
        return fail(c, 400, error.message, [error.message], result.warnings);
      throw error;
    }
    if (
      ('url' in changes && changes.url !== existing.url) ||
      ('auth' in changes && changes.auth !== existing.auth)
    )
      connectorAuth.clear(id, 'all');
    connectorKeys.keepOnly(id, variablesOf(result.config));
    saveKeys(id, keys);
    registry.invalidate(id);
    const view = viewOf(id);
    return send(
      c,
      !enabledOnly && result.warnings.length
        ? { ...view, warnings: result.warnings }
        : view,
      200,
    );
  });

  app.delete('/connectors/:id', (c) => {
    const id = c.req.param('id');
    if (!store.delete(id)) return fail(c, 404, 'Connector not found.');
    registry.invalidate(id);
    return send(c, { deleted: true }, 200);
  });

  app.post('/connectors/:id/reload', async (c) => {
    const id = c.req.param('id');
    if (!store.get(id)) return fail(c, 404, 'Connector not found.');
    await registry.reload(id);
    return send(c, viewOf(id), 200);
  });

  app.post('/connectors/:id/test', async (c) => {
    const id = c.req.param('id');
    if (!store.get(id)) return fail(c, 404, 'Connector not found.');
    return send(c, await registry.status(id), 200);
  });

  app.get('/dots/:id/connectors', (c) => {
    const id = c.req.param('id');
    if (!workspace.dot(id)) return fail(c, 404, 'Dot not found.');
    return send(
      c,
      {
        grants: store.grants(id),
        // It may use every connector now, whatever the list says.
        ...(workspace.hasFullAccess(id) ? { full: true } : {}),
      },
      200,
    );
  });

  /** A connector this Dot asked for in a chat; null once it is gone. */
  app.get('/dots/:id/connectors/:connectorId', (c) => {
    const { id: dotId, connectorId } = c.req.param();
    if (!workspace.dot(dotId)) return fail(c, 404, 'Dot not found.');
    const threadId = c.req.query('threadId') ?? '';
    return send(
      c,
      {
        connector: askedConnector(
          {
            workspace: {
              connectors: store,
              connectorAsks,
              actingDot: (id) => workspace.actingDot(id),
            },
            registry,
          },
          { connectorId, dotId, threadId },
        ),
      },
      200,
    );
  });

  app.put('/dots/:id/connectors', async (c) => {
    const dotId = c.req.param('id');
    if (!workspace.dot(dotId)) return fail(c, 404, 'Dot not found.');
    const parsed = grantsBody.safeParse(await readBody(c));
    if (!parsed.success) return fail(c, 400, invalidMessage(parsed.error));
    const { grants } = parsed.data;
    const seen = new Set<string>();
    for (const grant of grants) {
      const connector = store.get(grant.connectorId);
      if (!connector) return fail(c, 400, 'Unknown connector in the grants.');
      if (seen.has(connector.id))
        return fail(c, 400, `${connector.name} is listed more than once.`);
      seen.add(connector.id);
      // Until the connector has connected there is no tool list to check against: accept the names.
      const cached = registry.toolsCached(connector.id);
      if (!cached.length) continue;
      const known = new Set(cached.map((tool) => tool.name));
      // A name the Dot already holds stays savable even if the server has since dropped the tool.
      for (const kept of store.grant(dotId, connector.id)?.tools ?? [])
        if (kept !== '*') known.add(kept);
      const named = [
        ...(grant.tools === '*' ? [] : grant.tools),
        ...Object.keys(grant.overrides ?? {}),
        ...Object.keys(grant.categories ?? {}),
      ];
      const missing = named.find((name) => !known.has(name));
      if (missing !== undefined)
        return fail(
          c,
          400,
          `${connector.name} has no tool named ${missing.slice(0, 80)}.`,
        );
    }
    for (const current of store.grants(dotId))
      if (!seen.has(current.connectorId))
        store.revoke(dotId, current.connectorId);
    for (const grant of grants)
      store.setGrant(
        dotId,
        grant.connectorId,
        grant.tools,
        grant.overrides,
        grant.categories,
      );
    return send(c, { grants: store.grants(dotId) }, 200);
  });

  return app;
}
