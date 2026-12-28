// Under the reply of a Dot that added a connector: what is left for the owner to do before the Dot can use it.
import { createContext, useContext, useEffect, useState } from 'react';
import type { AskedConnector, ConnectorState } from '../../shared/types';
import { api } from '../api';
import { connectorHash } from '../app-hash';
import { ConnectorLogo } from '../connector-logos';
import { useShown } from '../pages/shown';
import { useLiveEvent } from '../useLiveEvents';
import './managing.css';

export interface ChatConnectors {
  dotId: string;
  /** Opens the settings of the Dot where its tools are chosen. */
  chooseTools(): void;
}
export const ConnectorsContext = createContext<ChatConnectors | undefined>(
  undefined,
);

const LOOK_MS = 4000;
/** What the card says, and its button when there is something to do. */
const STATES: Record<ConnectorState, [text: string, button?: string]> = {
  needs_auth: ['Sign in, and your Dot goes on here by itself.', 'Sign in'],
  missing_env: [
    'Paste its key, and your Dot goes on here by itself.',
    'Paste the key',
  ],
  connecting: ['Connecting…'],
  connected: [
    'It is connected. Your Dot goes on when it is free, or when you resume it.',
  ],
  disabled: ['It is turned off.', 'Open it'],
  error: ['It could not connect.', 'Open it'],
};

export function ConnectCard({ id, name }: { id: string; name: string }) {
  const chat = useContext(ConnectorsContext);
  const shown = useShown();
  /** null once the connector is gone. */
  const [asked, setAsked] = useState<AskedConnector | null>();
  const waiting = asked === undefined || !!asked?.waiting;
  const toChoose =
    !!asked && !waiting && asked.state === 'connected' && asked.noneRead;
  const dotId = chat?.dotId;
  const look = () => {
    if (!dotId || document.visibilityState === 'hidden') return;
    api<{ connector: AskedConnector | null }>(
      `/dots/${dotId}/connectors/${id}`,
    ).then(
      ({ connector }) => setAsked(connector),
      () => {
        /* the next look tries again */
      },
    );
  };
  useEffect(() => {
    if (!waiting || !shown) return;
    look();
    const timer = setInterval(look, LOOK_MS);
    return () => clearInterval(timer);
  }, [id, dotId, waiting, shown]);
  // The owner chooses the tools in the form of the Dot.
  useLiveEvent('workspace.changed', () => {
    if (toChoose) look();
  });
  if (!chat || !asked || !(waiting || toChoose)) return null;
  const [text, button] = STATES[asked.state];
  return (
    <section className="connect-card" aria-label={`Connect ${name}`}>
      <ConnectorLogo presetId={asked.presetId} size={32} />
      <div role="status">
        <strong>{name}</strong>
        <span>
          {toChoose
            ? 'It is connected, but it does not say which of its tools only read. Choose what your Dot may use.'
            : (asked.error ?? text)}
        </span>
      </div>
      {toChoose ? (
        <button type="button" onClick={chat.chooseTools}>
          Choose tools
        </button>
      ) : (
        button && <a href={connectorHash(id)}>{button}</a>
      )}
    </section>
  );
}
