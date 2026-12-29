// A Dot that may add connectors, on servers that only live in the test.
import { expect, vi } from 'vitest';
import { ADD_CONNECTOR } from '../../src/shared/managing.js';
import type { ApprovalMode, Connector } from '../../src/shared/types.js';
import { cleanups, managedDot, type Args } from './managed-dot.js';
import { createMcpFixture } from './mcp-server.js';

export const SHOP = { url: 'https://mcp.shop.example/mcp', name: 'Shop' };
export const WIKI = { preset: 'deepwiki' };

export function connectingDot(
  options: {
    mode?: ApprovalMode;
    file?: string;
    routines?: boolean;
  } = {},
) {
  const { routines, ...rest } = options;
  const t = managedDot({
    areas: routines ? ['routines', 'connectors'] : ['connectors'],
    ...rest,
  });
  const mcp = createMcpFixture();
  cleanups.push(async () => {
    // A Dot goes on by itself here, also after the last line of a test.
    await vi.waitFor(() => expect(t.platform.turns.running()).toEqual([]));
    await mcp.close();
  });
  (
    t.platform.connectors as unknown as { options: Record<string, unknown> }
  ).options.transport = (connector: Connector) => mcp.transport(connector);
  /** Has the Dot ask; the card, or what the model was told instead. */
  const ask = async (args: Args) => {
    t.replies.push([ADD_CONNECTOR, args], 'Shall I?');
    await t.say();
    const [approval] = t.waiting();
    if (!approval) t.replies.length = 0;
    return { approval, told: t.requests.at(-1)!.last };
  };
  const agreed = async (args: Args) => {
    const { approval, told } = await ask(args);
    if (!approval) throw new Error(told);
    await t.answer();
    return t.changes()[0]!;
  };
  const { connectors } = t.workspace;
  const only = () => connectors.list()[0]!;
  const connect = (id = only().id) => t.platform.connectors.status(id);
  const paste = (key = 'shop-key-123456') =>
    t.request(`/connectors/${only().id}`, 'PATCH', {
      keys: { KEY_MCP_SHOP_EXAMPLE: key },
    });
  const messages = () => t.platform.runner.getThreadMessages('chat');
  /** The turns that a connector started. */
  const wentOn = () =>
    messages().filter(
      ({ role, metadata }) =>
        role === 'user' &&
        (metadata as { source?: string })?.source === 'connector',
    );
  return { ...t, ask, agreed, connectors, only, connect, paste, wentOn };
}
