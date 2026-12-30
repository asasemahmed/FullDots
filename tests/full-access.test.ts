// Full access: a Dot acts with everything the owner has, and its own settings stay as they were.
import { describe, expect, it } from 'vitest';
import { WorkspaceStore } from '../src/server/workspace.js';

const open = () => {
  const workspace = new WorkspaceStore(':memory:', 'owner');
  const [dot] = workspace.dots();
  return { workspace, dot: dot! };
};

describe('the Dot as it acts', () => {
  it('has everything while Full access is on, and its own settings after that', () => {
    const { workspace, dot } = open();
    workspace.setManages(dot.id, []);
    workspace.updateDot(dot.id, {
      ...dot,
      researchAllowed: false,
      memoryAllowed: false,
      approvalMode: 'writes',
    });
    const own = workspace.dot(dot.id)!;
    expect(workspace.actingDot(dot.id)).toEqual(own);

    workspace.setFullAccess(dot.id, true);
    const later = workspace.createSpace('Later', '');
    expect(workspace.hasFullAccess(dot.id)).toBe(true);
    expect(workspace.actingDot(dot.id)).toMatchObject({
      approvalMode: 'off',
      spaceIds: [dot.spaceId, later.id].sort(),
      researchAllowed: true,
      memoryAllowed: true,
      historySearch: true,
      manages: ['routines', 'dots', 'connectors'],
      composioAllowed: true,
    });
    expect(workspace.dot(dot.id)).toEqual({ ...own, fullAccess: true });

    workspace.setFullAccess(dot.id, false);
    expect(workspace.actingDot(dot.id)).toEqual(own);
  });

  it('is not there for a Dot on an agent of the owner', () => {
    const { workspace, dot } = open();
    workspace.setFullAccess(dot.id, true);
    workspace.setAgentEndpoint(dot.id, 'https://agent.example/run', null);
    expect(workspace.hasFullAccess(dot.id)).toBe(false);
    expect(workspace.actingDot(dot.id)!.approvalMode).toBe('sensitive');
  });
});
