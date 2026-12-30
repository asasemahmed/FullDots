import { renderToStaticMarkup } from 'react-dom/server';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({
  api: vi.fn(),
  authHeaders: () => ({}),
}));
import { DotRulesEditor, ruleOptions } from '../src/client/DotRulesEditor';
import {
  DotConnectorGrants,
  setTreatAs,
  type GrantInput,
} from '../src/client/DotConnectorGrants';
import { WorkspaceDialog } from '../src/client/WorkspaceDialog';
import {
  emptyRules,
  inheritOutcome,
  LOCKED_CATEGORIES,
  RULE_CATEGORIES,
  RULE_LABELS,
  type DotRules,
  type RuleCategory,
} from '../src/shared/rules';
import type {
  ApprovalMode,
  ConnectorView,
  Dot,
  State,
  WorkspaceState,
} from '../src/shared/types';

const render = (value: DotRules, mode: ApprovalMode = 'sensitive') =>
  renderToStaticMarkup(
    <DotRulesEditor value={value} mode={mode} onChange={() => {}} />,
  );
/** The markup of one category's row. */
const row = (html: string, category: string) => {
  const start = html.indexOf(`data-category="${category}"`);
  expect(start).toBeGreaterThan(-1);
  return html.slice(start, html.indexOf('</li>', start));
};

/** What the choice of a row shows as chosen: [value, label]. */
const chosen = (html: string, category: string) =>
  row(html, category)
    .match(/<option value="([^"]*)" selected="">([^<]*)<\/option>/)
    ?.slice(1);

describe('DotRulesEditor', () => {
  it('has one labelled choice per category, in the known order, with Default chosen', () => {
    const html = render(emptyRules());
    expect(html.match(/<select/g)).toHaveLength(RULE_CATEGORIES.length);
    expect(
      [...html.matchAll(/data-category="([^"]+)"/g)].map((match) => match[1]),
    ).toEqual([...RULE_CATEGORIES]);
    for (const category of RULE_CATEGORIES) {
      const markup = row(html, category);
      const [, id] = markup.match(/<label[^>]* for="([^"]+)"/)!;
      expect(markup).toContain(`<select id="${id}"`);
      const [, name] = markup.match(/<select[^>]* aria-labelledby="([^"]+)"/)!;
      expect(markup).toContain(`id="${name}">${RULE_LABELS[category]}<`);
      expect(chosen(html, category)![0]).toBe('inherit');
      expect(markup).toContain('Ask me first');
      expect(markup).toContain('Never');
    }
    expect(html).toContain('Hand work to teammates');
    expect(html).not.toContain('Inherit');
  });

  it('offers no Allow on what is locked', () => {
    const html = render(emptyRules());
    for (const category of RULE_CATEGORIES) {
      const locked = LOCKED_CATEGORIES.includes(category);
      expect(row(html, category).includes('value="allow"')).toBe(!locked);
      expect(row(html, category).match(/<option/g)).toHaveLength(
        locked ? 3 : 4,
      );
    }
    expect(
      ruleOptions('spend_money', 'off').map((option) => option.value),
    ).toEqual(['inherit', 'ask', 'never']);
  });

  it('says in the first choice what happens now, in every mode', () => {
    const words = {
      ask: 'Default (asks first)',
      allow: 'Default (does not ask)',
      some: 'Default (asks for risky ones)',
    };
    for (const mode of ['sensitive', 'writes', 'off'] as const) {
      const html = render(emptyRules(), mode);
      for (const category of RULE_CATEGORIES)
        expect(chosen(html, category)).toEqual([
          'inherit',
          words[inheritOutcome(category, mode)],
        ]);
    }
    const label = (category: RuleCategory, mode: ApprovalMode) =>
      ruleOptions(category, mode)[0]!.label;
    expect(label('spend_money', 'off')).toBe(words.ask);
    expect(label('run_shell', 'off')).toBe(words.allow);
    expect(label('run_shell', 'writes')).toBe(words.ask);
    expect(label('hand_off_work', 'writes')).toBe(words.allow);
    expect(label('send_messages', 'sensitive')).toBe(words.some);
  });

  it('does not promise a question that Full access skips', () => {
    expect(ruleOptions('change_fulldots', 'off')[0]!.label).toBe(
      'Default (asks first)',
    );
    expect(ruleOptions('change_fulldots', 'off', true)[0]!.label).toBe(
      'Default (mostly does not ask)',
    );
    expect(ruleOptions('spend_money', 'off', true)[0]!.label).toBe(
      'Default (asks first)',
    );
  });

  it('warns in red when Allow is chosen for sending, publishing or shell commands', () => {
    const html = render({
      ...emptyRules(),
      send_messages: 'allow',
      run_shell: 'allow',
      write_files: 'allow',
    });
    expect(row(html, 'send_messages')).toContain('class="dr-warning"');
    expect(row(html, 'send_messages')).toContain(
      'This Dot will send messages without asking you, in every mode',
    );
    // The choice itself names the warning.
    const [, id] = row(html, 'send_messages').match(
      /class="dr-warning" id="([^"]+)"/,
    )!;
    expect(row(html, 'send_messages')).toMatch(
      new RegExp(`<select[^>]*aria-describedby="[^"]*${id}"`),
    );
    expect(row(html, 'run_shell')).toContain('class="dr-warning"');
    expect(row(html, 'write_files')).not.toContain('dr-warning');
    expect(row(html, 'publish')).not.toContain('dr-warning');
    expect(chosen(html, 'send_messages')).toEqual(['allow', 'Allow']);
  });

  it('marks what is set, and sets all of it back at once', async () => {
    const focus = vi.fn();
    const onChange = vi.fn();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let root!: ReactTestRenderer;
    const show = (value: DotRules, disabled = false) =>
      act(async () => {
        const editor = (
          <DotRulesEditor
            value={value}
            mode="sensitive"
            onChange={onChange}
            disabled={disabled}
          />
        );
        if (root) root.update(editor);
        else
          root = create(editor, {
            createNodeMock: () => ({ querySelector: () => ({ focus }) }),
          });
      });
    const set = () =>
      root.root
        .findAllByType('select')
        .filter((item) => item.props['data-set'])
        .map((item) => item.props.value);
    await show(emptyRules());
    expect(root.root.findAllByType('button')).toHaveLength(0);
    expect(set()).toEqual([]);
    await show({ ...emptyRules(), publish: 'never', run_shell: 'ask' });
    expect(set()).toEqual(['never', 'ask']);
    const reset = root.root.findByType('button');
    expect(reset.props.children).toBe('Reset all to default');
    await act(async () => reset.props.onClick());
    expect(onChange).toHaveBeenCalledExactlyOnceWith(emptyRules());
    // The button is gone after this, so the focus has to go somewhere.
    expect(focus).toHaveBeenCalledOnce();
    // Rules that are not known show no choice and cannot be set back.
    await show(emptyRules(), true);
    for (const item of root.root.findAllByType('select')) {
      expect(item.props).toMatchObject({ value: '', disabled: true });
      expect(item.findAllByType('option')[0]!.props.children).toBe(
        'Not loaded',
      );
    }
    expect(root.root.findAllByType('button')).toHaveLength(0);
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });
});

describe('Rules in the Dot dialog', () => {
  it('shows a Rules section in the Dot form', () => {
    const html = renderToStaticMarkup(
      <WorkspaceDialog
        dialog={{
          type: 'dot',
          spaceId: 's1',
          dot: {
            id: 'd1',
            name: 'Scout',
            instructions: 'Find things.',
            spaceId: 's1',
            spaceIds: ['s1'],
            researchAllowed: true,
            memoryAllowed: true,
            approvalMode: 'off',
          } as Dot,
        }}
        state={
          {
            settings: { researchAllowed: true, memoryAllowed: true },
          } as unknown as State
        }
        workspace={
          {
            spaces: [{ id: 's1', name: 'Everyday' }],
            dots: [],
            setup: { missing: [], search: false, browser: false, voice: false },
          } as unknown as WorkspaceState
        }
        onClose={() => {}}
        mutate={async () => true}
      />,
    );
    expect(html).toContain('id="dot-sec-rules"');
    expect(html).toContain('class="dr-root"');
    // The editor follows the mode chosen in the same dialog.
    expect(row(html, 'run_shell')).toContain('Default (does not ask)');
    // The saved rules are still on their way here, and none is shown as chosen.
    expect(chosen(html, 'run_shell')).toEqual(['', 'Not loaded']);
  });
});

describe('connector "Treat as"', () => {
  const github: ConnectorView = {
    id: 'gh',
    name: 'github',
    transport: 'http',
    url: 'https://example.com/mcp',
    command: null,
    args: [],
    cwd: null,
    headers: {},
    env: {},
    callTimeoutMs: 30_000,
    enabled: true,
    presetId: null,
    auth: 'none',
    createdAt: 1,
    updatedAt: 1,
    status: {
      state: 'connected',
      tools: [
        {
          name: 'get_issue',
          toolName: 'mcp__github__get_issue',
          description: '',
          readOnly: true,
          destructive: false,
          inputSchema: {},
        },
        {
          name: 'create_issue',
          toolName: 'mcp__github__create_issue',
          description: '',
          readOnly: false,
          destructive: false,
          inputSchema: {},
        },
      ],
    },
  };

  it('offers a Treat as choice for each granted tool and keeps the pinned one', async () => {
    const grant: GrantInput = {
      connectorId: 'gh',
      tools: ['create_issue'],
      categories: { create_issue: 'publish' },
    };
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const onChange = vi.fn();
    let root!: ReactTestRenderer;
    await act(async () => {
      root = create(
        <DotConnectorGrants
          connectors={[github]}
          value={[grant]}
          onChange={onChange}
        />,
      );
    });
    await act(async () =>
      root.root
        .findByProps({ 'aria-label': 'Choose tools for github' })
        .props.onClick(),
    );
    // Not granted: no choice, so there is this one only.
    const treat = root.root.findByType('select');
    expect(treat.props['aria-label']).toBe('Treat create_issue as');
    expect(treat.props.value).toBe('publish');
    expect(
      treat.findAllByType('option').map((item) => item.props.children),
    ).toEqual(expect.arrayContaining(['Automatic', 'Publish']));
    await act(async () =>
      treat.props.onChange({ target: { value: 'send_messages' } }),
    );
    expect(onChange).toHaveBeenCalledExactlyOnceWith([
      { ...grant, categories: { create_issue: 'send_messages' } },
    ]);
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it('pins and unpins a tool', () => {
    const grant: GrantInput = { connectorId: 'gh', tools: ['create_issue'] };
    const pinned = setTreatAs(grant, 'create_issue', 'spend_money');
    expect(pinned.categories).toEqual({ create_issue: 'spend_money' });
    expect(setTreatAs(pinned, 'create_issue', '')).toEqual(grant);
    expect(setTreatAs(grant, 'create_issue', 'not_a_category')).toEqual(grant);
  });
});
