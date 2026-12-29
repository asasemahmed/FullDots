// The Dot form: a short first page, a page for each topic, and Full access behind a question.
import { useState, type ReactElement } from 'react';
import {
  act,
  create,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
const { api } = vi.hoisted(() => ({ api: vi.fn() }));
vi.mock('../src/client/api', () => ({ api, authHeaders: () => ({}) }));
vi.mock('../src/client/Mascot', async (original) => ({
  ...(await original<object>()),
  Mascot: () => null,
}));
vi.mock('react-dom', async (original) => ({
  ...(await original<object>()),
  flushSync: (run: () => void) => run(),
}));
import { ApprovalModeField } from '../src/client/DotConnectorGrants';
import { DotRulesEditor } from '../src/client/DotRulesEditor';
import { DotSwitchRow, PAGE_OF } from '../src/client/dot-form';
import { MANAGE_TEXT } from '../src/client/managing/areas';
import { WorkspaceDialog } from '../src/client/WorkspaceDialog';
import {
  advancedSummary,
  asksSummary,
  dotsSummary,
  memorySummary,
  rulesSummary,
  toolsSummary,
} from '../src/client/dot-form-summary';
import { MANAGE_AREAS, type ManageArea } from '../src/shared/managing';
import { emptyRules } from '../src/shared/rules';
import type { Dot, State, WorkspaceState } from '../src/shared/types';

const scout = {
  id: 'scout',
  name: 'Scout',
  instructions: 'Find things and report back.',
  spaceId: 's1',
  spaceIds: ['s1'],
  researchAllowed: true,
  memoryAllowed: true,
  approvalMode: 'writes',
  manages: ['routines'],
} as unknown as Dot;
const workspace = {
  spaces: [{ id: 's1', name: 'Everyday' }],
  dots: [scout],
  setup: { missing: [], search: false, browser: false, voice: false },
} as unknown as WorkspaceState;
const state = {
  settings: { researchAllowed: true, memoryAllowed: true },
} as unknown as State;

/** Every part of the form that a link can open, and the page it is on. */
const LINKS = {
  model: 'home',
  approvals: 'asks',
  rules: 'rules',
  connectors: 'use',
  access: 'use',
  memory: 'memory',
  notes: 'memory',
  team: 'dots',
  managing: 'dots',
  fallback: 'advanced',
  replies: 'advanced',
  agent: 'agent',
};

const textOf = (node: ReactTestInstance | string): string =>
  typeof node === 'string' ? node : node.children.map(textOf).join('');

let failing: Set<string>;
/** The Dots that may hand work to the one in the form. */
let worksFor: string[] = [];
let note: string;
const roots: ReactTestRenderer[] = [];
beforeEach(() => {
  failing = new Set();
  worksFor = [];
  note = 'Lives in Cairo.';
  api.mockReset();
  api.mockImplementation(
    async (path: string, method = 'GET', body?: unknown) => {
      if (failing.has(`${method} ${path}`)) throw new Error('Fixture failed.');
      if (path === '/connectors') return { connectors: [] };
      if (path.endsWith('/connectors')) return { grants: [] };
      if (path.endsWith('/rules')) return { rules: emptyRules() };
      if (path.endsWith('/team'))
        return { delegateIds: [], implied: [], worksFor };
      if (path.endsWith('/coding-agents')) return { enabled: false };
      if (path.endsWith('/outside-text')) return { alarm: true, trusted: [] };
      if (path.endsWith('/versions')) return { versions: [] };
      if (path.endsWith('/notes'))
        return method === 'PUT' ? body : { text: note };
      return {};
    },
  );
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('document', {
    activeElement: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    getElementById: () => null,
  });
});
afterEach(async () => {
  await act(async () => roots.splice(0).forEach((root) => root.unmount()));
  vi.unstubAllGlobals();
});

async function open(
  dot: Dot | null = scout,
  section?: string,
  options: {
    createNodeMock?: (element: ReactElement) => unknown;
    onDialog?: (dialog: unknown) => void;
    problem?: string;
  } = {},
) {
  const mutate = vi.fn(
    async (_path: string, _method: string, _body?: unknown) => true,
  );
  const onClose = vi.fn();
  let root!: ReactTestRenderer;
  await act(async () => {
    root = create(
      <WorkspaceDialog
        dialog={{
          type: 'dot',
          spaceId: 's1',
          ...(dot ? { dot } : {}),
          ...(section ? { section } : {}),
        }}
        state={state}
        workspace={workspace}
        mutate={mutate}
        onClose={onClose}
        {...(options.onDialog ? { onDialog: options.onDialog } : {})}
        {...(options.problem ? { problem: options.problem } : {})}
      />,
      options.createNodeMock
        ? { createNodeMock: options.createNodeMock }
        : undefined,
    );
  });
  roots.push(root);
  const pages = () =>
    root.root.findAll(
      (node) => node.type === 'div' && !!node.props['data-page'],
    );
  const row = (id: string) =>
    root.root.find(
      (node) => node.type === 'button' && node.props.id === `dot-row-${id}`,
    );
  const radio = (value: string) =>
    root.root
      .findByProps({ id: 'dot-approval-mode' })
      .find((node) => node.type === 'input' && node.props.value === value);
  const text = () => JSON.stringify(root.toJSON());
  return {
    root,
    mutate,
    onClose,
    radio,
    text,
    pages,
    /** The page in view, and it must be the only one. */
    page: () =>
      pages()
        .filter((node) => !node.props.hidden)
        .map((node) => node.props['data-page'] as string)
        .join(),
    on: (id: string) => pages().find((n) => n.props['data-page'] === id)!,
    go: (id: string) => act(async () => row(id).props.onClick()),
    backName: () =>
      root.root.findByProps({ className: 'dlg-close dlg-back' }).props[
        'aria-label'
      ],
    back: () =>
      act(async () =>
        root.root
          .findByProps({ className: 'dlg-close dlg-back' })
          .props.onClick(),
      ),
    heading: () => textOf(root.root.find((n) => n.props.id === 'dialog-title')),
    summary: (id: string) =>
      row(id).findByProps({ className: 'dlg-row-value' }).props.children,
    choose: (value: string) =>
      act(async () => radio(value).props.onChange({ target: {} })),
    press: (label: string) =>
      act(async () =>
        root.root
          .find(
            (node) => node.type === 'button' && node.props.children === label,
          )
          .props.onClick(),
      ),
    save: () =>
      act(async () =>
        root.root.findByType('form').props.onSubmit({ preventDefault() {} }),
      ),
    sent: () => mutate.mock.calls[0]?.[2] as Record<string, unknown>,
  };
}

describe('the pages of the form', () => {
  it('starts on the first page, where each row says what is set', async () => {
    const f = await open();
    expect(f.page()).toBe('home');
    expect(f.heading()).toBe('Edit Scout');
    expect(
      ['asks', 'use', 'memory', 'dots', 'advanced'].map(f.summary),
    ).toEqual([
      'Before any change',
      '1 Space, web pages',
      'Saved memories',
      'May change routines',
      'Standard',
    ]);
    expect((await open(null)).heading()).toBe('New Dot');
  });

  it.each(Object.entries(LINKS))(
    'opens a link to %s on the page %s, at that part',
    async (section, page) => {
      const seen: string[] = [];
      vi.stubGlobal('document', {
        ...document,
        getElementById: (id: string) => ({
          focus: () => {},
          scrollIntoView: () => seen.push(id),
        }),
      });
      const f = await open(scout, section);
      expect(f.page()).toBe(page);
      expect(seen).toContain(`dot-sec-${section}`);
      expect(
        f
          .on(page)
          .findAll(
            (node) =>
              typeof node.type === 'string' &&
              node.props.id === `dot-sec-${section}`,
          ),
      ).toHaveLength(1);
      // Back from there goes on to the first page.
      for (let step = 0; step < 2 && f.page() !== 'home'; step++)
        await f.back();
      expect(f.page()).toBe('home');
    },
  );

  it('knows every part that a link can name', () => {
    expect({ model: 'home', ...PAGE_OF }).toEqual(LINKS);
  });

  it('goes one step at a time, and names the page that Back returns to', async () => {
    const f = await open();
    for (const [page, title] of [
      ['asks', 'When it asks you'],
      ['use', 'What it may use'],
      ['memory', 'Memory'],
      ['dots', 'Other Dots'],
      ['advanced', 'Advanced'],
    ] as const) {
      await f.go(page);
      expect(f.page()).toBe(page);
      expect(f.heading()).toBe(`Edit Scout: ${title}`);
      expect(f.backName()).toBe('Back to Scout');
      await f.back();
      expect(f.page()).toBe('home');
    }
    for (const [from, page, title] of [
      ['asks', 'rules', 'When it asks you'],
      ['advanced', 'agent', 'Advanced'],
    ] as const) {
      await f.go(from);
      await f.go(page);
      expect(f.page()).toBe(page);
      expect(f.backName()).toBe(`Back to ${title}`);
      await f.back();
      expect(f.page()).toBe(from);
      await f.back();
    }
    const fresh = await open(null);
    await fresh.go('use');
    expect(fresh.backName()).toBe('Back to New Dot');
  });

  it('has Cancel and one button to save on every page', async () => {
    const f = await open();
    for (const page of ['asks', 'use', 'memory', 'dots', 'advanced']) {
      await f.go(page);
      expect(
        f.root.root
          .findByProps({ className: 'dlg-actions' })
          .findAllByType('button')
          .map(textOf),
      ).toEqual(['Cancel', 'Save changes']);
      await f.back();
    }
  });

  it('starts a page at its top, and leaves the first page where it was', async () => {
    const body = { scrollTop: 0, focus: () => {} };
    const f = await open(scout, undefined, {
      createNodeMock: (element) =>
        (element.props as { className?: string }).className === 'dlg-body'
          ? body
          : null,
    });
    body.scrollTop = 140;
    await f.go('asks');
    expect(body.scrollTop).toBe(0);
    body.scrollTop = 60;
    await f.go('rules');
    expect(body.scrollTop).toBe(0);
    await f.back();
    expect(body.scrollTop).toBe(60);
    await f.back();
    expect(body.scrollTop).toBe(140);
  });

  it('does not take the second half of a double click for the page it opened', async () => {
    const f = await open();
    /** How often a click, the nth in a row, is kept from what is under the pointer. */
    const press = (detail: number) => {
      const event = { detail, preventDefault() {}, stopPropagation: vi.fn() };
      const { props } = f.root.root.findByProps({ className: 'dlg-body' });
      props.onMouseDownCapture?.(event);
      props.onClickCapture?.(event);
      return event.stopPropagation.mock.calls.length;
    };
    expect(press(1)).toBe(0);
    await f.go('use');
    expect(press(2)).toBe(2);
    expect(press(3)).toBe(2);
    // From here on it is about what is on the page.
    expect(press(1)).toBe(0);
    expect(press(2)).toBe(0);
  });

  it('keeps what was changed on a page, shows it in the row and saves it', async () => {
    const f = await open();
    const mounted = f.pages().length;
    const flip = (title: string, on: boolean) =>
      act(async () =>
        f.root.root
          .findAllByType(DotSwitchRow)
          .find(({ props }) => props.title === title)!
          .props.onChange(on),
      );
    await f.go('memory');
    await flip('Search past chats', true);
    await f.back();
    expect(f.summary('memory')).toBe('Saved memories, past chats');
    await f.go('asks');
    await f.choose('sensitive');
    await f.go('rules');
    await act(async () =>
      f.root.root.findByType(DotRulesEditor).props.onChange({
        ...emptyRules(),
        publish: 'never',
        spend_money: 'ask',
      }),
    );
    await f.back();
    expect(f.summary('rules')).toBe('2 set');
    await f.back();
    expect(f.summary('asks')).toBe('Before sensitive actions, 2 rules');
    await f.go('advanced');
    await flip('Show what it assumed', false);
    await f.go('agent');
    await act(async () =>
      f.root.root
        .findByProps({ id: 'agent-endpoint' })
        .props.onChange({ target: { value: 'https://agent.example/run' } }),
    );
    await f.back();
    expect(f.summary('agent')).toBe('On');
    await f.back();
    expect(f.summary('advanced')).toContain('Your own agent');
    // No page was taken down on the way: parts of them load and save by themselves.
    expect(f.pages()).toHaveLength(mounted);
    await f.save();
    expect(f.sent()).toMatchObject({
      historySearch: true,
      showGuesses: false,
      approvalMode: 'sensitive',
      agentEndpoint: 'https://agent.example/run',
    });
  });

  describe('with a field the browser does not accept', () => {
    /** The browser reports every such field, the first one first. */
    const refuse = async (
      f: Awaited<ReturnType<typeof open>>,
      ...pages: string[]
    ) => {
      const fields = pages.map((page) => ({
        closest: () => ({ dataset: { page } }),
      }));
      for (const target of fields)
        await act(async () =>
          f.root.root.findByType('form').props.onInvalidCapture({
            target,
            currentTarget: { querySelector: () => fields[0] },
          }),
        );
    };

    it('opens the page it is on', async () => {
      const f = await open();
      await refuse(f, 'agent');
      expect(f.page()).toBe('agent');
      await refuse(f, 'home');
      expect(f.page()).toBe('home');
    });

    it('takes away what the last try ended with', async () => {
      const f = await open();
      f.mutate.mockResolvedValue(false);
      await f.save();
      expect(f.text()).toContain('Could not save.');
      await refuse(f, 'home');
      expect(f.text()).not.toContain('Could not save.');
    });

    it('goes to the first of several', async () => {
      const f = await open();
      await f.go('memory');
      await refuse(f, 'use', 'agent');
      expect(f.page()).toBe('use');
    });

    it('names what the server would only refuse', async () => {
      const said: Record<string, string[]> = {
        'entity-name': [],
        'entity-text': [],
      };
      const f = await open(scout, undefined, {
        createNodeMock: (element) => {
          const words = said[(element.props as { id?: string }).id ?? ''];
          return words
            ? { setCustomValidity: (text: string) => words.push(text) }
            : null;
        },
      });
      const type = (id: string, value: string) =>
        act(async () =>
          f.root.root.findByProps({ id }).props.onChange({ target: { value } }),
        );
      const last = () => Object.values(said).map((words) => words.at(-1));
      expect(last()).toEqual(['', '']);
      await type('entity-name', '  ');
      await type('entity-text', ' ab ');
      expect(last()).toEqual(['Write a name.', 'Write at least 3 characters.']);
      await type('entity-name', 'Scout');
      await type('entity-text', 'abc');
      expect(last()).toEqual(['', '']);
    });

    it('asks for a Space when none is ticked', async () => {
      const said: string[] = [];
      const f = await open(scout, undefined, {
        createNodeMock: (element) =>
          (element.props as { type?: string }).type === 'checkbox'
            ? { setCustomValidity: (words: string) => said.push(words) }
            : null,
      });
      expect(said).toEqual(['']);
      const tick = (checked: boolean) =>
        act(async () =>
          f
            .on('use')
            .find(
              (node) =>
                node.type === 'label' &&
                node.props.className === 'dlg-check-row',
            )
            .findByType('input')
            .props.onChange({ target: { checked } }),
        );
      await tick(false);
      expect(said.at(-1)).toBe('Choose at least one Space');
      expect(f.summary('use')).toBe('No Spaces, web pages');
      await tick(true);
      expect(said.at(-1)).toBe('');
    });
  });

  it('asks where saved pages go only when there is a choice', async () => {
    const { spaces } = workspace;
    workspace.spaces = [
      ...spaces,
      { id: 's2', name: 'Client work' },
    ] as WorkspaceState['spaces'];
    try {
      const f = await open();
      const asked = () =>
        f.root.root.findAll(
          (node) => node.type === 'select' && node.props.id === 'default-space',
        ).length;
      const tick = async (index: number, checked: boolean) => {
        const rows = f.root.root.findAllByProps({ className: 'dlg-check-row' });
        await act(async () =>
          rows[index]!.findByType('input').props.onChange({
            target: { checked },
          }),
        );
      };
      expect(asked()).toBe(0);
      await tick(1, true);
      expect(asked()).toBe(1);
      // The Space that is left is the one for new pages.
      await tick(0, false);
      expect(asked()).toBe(0);
      await f.save();
      expect(f.sent()).toMatchObject({ spaceId: 's2', spaceIds: ['s2'] });
    } finally {
      workspace.spaces = spaces;
    }
  });

  it('has Export and Delete at the end of Advanced', async () => {
    const onDialog = vi.fn();
    const names = (f: Awaited<ReturnType<typeof open>>) =>
      f
        .on('advanced')
        .findAll(
          (node) => node.type === 'button' && / this Dot$/.test(textOf(node)),
        )
        .map(textOf);
    // The only Dot there is cannot be deleted, and a new one has nothing to export.
    expect(names(await open(scout, undefined, { onDialog }))).toEqual([
      'Export this Dot',
    ]);
    expect(names(await open(null, undefined, { onDialog }))).toEqual([]);
    const { dots } = workspace;
    workspace.dots = [scout, { ...scout, id: 'lead', name: 'Lead' }];
    try {
      const f = await open(scout, undefined, { onDialog });
      expect(names(f)).toEqual(['Export this Dot', 'Delete this Dot']);
      await f.press('Delete this Dot');
      expect(onDialog).toHaveBeenCalledWith({ type: 'delete-dot', dot: scout });
    } finally {
      workspace.dots = dots;
    }
  });

  it('keeps the choice of the face closed until it is asked for', async () => {
    const f = await open();
    const looks = () => f.root.root.findByProps({ id: 'dot-looks' }).props;
    const face = f.root.root.findByProps({ className: 'dlg-face' });
    expect(textOf(face)).toBe('Change look');
    expect(looks().hidden).toBe(true);
    await act(async () => face.props.onClick());
    expect(looks().hidden).toBe(false);
  });

  it('says that connectors did not load, and does not call that none', async () => {
    failing.add('GET /connectors');
    const f = await open();
    expect(f.summary('use')).toBe('Could not load');
    expect(f.text()).toContain('Retry loading connectors');
    expect(f.text()).not.toContain('No connectors yet');
  });

  it('says so too when only the coding agents did not load', async () => {
    failing.add('GET /dots/scout/coding-agents');
    const f = await open();
    expect(f.summary('use')).toBe('Could not load');
  });
});

describe('saving', () => {
  it('sends what the Dot may change only when that was changed', async () => {
    const f = await open();
    await f.save();
    expect(f.sent()).not.toHaveProperty('manages');
    expect(f.sent()).not.toHaveProperty('fullAccess');
  });

  it('lets a new Dot ask for every change of FullDots', async () => {
    const f = await open(null, 'managing');
    await f.save();
    expect(f.sent()).toMatchObject({ manages: MANAGE_AREAS });
    expect(f.sent()).not.toHaveProperty('fullAccess');
  });

  it('says in the window itself why it could not save', async () => {
    const f = await open(scout, undefined, { problem: 'The disk is full.' });
    expect(f.text()).not.toContain('The disk is full.');
    f.mutate.mockResolvedValue(false);
    await f.save();
    const said = f.root.root.findByProps({ className: 'dlg-error' });
    expect(textOf(said)).toBe('Could not save. The disk is full.');
    expect(f.onClose).not.toHaveBeenCalled();
  });

  it('names a choice in a row with its title and its help', async () => {
    const f = await open();
    for (const [id, title] of [
      ['dot-effort', 'Thinking effort'],
      ['dot-rich-replies', 'Tables, charts and forms in replies'],
    ] as const) {
      const select = f.root.root.find(
        (node) => node.type === 'select' && node.props.id === id,
      );
      expect(select.props['aria-labelledby']).toBe(`${id}-title`);
      expect(textOf(f.root.root.findByProps({ id: `${id}-title` }))).toBe(
        title,
      );
      expect(select.props['aria-describedby']).toBe(`${id}-help`);
    }
  });

  describe('again, after a save that ended half way', () => {
    type Form = Awaited<ReturnType<typeof open>>;
    const rule = (f: Form) =>
      act(async () =>
        f.root.root
          .findByType(DotRulesEditor)
          .props.onChange({ ...emptyRules(), publish: 'never' }),
      );
    const area = (f: Form, id: ManageArea, on: boolean) =>
      act(async () =>
        f.root.root
          .findAllByType(DotSwitchRow)
          .find(({ props }) => props.title === MANAGE_TEXT[id].title)!
          .props.onChange(on),
      );
    /** One save that stops at this step, then another one that goes through. */
    const twice = async (f: Form, step: string, between: () => unknown) => {
      f.mutate.mockImplementation(async (path) => !path.endsWith(step));
      await f.save();
      expect(f.onClose).not.toHaveBeenCalled();
      await between();
      f.mutate.mockClear();
      f.mutate.mockResolvedValue(true);
      await f.save();
      expect(f.onClose).toHaveBeenCalledOnce();
      return f.sent();
    };

    // The app says "Could not save" too when the Dot was saved and only the lists could not be loaded.
    it.each(['/rules', '/dots/scout'])(
      'takes back what was given with the first one, which stopped at %s',
      async (step) => {
        const f = await open();
        await rule(f);
        await f.choose('full');
        await f.press('Give full access');
        await area(f, 'dots', true);
        const last = await twice(f, step, async () => {
          await f.choose('sensitive');
          await area(f, 'dots', false);
        });
        expect(last).toMatchObject({
          fullAccess: false,
          manages: ['routines'],
        });
      },
    );

    it('takes it back from a new Dot', async () => {
      api.mockImplementation(async (path: string, method = 'GET') =>
        path === '/dots' && method === 'POST'
          ? { id: 'new' }
          : path === '/connectors'
            ? { connectors: [] }
            : {},
      );
      const f = await open(null);
      await rule(f);
      await f.choose('full');
      await f.press('Give full access');
      const last = await twice(f, '/rules', () => f.choose('sensitive'));
      expect(f.mutate.mock.calls[0]![0]).toBe('/dots/new');
      expect(last).toMatchObject({ fullAccess: false });
    });

    it('gives back what the first one took', async () => {
      const f = await open({ ...scout, fullAccess: true });
      await rule(f);
      await f.choose('sensitive');
      const last = await twice(f, '/rules', async () => {
        await f.choose('full');
        await f.press('Give full access');
      });
      expect(last).toMatchObject({ fullAccess: true });
    });

    it('still leaves out what was not touched', async () => {
      const f = await open();
      await rule(f);
      const last = await twice(f, '/rules', () => {});
      expect(last).not.toHaveProperty('fullAccess');
      expect(last).not.toHaveProperty('manages');
    });
  });

  const type = (f: Awaited<ReturnType<typeof open>>, value: string) =>
    act(async () =>
      f.root.root
        .findByProps({ className: 'dot-notes-field' })
        .props.onChange({ target: { value } }),
    );

  it('saves a note that was typed and not saved', async () => {
    const f = await open();
    await type(f, 'Lives in Tunis.');
    expect(f.summary('memory')).toBe('Your note is not saved yet');
    await f.save();
    expect(api).toHaveBeenCalledWith('/dots/scout/notes', 'PUT', {
      text: 'Lives in Tunis.',
    });
    expect(f.onClose).toHaveBeenCalledOnce();
  });

  it('goes to the toolkit list when that cannot be read', async () => {
    const { setup } = workspace;
    workspace.setup = { ...setup, composio: true } as WorkspaceState['setup'];
    try {
      const f = await open({
        ...scout,
        composioAllowed: true,
        composioToolkits: ['gmail'],
      });
      await act(async () =>
        f.root.root
          .findByProps({ id: 'composio-toolkits' })
          .props.onChange({ target: { value: 'gmail; notion' } }),
      );
      await f.save();
      expect(f.mutate).not.toHaveBeenCalled();
      expect(f.page()).toBe('use');
      expect(f.text()).toContain('separated by commas.');
    } finally {
      workspace.setup = setup;
    }
  });

  it('says why the server refused it, which the page behind it says too', async () => {
    const f = await open(scout, undefined, {
      problem: 'Enter an https address for the agent.',
    });
    expect(f.text()).not.toContain('Enter an https');
    f.mutate.mockResolvedValue(false);
    await f.save();
    expect(f.onClose).not.toHaveBeenCalled();
    expect(textOf(f.root.root.findByProps({ role: 'alert' }))).toBe(
      'Could not save. Enter an https address for the agent.',
    );
  });

  it('keeps the toolkit list in view while somebody empties it', async () => {
    const { setup } = workspace;
    workspace.setup = { ...setup, composio: true } as WorkspaceState['setup'];
    try {
      const listOf = (f: Awaited<ReturnType<typeof open>>) =>
        f.root.root.findByProps({ id: 'composio-toolkits' });
      const none = await open();
      expect(listOf(none).parent!.props.hidden).toBe(true);
      const f = await open({ ...scout, composioToolkits: ['gmail'] });
      expect(listOf(f).parent!.props.hidden).toBe(false);
      await act(async () =>
        listOf(f).props.onChange({ target: { value: '' } }),
      );
      expect(listOf(f).parent!.props.hidden).toBe(false);
    } finally {
      workspace.setup = setup;
    }
  });

  it('empties a note that was never saved without a question', async () => {
    note = '';
    const f = await open();
    await type(f, 'Lives in Tunis.');
    await f.press('Clear');
    expect(f.text()).not.toContain('You can bring it back from History.');
    expect(f.summary('memory')).toBe('Saved memories');
    // One that is saved is worth a question.
    note = 'Lives in Cairo.';
    const g = await open();
    await g.press('Clear');
    expect(g.text()).toContain('You can bring it back from History.');
  });

  it('keeps what was typed in History when an older note is restored', async () => {
    const answer = api.getMockImplementation()!;
    api.mockImplementation(async (path: string, ...rest: unknown[]) =>
      path.endsWith('/versions')
        ? {
            versions: [
              { id: 'v1', text: 'Older', reason: 'edit', createdAt: 1 },
            ],
          }
        : path.includes('/restore/')
          ? { text: 'Older' }
          : answer(path, ...rest),
    );
    const f = await open();
    await type(f, 'Lives in Tunis.');
    await f.press('Restore');
    const sent = api.mock.calls
      .filter(([, method]) => method && method !== 'GET')
      .map(([path, method]) => `${method} ${path}`);
    expect(sent).toEqual([
      'PUT /dots/scout/notes',
      'POST /dots/scout/notes/restore/v1',
    ]);
    expect(f.summary('memory')).toBe('Saved memories');
  });

  it('stays open with the note in view when the note cannot be saved', async () => {
    failing.add('PUT /dots/scout/notes');
    const f = await open();
    await type(f, 'Lives in Tunis.');
    await f.save();
    expect(f.mutate).not.toHaveBeenCalled();
    expect(f.onClose).not.toHaveBeenCalled();
    expect(f.page()).toBe('memory');
    expect(f.text()).toContain('The note could not be saved.');
  });
});

describe('Full access', () => {
  it('counts only after the owner has read what it means, and keeps the mode below it', async () => {
    const f = await open();
    const choices = () =>
      f.root.root.find(
        ({ props }) =>
          props.role === 'radiogroup' && typeof props.hidden === 'boolean',
      ).props.hidden;
    expect(choices()).toBe(false);
    await f.choose('full');
    // The question takes their place, with its buttons in view.
    expect(choices()).toBe(true);
    expect(f.radio('full').props.checked).toBe(false);
    for (const words of [
      'full access?',
      'Still asks before',
      'Paying, deleting, adding a connector',
      'can get around that',
      'does not check short texts and short web addresses',
    ])
      expect(f.text()).toContain(words);
    await f.press('Not now');
    expect(choices()).toBe(false);
    await f.save();
    expect(f.sent()).not.toHaveProperty('fullAccess');

    await f.choose('full');
    await f.press('Give full access');
    expect(f.radio('full').props.checked).toBe(true);
    expect(f.radio('writes').props.checked).toBe(false);
    expect(f.summary('use')).toBe('Everything');
    expect(f.summary('asks')).toBe('Full access');
    f.mutate.mockClear();
    await f.save();
    expect(f.sent()).toMatchObject({
      fullAccess: true,
      approvalMode: 'writes',
    });
  });

  it('says what it still asks before, and with Never ask too', async () => {
    const f = await open();
    await f.choose('full');
    for (const words of [
      'changing a Dot that may do as much or more, and what you set to ask',
      'changing FullDots once it has read a web page',
    ])
      expect(f.text()).toContain(words);
    await f.press('Not now');
    await f.choose('off');
    for (const words of [
      'Paying, deleting and changes in FullDots still wait for you',
      'what you set to ask, and a first message to a Dot that is not its teammate still come to you.',
    ])
      expect(f.text()).toContain(words);
  });

  it('is named where it changes what a setting means', async () => {
    const f = await open({ ...scout, fullAccess: true });
    for (const words of [
      'Default (mostly does not ask)',
      'You approve every change first, unless it has full access',
    ])
      expect(f.text()).toContain(words);
  });

  it('says which other Dots can have it do all this, when there are some', async () => {
    const alone = await open();
    await alone.choose('full');
    expect(alone.text()).not.toContain('does all this for');
    const others = ['Lead', 'Poet', 'Cook', 'Clerk'].map(
      (name) => ({ ...scout, id: name.toLowerCase(), name }) as Dot,
    );
    const { dots } = workspace;
    workspace.dots = [scout, ...others];
    try {
      for (const [ids, words] of [
        [['lead'], 'Lead can hand it work, and it does all this for Lead too.'],
        [
          ['lead', 'poet'],
          'Lead and Poet can hand it work, and it does all this for them too.',
        ],
        [
          ['lead', 'poet', 'cook', 'clerk'],
          '4 other Dots can hand it work, and it does all this for them too.',
        ],
      ] as const) {
        worksFor = [...ids];
        const f = await open();
        await f.choose('full');
        expect(f.text()).toContain(words);
      }
    } finally {
      workspace.dots = dots;
    }
  });

  it('goes off with any other choice', async () => {
    const f = await open({ ...scout, fullAccess: true });
    expect(f.radio('full').props.checked).toBe(true);
    await f.choose('sensitive');
    await f.save();
    expect(f.sent()).toMatchObject({
      fullAccess: false,
      approvalMode: 'sensitive',
    });
  });

  it('puts the focus on what is chosen once the owner has answered', async () => {
    const focused: unknown[] = [];
    let root!: ReactTestRenderer;
    const chosen = () =>
      root.root.find((node) => node.type === 'input' && node.props.checked)
        .props;
    function Field() {
      const [on, onChange] = useState(false);
      return (
        <ApprovalModeField
          value="writes"
          onChange={() => {}}
          full={{ on, saved: false, onChange, dotName: 'Scout' }}
        />
      );
    }
    await act(async () => {
      root = create(<Field />, {
        createNodeMock: () => ({
          focus: () => focused.push('question'),
          scrollIntoView: () => {},
          querySelector: (selector: string) =>
            selector === 'input:checked'
              ? { focus: () => focused.push(chosen().value) }
              : null,
        }),
      });
    });
    roots.push(root);
    expect(focused).toEqual([]);
    for (const answer of ['Not now', 'Give full access']) {
      await act(async () =>
        root.root
          .find((node) => node.props.value === 'full' && node.type === 'input')
          .props.onChange(),
      );
      await act(async () =>
        root.root
          .find(
            (node) => node.type === 'button' && node.props.children === answer,
          )
          .props.onClick(),
      );
    }
    expect(focused).toEqual(['question', 'writes', 'question', 'full']);
  });

  it('is not offered to a Dot on an agent of the owner', async () => {
    const f = await open({
      ...scout,
      fullAccess: true,
      agentEndpoint: 'https://agent.example/run',
    });
    expect(f.radio('full').props).toMatchObject({
      disabled: true,
      checked: false,
    });
    expect(f.radio('writes').props.checked).toBe(true);
    expect(f.summary('use')).not.toBe('Everything');
  });
});

describe('what a row says', () => {
  const ready = { state: 'ready' as const, count: 0 };
  it('names what is set in it', () => {
    const tools = {
      fullAccess: false,
      connectors: ready,
      spaces: 1,
      research: false,
      codingAgents: { state: 'ready' as const, on: false },
      apps: false,
    };
    expect(toolsSummary(tools)).toBe('1 Space');
    expect(
      toolsSummary({
        ...tools,
        connectors: { ...ready, count: 2 },
        spaces: 0,
        research: true,
        codingAgents: { state: 'ready', on: true },
        apps: true,
      }),
    ).toBe('2 connectors, no Spaces, web pages and 2 more');
    const without = (state: 'loading' | 'failed') =>
      toolsSummary({ ...tools, codingAgents: { state, on: false } });
    expect(without('loading')).toBe('Loading…');
    expect(without('failed')).toBe('Could not load');
    expect(rulesSummary(emptyRules(), 'ready')).toBe('None set');
    expect(rulesSummary({ ...emptyRules(), publish: 'never' }, 'ready')).toBe(
      '1 set',
    );
    expect(rulesSummary(emptyRules(), 'loading')).toBe('Loading…');
    const asks = {
      fullAccess: false,
      mode: 'sensitive' as const,
      rules: emptyRules(),
      rulesState: 'ready' as const,
    };
    expect(asksSummary(asks)).toBe('Before sensitive actions');
    expect(asksSummary({ ...asks, mode: 'writes' })).toBe('Before any change');
    expect(asksSummary({ ...asks, mode: 'off' })).toBe('Never');
    const rules = { ...emptyRules(), publish: 'never' as const };
    expect(asksSummary({ ...asks, rules })).toBe(
      'Before sensitive actions, 1 rule',
    );
    expect(asksSummary({ ...asks, fullAccess: true })).toBe('Full access');
    expect(asksSummary({ ...asks, rulesState: 'failed' })).toBe(
      'Before sensitive actions, rules could not load',
    );
    const memory = {
      fullAccess: false,
      memory: false,
      pastChats: false,
      noteTyped: false,
    };
    expect(memorySummary(memory)).toBe('Off');
    expect(memorySummary({ ...memory, memory: true, pastChats: true })).toBe(
      'Saved memories, past chats',
    );
    const dots = { fullAccess: false, team: ready, manages: [] };
    expect(dotsSummary(dots)).toBe('Changes nothing in FullDots');
    expect(
      dotsSummary({
        ...dots,
        team: { ...ready, count: 1 },
        manages: ['routines', 'connectors'],
      }),
    ).toBe('Hands work to 1 Dot, may change routines and connectors');
    expect(
      advancedSummary({
        effort: null,
        fallback: false,
        replies: false,
        agent: false,
      }),
    ).toBe('Standard');
    expect(
      advancedSummary({
        effort: 'high',
        fallback: true,
        replies: false,
        agent: false,
      }),
    ).toBe('Thinking effort set, backup model set');
  });
});
