// Which Dots may use a connector, on the page of the connector: until one may, connecting it changes nothing.
import { useEffect, useState } from 'react';
import type { ConnectorView, Dot } from '../shared/types';
import { api } from './api';
import { actsWithFullAccess } from './dot-access';
import type { GrantInput } from './DotConnectorGrants';

const path = (dot: Dot) => `/dots/${dot.id}/connectors`;
/** What was chosen for it, which Full access leaves as it is. */
const load = async (dot: Dot) =>
  (await api<{ grants: GrantInput[] }>(path(dot))).grants;

export function ConnectorDots({
  connector,
  dots,
}: {
  connector: ConnectorView;
  dots: Dot[];
}) {
  const [allowed, setAllowed] = useState<ReadonlySet<string>>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A Dot that works through its own agent brings its own tools.
  const able = dots.filter((dot) => !dot.agentEndpoint);
  const ids = able.map(({ id }) => id).join();

  useEffect(() => {
    let active = true;
    Promise.all(
      able.map(async (dot) =>
        (await load(dot)).some((grant) => grant.connectorId === connector.id)
          ? [dot.id]
          : [],
      ),
    ).then(
      (found) => active && setAllowed(new Set(found.flat())),
      () => active && setError('Could not load which Dots use it.'),
    );
    return () => {
      active = false;
    };
  }, [connector.id, ids]);

  const change = async (dot: Dot, on: boolean) => {
    setBusy(true);
    setError('');
    try {
      // Saving replaces the whole list, so it starts from what is stored now.
      const others = (await load(dot)).filter(
        (grant) => grant.connectorId !== connector.id,
      );
      await api(path(dot), 'PUT', {
        grants: on
          ? [...others, { connectorId: connector.id, tools: '*' }]
          : others,
      });
      const next = new Set(allowed);
      if (on) next.add(dot.id);
      else next.delete(dot.id);
      setAllowed(next);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="cs-sec" aria-label="Dots that may use it">
      <h4 className="cs-sec-title">Dots that may use it</h4>
      <p className="cs-muted">
        {connector.status.tools.some((tool) => tool.readOnly)
          ? 'A Dot you turn on can read with it. Choose tools that change things in the settings of the Dot, under What it may use.'
          : 'This server does not say which of its tools only read. Turn a Dot on, then choose its tools in the settings of the Dot, under What it may use.'}
      </p>
      {allowed && (
        <div className="cs-dots">
          {able.map((dot) => (
            <label key={dot.id}>
              <input
                type="checkbox"
                checked={allowed.has(dot.id) || actsWithFullAccess(dot)}
                disabled={busy || actsWithFullAccess(dot)}
                onChange={(event) => void change(dot, event.target.checked)}
              />
              {dot.name}
              {actsWithFullAccess(dot) && (
                <span className="cs-muted">Full access</span>
              )}
            </label>
          ))}
        </div>
      )}
      {error && (
        <p className="cs-result" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
