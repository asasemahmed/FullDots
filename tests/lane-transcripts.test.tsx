// Two lanes can show the same chat, because the messages between two Dots go on in one. CopilotKit refuses a
// second agent with the same id, and nothing in the app catches what is thrown there.
import {
  CopilotKitContext,
  CopilotKitCoreReact,
} from '@copilotkit/react-core/v2/context';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { expect, it, vi } from 'vitest';
import type { LaneProgress } from '../src/shared/lanes';

// The API module reads the session token the moment it loads, and there is no browser here.
vi.hoisted(() => {
  Object.assign(globalThis, {
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
});
// The full build brings CSS that Vitest cannot load. This one has the same agents and the same registry.
vi.mock(
  '@copilotkit/react-core/v2',
  () => import('@copilotkit/react-core/v2/headless'),
);
vi.mock('../src/client/useLiveEvents', async (original) => ({
  ...(await original<object>()),
  useLiveEvent: () => {},
}));
import { LaneTranscript } from '../src/client/lanes/LaneTranscript';

const lane = (id: string) =>
  ({
    id,
    childThreadId: 'their-chat',
    childDotId: 'writer',
    status: 'done',
  }) as LaneProgress;

it('shows one chat in two open lanes, each with an agent of its own', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const copilotkit = new CopilotKitCoreReact({});
  const connected: [string | undefined, string][] = [];
  vi.spyOn(copilotkit, 'connectAgent').mockImplementation(async ({ agent }) => {
    connected.push([agent.agentId, agent.threadId]);
    return { result: undefined, newMessages: [] };
  });
  const views = (ids: string[]) => (
    <CopilotKitContext.Provider
      value={{ copilotkit, executingToolCallIds: new Set() }}
    >
      {ids.map((id) => (
        <LaneTranscript key={id} id={id} lane={lane(id)} name="Writer" />
      ))}
    </CopilotKitContext.Provider>
  );
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(views(['first']));
  });
  await act(async () => root.update(views(['first', 'second'])));
  expect(root.root.findAllByProps({ role: 'region' })).toHaveLength(2);
  expect(connected).toEqual([
    ['lane-first', 'their-chat'],
    ['lane-second', 'their-chat'],
  ]);
  await act(async () => root.unmount());
  vi.unstubAllGlobals();
});
