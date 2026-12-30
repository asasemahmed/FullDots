// After a Retry that succeeds, the loaded section's first control takes focus; a Retry that
// fails again keeps focus on the button, and a user who moved on is not pulled back.
import { act, create, type ReactTestRenderer, type ReactTestInstance } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => vi.fn());
vi.mock('../src/client/api', () => ({ api, authHeaders: () => ({}) }));
vi.mock('../src/client/theme', () => ({
  useThemePreference: () => ({ preference: 'system', setPreference: () => {} }),
}));
vi.mock('../src/client/Mascot', async (original) => ({
  ...(await original<typeof import('../src/client/Mascot')>()),
  Mascot: () => null,
}));
vi.mock('../src/client/DotNotes', () => ({ DotNotes: () => null }));
vi.mock('../src/client/ModelPicker', async (original) => ({
  ...(await original<typeof import('../src/client/ModelPicker')>()),
  ModelPicker: () => null,
}));
import { WorkspaceDialog, type Dialog } from '../src/client/WorkspaceDialog';
import { emptyRules, type DotRules } from '../src/shared/rules';
import type { Dot, State, WorkspaceState } from '../src/shared/types';

const makeDot = (id: string, name: string) =>
  ({
    id,
    name,
    instructions: `${name} works.`,
    spaceId: 's1',
    spaceIds: ['s1'],
    researchAllowed: true,
    memoryAllowed: false,
    model: null,
    approvalMode: 'sensitive',
  }) as Dot;
const lead = makeDot('lead', 'Lead');
const workspace = {
  spaces: [{ id: 's1', name: 'General' }],
  dots: [lead, makeDot('other', 'Other'), makeDot('scout', 'Scout')],
  setup: { missing: [], search: false, browser: false, voice: false },
} as unknown as WorkspaceState;
const state = {
  settings: { researchAllowed: true, memoryAllowed: true },
} as unknown as State;
const savedRules: DotRules = { ...emptyRules(), send_messages: 'never', run_shell: 'never' };
const RULES = '/dots/lead/rules';
const TEAM = '/dots/lead/team';

const roots: ReactTestRenderer[] = [];
let answers: Record<string, () => unknown>;
const failing = () => {
  throw new Error('Fixture load failed.');
};

/** A focusable stand-in for the first control in a section. */
const focusSpy = { focused: false, focus() { this.focused = true; } };
const sectionFakes: Record<string, { querySelector: () => typeof focusSpy }> = {
  rules: { querySelector: () => focusSpy },
  connectors: { querySelector: () => focusSpy },
  team: { querySelector: () => focusSpy },
};
const body = { tag: 'body' };
let active: unknown;
const doc = {
  get body() { return body; },
  get activeElement() { return active; },
  set activeElement(el: unknown) { active = el; },
  addEventListener: () => {},
  removeEventListener: () => {},
  getElementById: (id: string) => sectionFakes[id.replace('dot-sec-', '')] ?? null,
};

beforeEach(() => {
  answers = {
    [RULES]: () => ({ rules: savedRules }),
    [TEAM]: () => ({ delegateIds: ['scout'], implied: [] }),
    '/connectors': () => ({ connectors: [] }),
  };
  api.mockReset();
  api.mockImplementation(async (path: string, method = 'GET') => {
    if (path === '/dots' && method === 'POST') return { id: 'created' };
    if (answers[path]) return answers[path]();
    if (path.endsWith('/connectors')) return { grants: [] };
    if (path.endsWith('/coding-agents')) return { enabled: false };
    if (path.endsWith('/outside-text')) return { alarm: true, trusted: [] };
    return {};
  });
  focusSpy.focused = false;
  active = body;
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('document', doc);
});
afterEach(async () => {
  await act(async () => roots.splice(0).forEach((root) => root.unmount()));
  vi.unstubAllGlobals();
});

async function open() {
  const mutate = vi.fn(async () => true);
  const dialog: Dialog = { type: 'dot', spaceId: 's1', dot: lead };
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(
      <WorkspaceDialog dialog={dialog} state={state} workspace={workspace} mutate={mutate} onClose={vi.fn()} />,
    );
  });
  roots.push(root);
  const retryButton = (): ReactTestInstance =>
    root.root
      .find((node) => node.props['aria-labelledby'] === 'dot-sec-rules')
      .find((node) => typeof node.type === 'string' && node.props.role === 'alert')
      .findByType('button');
  return { retryButton };
}

describe('Focus after Retry', () => {
  it('hands focus to the loaded rules section once the retry succeeds', async () => {
    answers[RULES] = failing;
    const { retryButton } = await open();
    const retryBtn = { tag: 'button' };
    active = retryBtn;
    await act(async () => retryButton().props.onClick());
    // Still failing: focus stays on the Retry button, no loaded control focused.
    expect(focusSpy.focused).toBe(false);
    expect(active).toBe(retryBtn);

    answers[RULES] = () => ({ rules: savedRules });
    await act(async () => retryButton().props.onClick());
    expect(focusSpy.focused).toBe(true);
  });

  it('keeps focus on Retry when the reload fails again', async () => {
    answers[RULES] = failing;
    const { retryButton } = await open();
    const retryBtn = { tag: 'button' };
    active = retryBtn;
    await act(async () => retryButton().props.onClick());
    await act(async () => retryButton().props.onClick());
    expect(focusSpy.focused).toBe(false);
    expect(active).toBe(retryBtn);
  });

  it('does not pull focus back when the user moved to another control', async () => {
    answers[RULES] = failing;
    const { retryButton } = await open();
    const retryBtn = { tag: 'button' };
    active = retryBtn;
    let resolveRules!: (value: unknown) => void;
    const rulesPromise = new Promise((resolve) => (resolveRules = resolve));
    answers[RULES] = () => rulesPromise;
    await act(async () => retryButton().props.onClick());
    // The user Tabbed away before the reload resolved.
    const otherControl = { tag: 'input' };
    active = otherControl;
    await act(async () => resolveRules({ rules: savedRules }));
    expect(focusSpy.focused).toBe(false);
    expect(active).toBe(otherControl);
  });
});
