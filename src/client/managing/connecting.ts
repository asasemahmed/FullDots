// Connecting a service from a card in the chat. It goes on while the card changes: the card of an approval loses
// its buttons with the owner's yes, and the card under the reply comes only when the Dot has made the connector.
import { createContext, useCallback, useMemo, useState } from 'react';
import type {
  AskedConnector,
  ConnectorStatus,
  ConnectorView,
} from '../../shared/types';
import { api } from '../api';
import { useConnectorAuth } from '../useConnectorAuth';

export interface ConnectRun {
  /** What the card that began it stands for: an approval, a call or a connector. */
  ref: string;
  /** Known once the connector is there. */
  connectorId?: string;
  phase: 'starting' | 'waiting' | 'connected' | 'failed';
  message?: string;
  /** A key works where the sign-in did not. */
  tryKey?: boolean;
  /** The page to sign in on, for when the window did not open. */
  link?: string;
  blocked?: boolean;
}

/** Gives the connector, after what has to come first: the owner's yes, or their choice. */
export type FindConnector = () => Promise<AskedConnector>;

export interface Connecting {
  /** The last one, while it goes on and after it. */
  run?: ConnectRun;
  /** Only in a click: that is what lets the window open. */
  signIn(ref: string, find: FindConnector): void;
  /** Without a key it only waits until the connector is connected. */
  connect(ref: string, find: FindConnector, key?: string): void;
  cancel(): void;
}
export const ConnectingContext = createContext<Connecting | undefined>(
  undefined,
);

const LOOK_MS = 700;
const LOOKS_MAX = 90;
const NOT_YET =
  'Your Dot has not added it yet. When it has, a card in its chat lets you go on.';
const NO_KEY = 'The service did not accept this key. Check it and try again.';

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** What came of an approval. The Dot makes the connector in its next turn, a moment after the yes. */
export async function afterApproval(
  dotId: string,
  approvalId: string,
  wait = pause,
): Promise<AskedConnector> {
  for (let look = 0; look < LOOKS_MAX; look++) {
    const { connector } = await api<{ connector: AskedConnector | null }>(
      `/dots/${dotId}/asked/${encodeURIComponent(approvalId)}`,
    );
    if (connector) return connector;
    await wait(LOOK_MS);
  }
  throw new Error(NOT_YET);
}

const path = (id: string) => `/connectors/${encodeURIComponent(id)}`;

/** The headers of a connector as they go back to the server. */
const asSaved = (headers: ConnectorView['headers']) =>
  Object.fromEntries(
    Object.entries(headers).map(([name, item]) => [
      name,
      'env' in item ? { env: item.env } : { literal: item.literal },
    ]),
  );

/** Saves the key of a connector, also of one that was set to a sign-in or to nothing before. */
async function saveKey({ id, signIn, key }: AskedConnector, value: string) {
  const { header, variable } = key!;
  const change: Record<string, unknown> = {};
  if (signIn !== 'key') {
    const { headers } = await api<ConnectorView>(path(id));
    change.auth = 'token';
    change.headers = { ...asSaved(headers), [header]: { env: variable } };
  }
  await api(path(id), 'PATCH', { ...change, keys: { [variable]: value } });
}

/** A server that was set to a key or to nothing before, and wants a sign-in. */
async function toBrowser({ id, signIn, key }: AskedConnector) {
  if (signIn === 'browser') return id;
  const { headers } = await api<ConnectorView>(path(id));
  // The sign-in has a header of its own.
  const without = ['authorization', key?.header.toLowerCase()];
  await api(path(id), 'PATCH', {
    auth: 'oauth',
    headers: Object.fromEntries(
      Object.entries(asSaved(headers)).filter(
        ([name]) => !without.includes(name.toLowerCase()),
      ),
    ),
  });
  return id;
}

/** One for the whole app, so that it outlives every card. */
export function useConnecting(): Connecting {
  const [ref, setRef] = useState<string>();
  /** For a key or a server without a sign-in; the browser has `auth.state`. */
  const [plain, setPlain] = useState<ConnectRun>();
  const auth = useConnectorAuth({ onConnected: () => undefined });
  const { state, start, cancel } = auth;

  const signIn = useCallback(
    (next: string, find: FindConnector) => {
      // Only one window: a new sign-in takes the place of one that still waits.
      cancel();
      setPlain(undefined);
      setRef(next);
      start(async () => {
        const asked = await find();
        // As in `connect`: another sign-in would break off what other Dots do with it now.
        return asked.state === 'connected'
          ? { id: asked.id, authorized: true }
          : toBrowser(asked);
      });
    },
    [cancel, start],
  );

  const connect = useCallback(
    (next: string, find: FindConnector, key?: string) => {
      cancel();
      setRef(next);
      setPlain({ ref: next, phase: 'starting' });
      // Another one can have begun in the meantime, and then this one has nothing to show any more.
      const show = (run: Omit<ConnectRun, 'ref'>) =>
        setPlain((now) => (now?.ref === next ? { ref: next, ...run } : now));
      void (async () => {
        let connectorId: string | undefined;
        try {
          const asked = await find();
          connectorId = asked.id;
          // To connect it again would break off what other Dots do with it now.
          if (!key && asked.state === 'connected')
            return show({ connectorId, phase: 'connected' });
          show({ connectorId, phase: 'starting' });
          if (key) await saveKey(asked, key);
          // Not a reload: the Dot may be in its next turn already, and would lose its tools for a moment.
          const status = await api<ConnectorStatus>(
            `${path(asked.id)}/test`,
            'POST',
            {},
          );
          if (status.state === 'connected')
            return show({ connectorId, phase: 'connected' });
          show({
            connectorId,
            phase: 'failed',
            ...(key && status.refused
              ? { message: NO_KEY }
              : status.state === 'error' && status.error && !status.refused
                ? { message: status.error }
                : {}),
          });
        } catch (error) {
          show({
            ...(connectorId ? { connectorId } : {}),
            phase: 'failed',
            message:
              error instanceof Error ? error.message : 'Could not connect.',
          });
        }
      })();
    },
    [cancel],
  );

  const stop = useCallback(() => {
    cancel();
    setPlain(undefined);
    setRef(undefined);
  }, [cancel]);

  const run = useMemo<ConnectRun | undefined>(() => {
    if (plain) return plain;
    if (!ref || state.phase === 'idle') return undefined;
    const { phase, connectorId, message, hint, link, blocked } = state;
    return {
      ref,
      phase: phase === 'finishing' ? 'starting' : phase,
      ...(connectorId ? { connectorId } : {}),
      ...(message ? { message } : {}),
      ...(hint === 'token' ? { tryKey: true } : {}),
      ...(link ? { link } : {}),
      ...(blocked ? { blocked } : {}),
    };
  }, [plain, ref, state]);

  return useMemo(
    () => ({ ...(run ? { run } : {}), signIn, connect, cancel: stop }),
    [run, signIn, connect, stop],
  );
}
