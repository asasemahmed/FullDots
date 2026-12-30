import { renderToStaticMarkup } from 'react-dom/server';
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({
  api: vi.fn(),
  authHeaders: () => ({}),
}));
import { ConnectorForm, rowAs } from '../src/client/ConnectorSheet';
import {
  ConnectorsSettings,
  connectorToDraft,
  draftToBody,
  emptyDraft,
  knownEnv,
  secretNameMessage,
  validateDraft,
  type ConnectorsData,
} from '../src/client/ConnectorsSettings';
import {
  ApprovalModeField,
  DotConnectorGrants,
  selectAllReads,
  toggleTool,
  type GrantInput,
} from '../src/client/DotConnectorGrants';
import { WorkspaceDialog } from '../src/client/WorkspaceDialog';
import { connectorPresets } from '../src/shared/connector-presets';
import type {
  ConnectorToolInfo,
  ConnectorView,
  State,
  WorkspaceState,
} from '../src/shared/types';

const SECRET_VALUE = 'ghp_PLANTEDSECRETVALUE1234567890abcdef';

const tool = (
  name: string,
  extra: Partial<ConnectorToolInfo> = {},
): ConnectorToolInfo => ({
  name,
  toolName: `mcp__github__${name}`,
  description: '',
  readOnly: false,
  destructive: false,
  inputSchema: {},
  ...extra,
});

function connector(
  name: string,
  status: ConnectorView['status'],
  extra: Partial<ConnectorView> = {},
): ConnectorView {
  return {
    id: `id-${name}`,
    name,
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
    status,
    ...extra,
  };
}

const data = (
  connectors: ConnectorView[],
  allowStdio = true,
): ConnectorsData => ({ connectors, presets: connectorPresets, allowStdio });

describe('ConnectorsSettings', () => {
  it('renders a card with a status pill for every state', () => {
    const html = renderToStaticMarkup(
      <ConnectorsSettings
        initial={data([
          connector('alpha', {
            state: 'connected',
            tools: [tool('get_issue', { readOnly: true }), tool('make')],
          }),
          connector('bravo', {
            state: 'error',
            error: 'Server said no (401)',
            tools: [],
          }),
          connector('charlie', {
            state: 'missing_env',
            missing: ['GITHUB_TOKEN', 'OTHER_VAR'],
            tools: [],
          }),
          connector(
            'delta',
            { state: 'disabled', tools: [] },
            { enabled: false },
          ),
          connector('echo', { state: 'connecting', tools: [] }),
        ])}
      />,
    );
    for (const state of [
      'connected',
      'error',
      'missing_env',
      'disabled',
      'connecting',
    ])
      expect(html).toContain(`data-state="${state}"`);
    expect(html).toContain('Server said no (401)');
    expect(html).toContain('GITHUB_TOKEN');
    expect(html).toContain('OTHER_VAR');
    expect(html).toContain('2 tools');
    expect(html).not.toContain('0 tools');
    // Every connector carries its logo tile.
    expect(html.split('connector-logo').length - 1).toBeGreaterThanOrEqual(5);
  });

  it('never renders a secret value on the cards', () => {
    const html = renderToStaticMarkup(
      <ConnectorsSettings
        initial={data([
          connector(
            'github',
            { state: 'connected', tools: [] },
            {
              auth: 'token',
              headers: {
                Authorization: { env: 'GITHUB_TOKEN', set: true },
                'X-Api-Key': { literal: SECRET_VALUE },
              },
              env: { SESSION_COOKIE: { literal: SECRET_VALUE } },
            },
          ),
        ])}
      />,
    );
    expect(html).not.toContain(SECRET_VALUE);
    expect(html).not.toContain('PLANTEDSECRET');
  });

  it('disables local-program presets with the host-trust note when stdio is off', () => {
    const off = renderToStaticMarkup(
      <ConnectorsSettings initial={data([], false)} />,
    );
    expect(off).toContain(
      'Local program connectors are off. Set CONNECTORS_ALLOW_STDIO=true on the server to allow them.',
    );
    const filesystem = off
      .split('data-preset="filesystem"')[1]!
      .split('data-preset=')[0]!;
    expect(filesystem).toContain('disabled=""');
    const github = off
      .split('data-preset="github"')[1]!
      .split('data-preset=')[0]!;
    expect(github).not.toContain('disabled=""');

    const on = renderToStaticMarkup(
      <ConnectorsSettings initial={data([], true)} />,
    );
    expect(on).not.toContain('Local program connectors are off');
    expect(
      on.split('data-preset="filesystem"')[1]!.split('data-preset=')[0],
    ).not.toContain('disabled=""');
  });

  it('blocks literals under secret-looking names with the server message', () => {
    const draft = {
      ...emptyDraft(),
      name: 'x',
      url: 'https://example.com/mcp',
      rows: [{ name: 'Authorization', kind: 'literal' as const, value: 'abc' }],
    };
    expect(validateDraft(draft)).toContain(secretNameMessage('Authorization'));
    expect(secretNameMessage('Authorization')).toBe(
      'Authorization holds a secret: paste it as a key, or name a variable of .env.',
    );
    // An env row must hold a variable name, never a credential.
    const credential = {
      ...draft,
      rows: [
        { name: 'Authorization', kind: 'env' as const, value: SECRET_VALUE },
      ],
    };
    expect(validateDraft(credential).join(' ')).toContain('NAME');
    const ok = {
      ...draft,
      rows: [
        { name: 'Authorization', kind: 'env' as const, value: 'GITHUB_TOKEN' },
        { name: 'Notion-Version', kind: 'literal' as const, value: '2022' },
      ],
    };
    expect(validateDraft(ok)).toEqual([]);
    expect(draftToBody(ok)).toEqual({
      name: 'x',
      transport: 'http',
      url: 'https://example.com/mcp',
      headers: {
        Authorization: { env: 'GITHUB_TOKEN' },
        'Notion-Version': { literal: '2022' },
      },
    });
  });

  it('sends a pasted key beside the connector, never inside it', () => {
    const row = { name: 'x-api-key', kind: 'key' as const, value: '' };
    const draft = {
      ...emptyDraft(),
      name: 'x',
      url: 'https://example.com/mcp',
      rows: [row],
    };
    expect(validateDraft(draft)).toEqual(['x-api-key: paste the key.']);
    const typed = { ...draft, rows: [{ ...row, value: ` ${SECRET_VALUE} ` }] };
    expect(validateDraft(typed)).toEqual([]);
    expect(draftToBody(typed)).toMatchObject({
      headers: { 'x-api-key': { env: 'KEY_X_API_KEY' } },
      keys: { KEY_X_API_KEY: SECRET_VALUE },
    });
    // What was typed as a key does not turn up as the name of a variable or as plain text.
    expect(rowAs(typed.rows[0]!, 'env').value).toBe('');
    expect(rowAs(typed.rows[0]!, 'literal').value).toBe('');
    // Nor does one that was typed where the name of a variable belongs.
    for (const secret of [SECRET_VALUE, 'AB12CD34EF56GH78IJ90KL12MN34']) {
      const wrong = { name: 'x-api-key', kind: 'env' as const, value: secret };
      const pasted = { ...rowAs(wrong, 'key'), value: secret };
      expect(draftToBody({ ...draft, rows: [pasted] })).toMatchObject({
        headers: { 'x-api-key': { env: 'KEY_X_API_KEY' } },
        keys: { KEY_X_API_KEY: secret },
      });
    }
  });

  it('finds a saved key again under a header of its own', () => {
    const draft = connectorToDraft(
      connector(
        'shop',
        { state: 'connected', tools: [] },
        {
          auth: 'token',
          headers: {
            'X-Shop-Version': { literal: '2' },
            'X-API-Key': {
              env: 'KEY_X_API_KEY',
              set: true,
              pasted: { last4: '1a2b' },
            },
          },
        },
      ),
    );
    const form = (url: string) =>
      renderToStaticMarkup(
        <ConnectorForm
          draft={{ ...draft, url }}
          allowStdio
          busy={false}
          problems={[]}
          warnings={[]}
          onChange={() => {}}
          onSave={() => {}}
          onCancel={() => {}}
        />,
      );
    const html = form('https://example.com/mcp');
    expect(html).toContain('Saved, ends in 1a2b. Paste to replace');
    expect(html).toContain('<strong>X-API-Key</strong>');
    // The key is for that host only, and the form says so before anything is saved.
    const moved = { ...draft, url: 'https://elsewhere.test/mcp' };
    expect(validateDraft(moved)).toEqual(['X-API-Key: paste the key again.']);
    const elsewhere = form(moved.url);
    expect(elsewhere).toContain('The saved key was for another address');
    expect(elsewhere).not.toContain('1a2b');
  });

  it('keeps a saved key until another is pasted or .env takes over', () => {
    const saved = connector(
      'gh',
      { state: 'connected', tools: [] },
      {
        auth: 'token',
        headers: {
          Authorization: {
            env: 'GITHUB_TOKEN',
            set: true,
            pasted: { last4: '1a2b' },
          },
        },
      },
    );
    const draft = connectorToDraft(saved);
    expect(draft.rows[0]).toMatchObject({ kind: 'key', value: '' });
    expect(validateDraft(draft)).toEqual([]);
    expect(draftToBody(draft)).toMatchObject({
      headers: { Authorization: { env: 'GITHUB_TOKEN' } },
    });
    expect(draftToBody(draft)).not.toHaveProperty('keys');
    const env = { ...draft, rows: [rowAs(draft.rows[0]!, 'env')] };
    expect(env.rows[0]!.value).toBe('GITHUB_TOKEN');
    expect(draftToBody(env).keys).toEqual({ GITHUB_TOKEN: null });
    // One that cannot be read any more has to be pasted again.
    const lost = connectorToDraft({
      ...saved,
      headers: {
        Authorization: {
          env: 'GITHUB_TOKEN',
          set: false,
          pasted: { lost: true },
        },
      },
    });
    expect(validateDraft(lost)).toEqual([
      'Authorization: paste the key again.',
    ]);
    // And it says nothing about the variable in .env.
    expect(knownEnv([saved]).size).toBe(0);
  });

  it('builds a stdio body with one argument per line', () => {
    expect(
      draftToBody({
        ...emptyDraft(),
        name: 'fs',
        transport: 'stdio',
        command: 'npx',
        args: '-y\n@modelcontextprotocol/server-filesystem\n\n/tmp',
        presetId: 'filesystem',
        rows: [{ name: 'HOME_DIR', kind: 'env', value: 'HOME' }],
      }),
    ).toEqual({
      name: 'fs',
      transport: 'stdio',
      command: 'npx',
      args: ['-y', '@modelcontextprotocol/server-filesystem', '/tmp'],
      env: { HOME_DIR: { env: 'HOME' } },
      presetId: 'filesystem',
    });
  });
});

describe('DotConnectorGrants', () => {
  const github = connector(
    'github',
    {
      state: 'connected',
      tools: [
        tool('get_issue', { readOnly: true }),
        tool('create_issue'),
        tool('delete_repo', { destructive: true }),
      ],
    },
    { presetId: 'github' },
  );
  const render = (
    connectors: ConnectorView[],
    value: GrantInput[] = [],
  ): string =>
    renderToStaticMarkup(
      <DotConnectorGrants
        connectors={connectors}
        value={value}
        onChange={() => {}}
      />,
    );
  /** The same with its tools opened, and what was changed in it. */
  async function open(value: GrantInput[]) {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    let root!: ReactTestRenderer;
    await act(async () => {
      root = create(
        <DotConnectorGrants
          connectors={[github]}
          value={value}
          onChange={() => {}}
        />,
      );
    });
    roots.push(root);
    const choose = root.root.findByProps({
      'aria-label': 'Choose tools for GitHub',
    });
    if (!choose.props['aria-expanded'])
      await act(async () => choose.props.onClick());
    return {
      root,
      group: (kind: string) => root.root.findByProps({ 'data-kind': kind }),
      ticked: () =>
        root.root
          .findAllByProps({ type: 'checkbox' })
          .filter((item) => item.props.role !== 'switch' && item.props.checked)
          .map((item) => item.parent!.findByType('code').children.join('')),
    };
  }
  const words = (node: ReactTestInstance): string =>
    node.children
      .map((child) => (typeof child === 'string' ? child : words(child)))
      .join(' ');
  const roots: ReactTestRenderer[] = [];
  afterEach(async () => {
    await act(async () => roots.splice(0).forEach((root) => root.unmount()));
    vi.unstubAllGlobals();
  });

  it('ticks read-only tools by default and leaves write tools unticked with a warning', async () => {
    const f = await open([{ connectorId: github.id, tools: '*' }]);
    expect(f.ticked()).toEqual(['get_issue']);
    const reads = words(f.group('reads'));
    expect(reads).toContain('Reads');
    expect(reads).toContain('get_issue');
    // The reads group carries no warning.
    expect(reads).not.toContain('outside FullDots');
    const writes = words(f.group('writes'));
    expect(writes).toContain('Changes data');
    expect(writes).toContain('This can change things outside FullDots');
    expect(writes).toContain('create_issue');
    const deletes = words(f.group('destructive'));
    expect(deletes).toContain('Deletes');
    expect(deletes).toContain('These can delete or overwrite data');
    expect(deletes).toContain('delete_repo');
    // Everything read-only is ticked, so there is nothing to select.
    expect(words(f.root.root)).not.toContain('Select all reads');
  });

  it('offers "Select all reads" once a read-only tool is unticked', async () => {
    const f = await open([{ connectorId: github.id, tools: ['create_issue'] }]);
    expect(words(f.group('reads'))).toContain('Select all reads');
    expect(f.ticked()).toEqual(['create_issue']);
  });

  it('keeps the tools closed until somebody asks for them', () => {
    const html = render([github], [{ connectorId: github.id, tools: '*' }]);
    expect(html).toContain('1 of 3 tools');
    expect(html).toMatch(
      /<button[^>]*aria-expanded="false"[^>]*aria-label="Choose tools for GitHub"/,
    );
    expect(html).not.toContain('get_issue');
  });

  it('opens them at once when it is on and can do nothing', () => {
    const none = render([github], [{ connectorId: github.id, tools: [] }]);
    expect(none).toContain('0 of 3 tools');
    expect(none).toContain('aria-expanded="true"');
    expect(none).toContain('get_issue');
    // Nothing can be chosen while it is not connected.
    const notion = connector('notion', {
      state: 'missing_env',
      missing: ['X'],
      tools: [],
    });
    expect(
      render([notion], [{ connectorId: notion.id, tools: '*' }]),
    ).not.toContain('aria-expanded');
  });

  it('renders a logo per connector and a switch that starts off', () => {
    const notion = connector('notion', { state: 'connected', tools: [] });
    const html = render([github, notion]);
    expect(html.match(/connector-logo"/g)).toHaveLength(2);
    expect(html.match(/role="switch"/g)).toHaveLength(2);
    expect(html).toContain('aria-label="Use GitHub"');
    expect(html).not.toMatch(/role="switch"[^>]*checked/);
    expect(html.match(/data-on="false"/g)).toHaveLength(2);
    // Tools only appear once the connector is switched on.
    expect(html).toContain('3 tools');
    expect(html).not.toContain('Choose tools');
    expect(html).not.toContain('get_issue');
  });

  it('shows the not-connected hint for a connector that is not connected', () => {
    const html = render([
      connector('notion', { state: 'missing_env', missing: ['X'], tools: [] }),
    ]);
    expect(html).toContain('Not connected yet');
  });

  it('shows an empty state without connectors and skips disabled ones', () => {
    expect(render([])).toContain(
      'No connectors yet. Add one in Store → Connectors.',
    );
    const off = connector(
      'off',
      { state: 'disabled', tools: [] },
      { enabled: false },
    );
    const html = render([off]);
    expect(html).not.toContain('data-connector');
    expect(html).toContain('Store → Connectors');
  });

  it('turns "*" into an explicit list when a write tool is ticked, and back again', () => {
    const tools = github.status.tools;
    const ticked = toggleTool(
      {
        connectorId: github.id,
        tools: '*',
        overrides: { create_issue: 'ask' },
      },
      tools,
      'create_issue',
      true,
    );
    expect(ticked.tools).toEqual(['get_issue', 'create_issue']);
    expect(ticked.overrides).toEqual({ create_issue: 'ask' });
    const back = toggleTool(ticked, tools, 'create_issue', false);
    expect(back.tools).toBe('*');
    const without = toggleTool(back, tools, 'get_issue', false);
    expect(without.tools).toEqual([]);
  });

  it('selects all reads without dropping ticked write tools', () => {
    const tools = github.status.tools;
    expect(
      selectAllReads({ connectorId: github.id, tools: [] }, tools).tools,
    ).toBe('*');
    expect(
      selectAllReads({ connectorId: github.id, tools: ['create_issue'] }, tools)
        .tools,
    ).toEqual(['create_issue', 'get_issue']);
  });
});

describe('ApprovalModeField', () => {
  it('shows three choices with titles and descriptions as a radio group', () => {
    const html = renderToStaticMarkup(
      <ApprovalModeField value="sensitive" onChange={() => {}} />,
    );
    expect(html).toContain('id="dot-approval-mode"');
    expect(html).toContain('role="radiogroup"');
    expect(html.match(/type="radio"/g)).toHaveLength(3);
    // The title of the page says it already, so this one is for screen readers.
    expect(html).toMatch(/<h3 class="dot-vh"[^>]*>When should it ask you\?</);
    expect(html).toContain('Ask before sensitive actions');
    expect(html).toContain('Ask before any change');
    expect(html).toContain('Never ask');
    expect(html).toContain(
      'Paying, deleting, Send buttons and risky commands or tools wait for you',
    );
    expect(html).toContain('Anything that changes data waits for you');
    expect(html).toContain(
      'Paying, deleting and changes in FullDots still wait for you',
    );
  });

  it('marks the recommended mode and checks only the selected card', () => {
    const html = renderToStaticMarkup(
      <ApprovalModeField value="writes" onChange={() => {}} />,
    );
    expect(html.match(/Recommended/g)).toHaveLength(1);
    expect(html.match(/checked=""/g)).toHaveLength(1);
    expect(html).toMatch(/checked="" value="writes"/);
    expect(html).toContain('data-selected="true"');
  });

  it('warns in red only for "off"', () => {
    const off = renderToStaticMarkup(
      <ApprovalModeField value="off" onChange={() => {}} />,
    );
    expect(off).toContain(
      'It will send and publish without asking. Passwords and codes, what you set to ask, and a first message to a Dot that is not its teammate still come to you.',
    );
    expect(off).toContain('dp-warning');
    const sensitive = renderToStaticMarkup(
      <ApprovalModeField value="sensitive" onChange={() => {}} />,
    );
    expect(sensitive).not.toContain('dp-warning');
    expect(sensitive).not.toContain('will send and publish');
  });
});

describe('WorkspaceDialog', () => {
  const workspace = {
    spaces: [],
    dots: [],
    setup: { missing: [], search: false, browser: false, voice: false },
  } as unknown as WorkspaceState;
  const state = {
    settings: { researchAllowed: true, memoryAllowed: true },
  } as unknown as State;

  it('renders Settings as a page with its tabs', () => {
    const html = renderToStaticMarkup(
      <WorkspaceDialog
        dialog={{ type: 'settings' }}
        state={state}
        workspace={workspace}
        onClose={() => {}}
        mutate={async () => true}
      />,
    );
    expect(html).toContain('role="tab"');
    for (const tab of ['General', 'Computers', 'About'])
      expect(html).toContain(tab);
    expect(html).toContain('Service setup');
  });

  it('puts the approval mode in the Dot form, defaulting to sensitive', () => {
    const html = renderToStaticMarkup(
      <WorkspaceDialog
        dialog={{ type: 'dot', spaceId: 's1' }}
        state={state}
        workspace={workspace}
        onClose={() => {}}
        mutate={async () => true}
      />,
    );
    expect(html).toContain('Create Dot');
    expect(html).toContain('class="dlg-footer"');
    expect(html).toContain('id="dot-approval-mode"');
    expect(html).toContain('role="radiogroup"');
    expect(html).toMatch(/checked="" value="sensitive"/);
    expect(html).not.toContain('will send and publish');
  });
});
