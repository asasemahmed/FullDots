// What the cards in a chat need to connect a service: the owner's choice on a card, and how it goes on.
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { callIn } from '../../shared/connect.js';
import { validateConnectorConfig } from '../../shared/connector-config.js';
import { connectorTitle } from '../../shared/connector-presets.js';
import type { Connector } from '../../shared/types.js';
import type { ConnectorRegistry } from '../connectors.js';
import type { WorkspaceStore } from '../workspace.js';
import { zodText } from '../zod-text.js';
import { askedConnector } from './asked.js';
import type { StoredAsk } from './asks.js';
import {
  addressOf,
  connectorAt,
  hostedConnector,
  nameAt,
  serviceAt,
  services,
} from './config.js';

export interface ConnectRoutesDeps {
  workspace: WorkspaceStore;
  registry: Pick<ConnectorRegistry, 'view' | 'invalidate' | 'redact'>;
  /** Lets the Dot go on when what it waits for is connected already. */
  goOn: () => void;
  changed: () => void;
}

/** A connector is made right before it is asked for. */
const TOGETHER_MS = 5000;

const choice = z
  .object({
    threadId: z.string().min(1).max(200),
    /** Which card it was, as `callRef` names it. */
    card: z.string().max(300).refine(callIn, 'This is not a card.'),
    preset: z.string().max(60).optional(),
    url: z.string().trim().max(2000).optional(),
    signIn: z.enum(['browser', 'key', 'none']).optional(),
  })
  .strict();

export function connectRoutes(deps: ConnectRoutesDeps) {
  const { workspace, registry, goOn, changed } = deps;
  const { connectors, connectorAsks } = workspace;
  const app = new Hono();
  // No resolved secret leaves, as in connector-routes.ts.
  const send = (c: Context, body: unknown, status: 200 | 400 | 404 = 200) =>
    c.body(registry.redact(JSON.stringify(body)), status, {
      'Content-Type': 'application/json',
    });

  /** The connector that came of an approval, or of a card to choose on; null until there is one. */
  app.get('/dots/:id/asked/:ref', (c) => {
    const { id, ref } = c.req.param();
    if (!workspace.dot(id)) return send(c, { error: 'Dot not found.' }, 404);
    const ask = connectorAsks.byRef(id, ref);
    return send(c, {
      connector: ask ? askedConnector({ workspace, registry }, ask) : null,
    });
  });

  /** The owner chose on the card. Their click is the yes, so there is no approval. */
  app.post('/dots/:id/connect', async (c) => {
    const dotId = c.req.param('id');
    const parsed = choice.safeParse(await c.req.json().catch(() => undefined));
    if (!parsed.success) return send(c, { error: zodText(parsed.error) }, 400);
    const { threadId, card, preset, url, signIn } = parsed.data;
    try {
      workspace.requireThread(threadId, dotId);
    } catch {
      return send(c, { error: 'This chat is not there any more.' }, 404);
    }
    if (!workspace.actingDot(dotId)?.manages?.includes('connectors'))
      return send(
        c,
        {
          error:
            'This Dot may not add connectors now. Allow it in its settings, under Other Dots.',
        },
        400,
      );
    const service = preset
      ? services.find(({ id }) => id === preset)
      : undefined;
    if (preset ? !service : !url)
      return send(c, { error: 'Choose a service, or give an address.' }, 400);
    const address = service?.url ?? url!;
    if (!addressOf(address))
      return send(
        c,
        { error: 'This is not an address. It starts with https://.' },
        400,
      );

    // They chose on this card before, maybe on another screen.
    const earlier = connectorAsks.byRef(dotId, card);
    const before = earlier && connectors.get(earlier.connectorId);
    if (before && !earlier.waiting)
      return send(
        c,
        {
          error: `You chose ${connectorTitle(before)} on this card already. Ask your Dot for another one.`,
        },
        400,
      );

    const all = connectors.list();
    const there = connectorAt(all, address);
    if (there && !there.enabled)
      return send(
        c,
        { error: `${there.name} is turned off. Turn it on in the Store.` },
        400,
      );
    const mistake =
      before && before.id !== there?.id && isMistake(earlier, before)
        ? before
        : undefined;
    let id = there?.id;
    if (!id) {
      const known = service ?? serviceAt(address);
      const taken = all
        .filter((item) => item.id !== mistake?.id)
        .map(({ name }) => name);
      const made = hostedConnector({
        name:
          known && !taken.includes(known.id)
            ? known.id
            : nameAt(address, taken),
        url: address,
        ...(known && { known }),
        ...(signIn && { signIn }),
      });
      const { config, errors } = validateConnectorConfig(made.config, {
        allowStdio: false,
      });
      if (errors.length)
        return send(c, { error: errors.join(' '), errors }, 400);
      if (mistake) forget(mistake.id);
      id = connectors.create(config).id;
    } else if (mistake) forget(mistake.id);
    const ask = { connectorId: id, dotId, threadId, approvalId: card };
    // The same one again keeps its row, which says when it was made and whether it has worked.
    const isSame = connectorAsks
      .waiting(id)
      .some((item) => item.dotId === dotId && item.approvalId === card);
    if (!isSame) {
      if (earlier) connectorAsks.remove(earlier);
      connectorAsks.add(ask);
    }
    if (!there) registry.invalidate(id);
    changed();
    goOn();
    return send(c, {
      connector: askedConnector({ workspace, registry }, ask),
    });
  });

  /** It was made for this card, never worked, and nobody else has it or waits for it. */
  const isMistake = (ask: StoredAsk, { id, createdAt }: Connector) =>
    ask.waiting === 1 &&
    ask.createdAt - createdAt < TOGETHER_MS &&
    registry.view(id)?.status.state !== 'connected' &&
    connectorAsks.waiting(id).length < 2 &&
    !workspace.dots().some((dot) => connectors.grant(dot.id, id));

  function forget(id: string) {
    connectors.delete(id);
    registry.invalidate(id);
  }

  return app;
}
