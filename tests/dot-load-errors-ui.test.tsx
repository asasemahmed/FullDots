// Edit Dot when the saved rules or teammates do not load. Saving either replaces the whole set on
// the server, so a form that never saw the saved one must not send it.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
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
const other = makeDot('other', 'Other');
const workspace = {
  spaces: [{ id: 's1', name: 'General' }],
  dots: [
    lead,
    other,
    makeDot('scout', 'Scout'),
    makeDot('writer', 'Writer'),
    makeDot('critic', 'Critic'),
  ],
  setup: { missing: [], search: false, browser: false, voice: false },
} as unknown as WorkspaceState;
const state = {
  settings: { researchAllowed: true, memoryAllowed: true },
} as unknown as State;
const savedRules: DotRules = {
  ...emptyRules(),
  send_messages: 'never',
  run_shell: 'never',
};
const savedTeam = ['scout', 'writer'];

const RULES = '/dots/lead/rules';
const TEAM = '/dots/lead/team';
const roots: ReactTestRenderer[] = [];
/** What a GET answers, per path; a test replaces an entry to make it fail or wait. */
let answers: Record<string, () => unknown>;
const failing = () => {
  throw new Error('Fixture load failed.');
};

beforeEach(() => {
  answers = {
    [RULES]: () => ({ rules: savedRules }),
    [TEAM]: () => ({ delegateIds: savedTeam, implied: [] }),
    '/dots/other/rules': () => ({
      rules: { ...emptyRules(), publish: 'never' },
    }),
    '/dots/other/team': () => ({ delegateIds: ['critic'], implied: [] }),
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
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('document', {
    activeElement: null,
    addEventListener: () => {},
    removeEventListener: () => {},
  });
});
afterEach(async () => {
  await act(async () => roots.splice(0).forEach((root) => root.unmount()));
  vi.unstubAllGlobals();
});

async function open(dot?: Dot) {
  const mutate = vi.fn(
    async (_path: string, _method: string, _body?: unknown) => true,
  );
  const onClose = vi.fn();
  const element = (dialog: Dialog) => (
    <WorkspaceDialog
      dialog={dialog}
      state={state}
      workspace={workspace}
      mutate={mutate}
      onClose={onClose}
    />
  );
  const dialogFor = (shown?: Dot): Dialog => ({
    type: 'dot',
    spaceId: 's1',
    ...(shown ? { dot: shown } : {}),
  });
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(element(dialogFor(dot)));
  });
  roots.push(root);

  const section = (id: string) =>
    root.root.find((node) => node.props['aria-labelledby'] === `dot-sec-${id}`);
  const radio = (category: string, rule: string) =>
    section('rules')
      .find((node) => node.props['data-category'] === category)
      .find((node) => node.type === 'input' && node.props.value === rule);
  const teammate = (name: string) =>
    section('team')
      .findAllByType('label')
      .find((label) => label.findByType('strong').props.children === name)!
      .findByType('input');
  /** Like a browser: a disabled control does not react. */
  const use = async (
    control: () => ReturnType<typeof radio>,
    checked = true,
  ) => {
    if (control().props.disabled) return;
    await act(async () => control().props.onChange({ target: { checked } }));
  };
  const withRole = (id: string, role: string) =>
    section(id).findAll(
      (node) => typeof node.type === 'string' && node.props.role === role,
    );
  return {
    root,
    mutate,
    onClose,
    radio,
    teammate,
    pickRule: (category: string, rule: string) =>
      use(() => radio(category, rule)),
    tick: (name: string) => use(() => teammate(name)),
    alerts: (id: string) => withRole(id, 'alert'),
    statuses: (id: string) => withRole(id, 'status'),
    retry: async (id: string) => {
      const button = withRole(id, 'alert')[0]!.findByType('button');
      expect(button.props.type).toBe('button');
      await act(async () => button.props.onClick());
    },
    rename: (name: string) =>
      act(async () =>
        root.root
          .findByProps({ id: 'entity-name' })
          .props.onChange({ target: { value: name } }),
      ),
    show: (next?: Dot) =>
      act(async () => root.update(element(dialogFor(next)))),
    submit: () =>
      act(async () =>
        root.root.findByType('form').props.onSubmit({ preventDefault() {} }),
      ),
    /** The body sent to a path, or undefined when nothing was sent there. */
    sent: (path: string) =>
      mutate.mock.calls.find(([called]) => called === path)?.[2],
  };
}

describe('Edit Dot when saved rules or teammates do not load', () => {
  it('shows an error in both sections, locks them and still saves the other fields', async () => {
    answers[RULES] = failing;
    answers[TEAM] = failing;
    const f = await open(lead);
    for (const id of ['rules', 'team']) {
      expect(f.alerts(id)).toHaveLength(1);
      expect(
        f.alerts(id)[0]!.findByType('span').props.children.join(''),
      ).toContain('Fixture load failed.');
    }
    // An unknown rule must not look like Inherit.
    expect(f.radio('send_messages', 'inherit').props.checked).toBe(false);
    expect(f.radio('publish', 'ask').props.disabled).toBe(true);
    expect(f.teammate('Critic').props.disabled).toBe(true);

    await f.pickRule('publish', 'ask');
    await f.tick('Critic');
    await f.rename('Captain');
    await f.submit();
    expect(f.sent('/dots/lead')).toMatchObject({ name: 'Captain' });
    expect(f.sent(RULES)).toBeUndefined();
    expect(f.sent(TEAM)).toBeUndefined();
    expect(f.onClose).toHaveBeenCalledOnce();
  });

  it('keeps the saved rules when only they fail, and saves the teammates', async () => {
    answers[RULES] = failing;
    const f = await open(lead);
    await f.pickRule('publish', 'ask');
    await f.tick('Critic');
    await f.submit();
    expect(f.sent(RULES)).toBeUndefined();
    expect(f.sent(TEAM)).toEqual({
      delegateIds: ['scout', 'writer', 'critic'],
    });
    expect(f.alerts('rules')).toHaveLength(1);
    expect(f.alerts('team')).toHaveLength(0);
  });

  it('keeps the saved teammates when only they fail, and saves the rules', async () => {
    answers[TEAM] = failing;
    const f = await open(lead);
    await f.tick('Critic');
    await f.pickRule('publish', 'ask');
    await f.submit();
    expect(f.sent(TEAM)).toBeUndefined();
    expect(f.sent(RULES)).toEqual({ rules: { ...savedRules, publish: 'ask' } });
    expect(f.alerts('team')).toHaveLength(1);
    expect(f.alerts('rules')).toHaveLength(0);
  });

  it('treats an unreadable answer as a failed load', async () => {
    answers[RULES] = () => ({ error: 'unreadable' });
    answers[TEAM] = () => ({ error: 'unreadable' });
    const f = await open(lead);
    expect(f.alerts('rules')).toHaveLength(1);
    expect(f.alerts('team')).toHaveLength(1);
  });

  it('stays locked while loading, and a late answer keeps what was typed meanwhile', async () => {
    let answerRules!: (value: unknown) => void;
    let answerTeam!: (value: unknown) => void;
    const lateRules = new Promise((resolve) => (answerRules = resolve));
    const lateTeam = new Promise((resolve) => (answerTeam = resolve));
    answers[RULES] = () => lateRules;
    answers[TEAM] = () => lateTeam;
    const f = await open(lead);
    expect(f.statuses('rules')).toHaveLength(1);
    expect(f.statuses('team')).toHaveLength(1);
    await f.pickRule('publish', 'ask');
    await f.tick('Critic');
    await f.rename('Captain');
    await f.submit();
    expect(f.sent('/dots/lead')).toMatchObject({ name: 'Captain' });
    expect(f.sent(RULES)).toBeUndefined();
    expect(f.sent(TEAM)).toBeUndefined();

    await act(async () => {
      answerRules({ rules: savedRules });
      answerTeam({ delegateIds: savedTeam, implied: [] });
    });
    expect(f.statuses('rules')).toHaveLength(0);
    expect(f.radio('run_shell', 'never').props.checked).toBe(true);
    expect(f.teammate('Scout').props.checked).toBe(true);
    expect(f.root.root.findByProps({ id: 'entity-name' }).props.value).toBe(
      'Captain',
    );
  });

  it('loads again with Retry, keeps edits in the other section and then sends every rule', async () => {
    answers[RULES] = failing;
    const f = await open(lead);
    await f.tick('Critic');
    await f.retry('rules');
    expect(f.alerts('rules')).toHaveLength(1);
    answers[RULES] = () => ({ rules: savedRules });
    await f.retry('rules');
    expect(f.alerts('rules')).toHaveLength(0);
    expect(f.radio('send_messages', 'never').props.checked).toBe(true);
    await f.pickRule('publish', 'ask');
    await f.submit();
    expect(f.sent(RULES)).toEqual({ rules: { ...savedRules, publish: 'ask' } });
    expect(f.sent(TEAM)).toEqual({
      delegateIds: ['scout', 'writer', 'critic'],
    });
  });

  it('locks nothing for a new Dot', async () => {
    const f = await open();
    expect(f.alerts('rules')).toHaveLength(0);
    expect(f.statuses('rules')).toHaveLength(0);
    expect(f.radio('publish', 'inherit').props.checked).toBe(true);
    await f.pickRule('publish', 'never');
    await f.tick('Scout');
    await f.submit();
    expect(f.sent('/dots/created/rules')).toEqual({
      rules: { ...emptyRules(), publish: 'never' },
    });
    expect(f.sent('/dots/created/team')).toEqual({ delegateIds: ['scout'] });
  });

  it('carries nothing over when the dialog switches to another Dot', async () => {
    const f = await open(lead);
    await f.pickRule('publish', 'ask');
    await f.tick('Critic');
    answers['/dots/other/rules'] = failing;
    answers['/dots/other/team'] = failing;
    await f.show(other);
    expect(f.alerts('rules')).toHaveLength(1);
    await f.submit();
    expect(f.sent('/dots/other')).toBeDefined();
    expect(f.sent('/dots/other/rules')).toBeUndefined();
    expect(f.sent('/dots/other/team')).toBeUndefined();
  });

  it('ignores a late answer for the Dot shown before', async () => {
    let answerRules!: (value: unknown) => void;
    const lateRules = new Promise((resolve) => (answerRules = resolve));
    answers[RULES] = () => lateRules;
    const f = await open(lead);
    await f.show(other);
    await act(async () => answerRules({ rules: savedRules }));
    expect(f.radio('publish', 'never').props.checked).toBe(true);
    expect(f.radio('send_messages', 'inherit').props.checked).toBe(true);
  });
});
