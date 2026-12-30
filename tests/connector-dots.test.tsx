import { act, create } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import type { ConnectorView, Dot } from '../src/shared/types';

const calls = vi.hoisted(() => [] as unknown[]);
const kept = { connectorId: 'other', tools: ['read'] };
vi.mock('../src/client/api', () => ({
  api: async (path: string, method = 'GET', body?: unknown) => {
    if (method === 'GET')
      return {
        grants: path.includes('/b/')
          ? [kept, { connectorId: 'new', tools: '*' }]
          : [kept],
      };
    calls.push([path, body]);
    return {};
  },
}));
import { ConnectorDots } from '../src/client/ConnectorDots';
import { isAdded } from '../src/client/RegistryDiscover';

it('gives a Dot the connector and keeps what it had', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const dots = [
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C', agentEndpoint: 'http://localhost:1' },
  ] as Dot[];
  let view!: ReturnType<typeof create>;
  await act(async () => {
    view = create(
      <ConnectorDots
        connector={
          { id: 'new', status: { tools: [] } } as unknown as ConnectorView
        }
        dots={dots}
      />,
    );
  });
  const boxes = () => view.root.findAllByType('input');
  expect(boxes().map((box) => box.props.checked)).toEqual([false, true]);
  await act(async () =>
    boxes()[0]!.props.onChange({ target: { checked: true } }),
  );
  await act(async () =>
    boxes()[1]!.props.onChange({ target: { checked: false } }),
  );
  expect(calls).toEqual([
    [
      '/dots/a/connectors',
      { grants: [kept, { connectorId: 'new', tools: '*' }] },
    ],
    ['/dots/b/connectors', { grants: [kept] }],
  ]);
  expect(boxes().map((box) => box.props.checked)).toEqual([true, false]);
  await act(async () => view.unmount());
  vi.unstubAllGlobals();
});

it('knows a server of the registry that is already a connector', () => {
  const server = {
    name: 's',
    description: '',
    version: '1',
    remotes: [{ type: 'sse', url: 'https://a.example/mcp' }],
    packages: [
      {
        registryType: 'npm',
        transport: 'stdio',
        identifier: '@a/b',
        envNames: [],
      },
    ],
  };
  expect(isAdded(server, [{ url: 'https://a.example/mcp', args: [] }])).toBe(
    true,
  );
  expect(isAdded(server, [{ url: null, args: ['-y', '@a/b@1.2.0'] }])).toBe(
    true,
  );
  expect(isAdded(server, [{ url: null, args: ['-y', '@a/bc@1.2.0'] }])).toBe(
    false,
  );
});
