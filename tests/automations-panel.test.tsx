import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
import { api } from '../src/client/api';
import { AutomationsPanel } from '../src/client/AutomationsPanel';
import type { Trigger } from '../src/shared/types';

const trigger: Trigger & { url: string | null } = {
  id: 't1',
  dotId: 'd1',
  threadId: 'c1',
  kind: 'webhook',
  name: 'New order',
  prompt: 'Check the order',
  auth: 'bearer',
  hmacHeader: null,
  hmacPrefix: null,
  connectorId: null,
  tool: null,
  args: {},
  intervalSeconds: null,
  dedupePath: null,
  rules: [],
  skippedCount: 0,
  lastSkippedAt: null,
  enabled: true,
  createdAt: 1,
  lastFiredAt: null,
  lastPolledAt: null,
  lastError: null,
  eventCount: 0,
  url: null,
};

let refresh: () => Promise<void>;
let change: () => Promise<void>;
let root: ReactTestRenderer | undefined;

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.useFakeTimers();
  refresh = async () => {};
  change = async () => {};
  vi.mocked(api).mockImplementation(async (path, method) => {
    if (method) return change();
    await refresh();
    return path === '/triggers'
      ? { triggers: [trigger] }
      : { warnAt: 1000, dots: [], models: [] };
  });
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = undefined;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function open() {
  await act(async () => {
    root = create(
      <AutomationsPanel
        dots={[]}
        conversations={[]}
        version={0}
        onOpenThread={() => {}}
      />,
    );
  });
}
const errors = () =>
  root!.root
    .findAllByProps({ className: 'automations-error' })
    .map((node) => String(node.children.at(-1)));
const nextRefresh = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(10_000);
  });
const toggle = () =>
  act(async () =>
    root!.root
      .findByProps({ type: 'checkbox' })
      .props.onChange({ target: { checked: false } }),
  );
const fail = (message: string) => async () => {
  throw new Error(message);
};

it('drops a refresh error once a refresh works again', async () => {
  refresh = fail('Cannot reach the server');
  await open();
  expect(errors()).toEqual(['Cannot reach the server']);
  refresh = async () => {};
  await nextRefresh();
  expect(errors()).toEqual([]);
});

it('keeps an action error through refreshes, until the next action', async () => {
  await open();
  change = fail('Could not change the trigger');
  await toggle();
  expect(errors()).toEqual(['Could not change the trigger']);
  await nextRefresh();
  expect(errors()).toEqual(['Could not change the trigger']);
  change = async () => {};
  await toggle();
  expect(errors()).toEqual([]);
});
