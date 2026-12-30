import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({
  api: vi.fn(),
  authHeaders: () => ({}),
}));
import { WorkspaceDialog, type Dialog } from '../src/client/WorkspaceDialog';
import type { Dot, State, WorkspaceState } from '../src/shared/types';

const workspace = {
  spaces: [
    { id: 's1', name: 'Everyday' },
    { id: 's2', name: 'Research' },
  ],
  dots: [],
  setup: {
    missing: [],
    search: false,
    browser: false,
    voice: false,
    defaultModel: 'acme/model-1',
  },
} as unknown as WorkspaceState;
const state = {
  settings: { researchAllowed: true, memoryAllowed: true },
} as unknown as State;
const dot = {
  id: 'dot-1',
  name: 'Scout',
  instructions: 'Find things and report back.',
  spaceId: 's1',
  spaceIds: ['s1'],
  researchAllowed: true,
  memoryAllowed: false,
  model: null,
  approvalMode: 'sensitive',
} as unknown as Dot;

function render(dialog: Dialog) {
  return renderToStaticMarkup(
    <WorkspaceDialog
      dialog={dialog}
      state={state}
      workspace={workspace}
      onClose={() => {}}
      mutate={async () => true}
    />,
  );
}

describe('Dot dialog', () => {
  it('keeps the dialog semantics and a header, scrolling body and footer', () => {
    const html = render({ type: 'dot', spaceId: 's1' });
    expect(html).toContain('role="dialog"');
    expect(html).toContain('aria-modal="true"');
    expect(html).toContain('aria-labelledby="dialog-title"');
    expect(html).toContain('id="dialog-title"');
    expect(html).toContain('>New Dot</h2>');
    expect(html).toContain('class="dlg-header"');
    expect(html).toContain('class="dlg-body"');
    expect(html).toContain('class="dlg-footer"');
    expect(html).toContain('aria-label="Close dialog"');
  });

  it('labels the primary action for create and edit', () => {
    const created = render({ type: 'dot', spaceId: 's1' });
    expect(created).toContain('Create Dot');
    expect(created).not.toContain('Save changes');
    const edited = render({ type: 'dot', dot, spaceId: 's1' });
    expect(edited).toContain('>Edit Scout</h2>');
    expect(edited).toContain('Save changes');
    expect(edited).not.toContain('Create Dot');
    expect(edited).toContain('>Cancel</button>');
  });

  it('opens on the first page, with the other pages hidden and not left out', () => {
    const html = render({ type: 'dot', dot, spaceId: 's1' });
    expect(html).toContain('<div class="dlg-page" data-page="home">');
    for (const page of [
      'asks',
      'rules',
      'use',
      'memory',
      'dots',
      'advanced',
      'agent',
    ])
      expect(html).toContain(
        `<div class="dlg-page" data-page="${page}" hidden="">`,
      );
    expect(html).not.toContain('aria-label="Back to');
    const rules = render({ type: 'dot', dot, spaceId: 's1', section: 'rules' });
    expect(rules).toContain('<div class="dlg-page" data-page="rules">');
    expect(rules).toContain('aria-label="Back to When it asks you"');
    // The dialog is still named after the Dot it changes.
    expect(rules).toContain(
      '<h2 id="dialog-title"><span class="dlg-vh">Edit Scout: </span>Rules for single actions</h2>',
    );
    // The row that opens the page has the same name.
    expect(html).toContain(
      '<span class="dlg-row-title">Rules for single actions</span>',
    );
  });

  it('has a heading for every part that a link can go to', () => {
    const html = render({ type: 'dot', dot, spaceId: 's1' });
    for (const [id, title] of [
      ['connectors', 'Connectors'],
      ['access', 'Spaces'],
      ['tools', 'Other tools'],
      ['rules', 'Rules for single actions'],
      ['memory', 'What it looks at'],
      ['team', 'Can hand work to'],
      ['managing', 'Managing FullDots'],
      ['agent', 'Your own agent'],
    ])
      expect(html).toMatch(
        new RegExp(`<h3 id="dot-sec-${id}"[^>]*>${title}</h3>`),
      );
    for (const id of ['model', 'approvals', 'notes', 'fallback', 'replies'])
      expect(html).toContain(`id="dot-sec-${id}"`);
    expect(html).not.toContain('<fieldset');
    expect(html).not.toContain('<legend');
  });

  it('shows the face as a button and counts the role only when it gets long', () => {
    const html = render({ type: 'dot', dot, spaceId: 's1' });
    expect(html).toMatch(
      /<button type="button" class="dlg-face" aria-expanded="false" aria-controls="dot-looks">/,
    );
    expect(html).toContain('value="Scout"');
    expect(html).toContain('maxLength="2000"');
    expect(html).not.toContain(' / 2000');
    const long = render({
      type: 'dot',
      dot: { ...dot, instructions: 'a'.repeat(1600) },
      spaceId: 's1',
    });
    expect(long).toContain('id="dot-role-count">1600 / 2000<');
    expect(long).toContain('aria-describedby="dot-role-count"');
  });

  it('lists Spaces as checkbox rows and offers the default destination', () => {
    const one = render({ type: 'dot', dot, spaceId: 's1' });
    expect(one.match(/class="dlg-check-row"/g)).toHaveLength(2);
    expect(one).not.toContain('id="default-space"');
    // Only the first Space is granted.
    expect(
      one.match(
        /dlg-check-row"><input type="checkbox" class="dot-check" checked=""/g,
      ),
    ).toHaveLength(1);
    const html = render({
      type: 'dot',
      dot: { ...dot, spaceIds: ['s1', 's2'] },
      spaceId: 's1',
    });
    expect(html).toContain('Everyday');
    expect(html).toContain('Research');
    expect(html.match(/class="dlg-check-row"/g)).toHaveLength(2);
    expect(html).toContain('Save new pages in');
    expect(html).toContain('id="default-space"');
    expect(
      html.match(
        /dlg-check-row"><input type="checkbox" class="dot-check" checked=""/g,
      ),
    ).toHaveLength(2);
  });

  it('renders access permissions as real switches', () => {
    const html = render({ type: 'dot', dot, spaceId: 's1' });
    // Two for tools, two and the one of the note for memory, three for what it may change, one for guesses,
    // one for text from outside.
    expect(html.match(/role="switch"/g)).toHaveLength(10);
    expect(html).toContain('Managing FullDots');
    expect(html).toContain('Show what it assumed');
    expect(html).toContain('Read public web pages');
    expect(html).toContain('Use saved memories');
    expect(html).toContain('Search past chats');
    expect(html).toContain('Coding agents');
    const after = (title: string) =>
      html
        .slice(html.indexOf(`>${title}<`))
        .match(/<input[^>]*role="switch"[^>]*>/)![0];
    expect(after('Read public web pages')).toContain('checked=""');
    // memoryAllowed is false for this Dot.
    expect(after('Use saved memories')).not.toContain('checked=""');
  });

  it('has a Notes section for an existing Dot only', () => {
    const html = render({ type: 'dot', dot, spaceId: 's1' });
    expect(html).toContain('id="dot-sec-notes"');
    expect(html).toContain('Notes about you');
    expect(html).toContain('Let Scout propose notes');
    expect(render({ type: 'dot', spaceId: 's1' })).not.toContain(
      'dot-sec-notes',
    );
  });

  it('shows the model picker with the default model on its trigger', () => {
    const html = render({ type: 'dot', spaceId: 's1' });
    expect(html).toContain('id="dot-model"');
    expect(html).toContain('aria-haspopup="listbox"');
    // The row is short; the whole name is in the tooltip.
    expect(html).toContain('title="Default · acme/model-1"');
    expect(html).toContain(
      '<span class="mp-trigger-text">Default · model-1</span>',
    );
  });
});

describe('shared dialog shell', () => {
  it('uses the plain Save label for the other dialogs', () => {
    for (const dialog of [
      { type: 'space' },
      { type: 'memory' },
      { type: 'schedule', threadId: 't1' },
    ] as Dialog[]) {
      const html = render(dialog);
      expect(html).toContain('class="dlg-footer"');
      expect(html).toContain('>Save</button>');
      expect(html).toContain('>Cancel</button>');
    }
  });

  it('shows the Settings footer on the General tab only', () => {
    const general = render({ type: 'settings', tab: 'general' });
    expect(general).toContain('modal-settings');
    expect(general).toContain('class="dlg-footer"');
    expect(general).toContain('>Save</button>');
    const connectors = render({ type: 'settings', tab: 'connectors' });
    expect(connectors).toContain('role="tablist"');
    expect(connectors).not.toContain('class="dlg-footer"');
    const about = render({ type: 'settings', tab: 'about' });
    expect(about).not.toContain('class="dlg-footer"');
  });

  it('shows the agent endpoint under Advanced and keeps a saved header out of the page', () => {
    const header = ['saved', 'header', 'value'].join('-');
    const html = render({
      type: 'dot',
      spaceId: 's1',
      dot: {
        ...dot,
        agentEndpoint: 'https://agent.example/ag-ui',
        agentAuthSet: true,
        agentAuth: header,
      } as Dot,
    });
    expect(html).toContain('>Your own agent</h3>');
    expect(html).toContain('value="https://agent.example/ag-ui"');
    expect(html).toContain('type="password"');
    // React writes the apostrophe as an entity.
    expect(html.replaceAll('&#x27;', "'")).toContain(
      "It uses its own tools, and FullDots' approvals do not see them.",
    );
    expect(html).not.toContain(header);
    expect(html).toContain('Remove saved header');
  });
});

describe('Dot dialog colour', () => {
  it('offers the colour picker and preselects the Dot colour', () => {
    const fresh = render({ type: 'dot', spaceId: 's1' });
    expect(fresh).toContain('aria-label="Dot colour"');
    const colours = fresh.slice(
      fresh.indexOf('aria-label="Dot colour"'),
      fresh.indexOf('class="dot-look-picker"'),
    );
    expect(colours.match(/role="radio"/g)).toHaveLength(10);
    expect(fresh).toMatch(/aria-checked="true"[^>]*aria-label="Automatic"/);
    const edit = render({
      type: 'dot',
      spaceId: 's1',
      dot: { ...dot, color: 'rose' },
    });
    expect(edit).toMatch(/aria-checked="true"[^>]*aria-label="Rose"/);
  });
});
