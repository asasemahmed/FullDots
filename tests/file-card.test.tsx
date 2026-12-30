import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Message } from '@ag-ui/core';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
// Its styles cannot load here, and no lane connects.
vi.mock('@copilotkit/react-core/v2', () => ({}));
import {
  buildTranscriptItems,
  hasResultCard,
  parseSavedFile,
  parseSavedPage,
} from '../src/client/chat-turns';
import { ChatTranscript } from '../src/client/ChatTranscript';
import { FileCard, PageCard } from '../src/client/FileCard';
import { laneMessages } from '../src/client/lanes/LaneTranscript';

const saved = {
  saved: true,
  file: {
    id: 'f1',
    spaceId: 's1',
    name: 'prices.csv',
    kind: 'csv',
    size: 2048,
    url: '/#/spaces/s1/files/f1',
  },
  space: 'Research',
};

/** One turn: the owner asks, the Dot saves a file and answers. */
function turn(result: unknown, toolName = 'save_space_file'): Message[] {
  return [
    { id: 'u1', role: 'user', content: 'Put the prices in a file' },
    {
      id: 'a1',
      role: 'assistant',
      content: 'Saved the prices.',
      toolCalls: [
        {
          id: 'c1',
          type: 'function',
          function: { name: toolName, arguments: '{}' },
        },
      ],
    },
    {
      id: 't1',
      role: 'tool',
      toolCallId: 'c1',
      content: typeof result === 'string' ? result : JSON.stringify(result),
    },
  ] as Message[];
}

it('keeps every card of a reply together under it', () => {
  const messages = turn(saved);
  const [, reply, result] = messages;
  const call = (id: string, name: string) => ({
    id,
    type: 'function' as const,
    function: { name, arguments: '{}' },
  });
  Object.assign(reply!, {
    toolCalls: [
      call('c1', 'save_space_file'),
      call('c2', 'mcp__mail__list'),
      call('c3', 'save_space_file'),
    ],
  });
  messages.push({ ...result!, id: 't3', toolCallId: 'c3' } as Message);
  const kinds = buildTranscriptItems(
    messages.filter(({ role }) => role !== 'tool'),
    [],
    new Map([
      ['c1', JSON.stringify(saved)],
      ['c3', JSON.stringify(saved)],
    ]),
  ).map(({ kind }) => kind);
  expect(kinds.slice(kinds.lastIndexOf('bubble'))).toEqual([
    'bubble',
    'file',
    'file',
  ]);
});

it('stay in the chat of a teammate that only saved a file', () => {
  const messages = turn(saved);
  Object.assign(messages[1]!, { content: '' });
  expect(laneMessages(messages).map(({ id }) => id)).toEqual(['u1', 'a1']);
});

describe('saved file results', () => {
  it('read the details a card needs', () => {
    expect(parseSavedFile(JSON.stringify(saved))).toEqual({
      id: 'f1',
      spaceId: 's1',
      name: 'prices.csv',
      kind: 'csv',
      size: 2048,
      updated: false,
      space: 'Research',
    });
  });

  it('ignore anything that is not a saved file', () => {
    expect(parseSavedFile(undefined)).toBeUndefined();
    expect(parseSavedFile('not json "saved"')).toBeUndefined();
    expect(parseSavedFile('{"saved":false}')).toBeUndefined();
    expect(
      parseSavedFile(JSON.stringify({ ...saved, file: { id: 'x' } })),
    ).toBeUndefined();
    expect(
      parseSavedFile(
        JSON.stringify({ ...saved, file: { ...saved.file, kind: 'exe' } }),
      ),
    ).toBeUndefined();
    expect(parseSavedFile('[]')).toBeUndefined();
  });
});

describe('file cards in the chat', () => {
  it('follow the Dot’s reply, after the work and its text', () => {
    const items = buildTranscriptItems(turn(saved), []);
    const kinds = items.map((item) => item.kind);
    expect(kinds).toContain('file');
    expect(kinds.indexOf('file')).toBeGreaterThan(
      items.findIndex(
        (item) => item.kind === 'bubble' && item.role === 'assistant',
      ),
    );
  });

  it('are not made for a failed save', () => {
    const items = buildTranscriptItems(
      turn({ error: 'File not found in this Space.' }),
      [],
    );
    expect(items.some((item) => item.kind === 'file')).toBe(false);
  });

  it('render with the name, size and Space and link to the viewer', () => {
    const html = renderToStaticMarkup(
      <ChatTranscript
        messages={turn(saved).filter((message) => message.role !== 'tool')}
        allMessages={turn(saved)}
        calls={[]}
      />,
    );
    expect(html).toContain('prices.csv');
    expect(html).toContain('Table · 2.0 KB · in Research');
    expect(html).toContain('href="#/spaces/s1/files/f1"');
    expect(html).toContain('target="_blank"');
    // The tool's raw JSON is never printed.
    expect(html).not.toContain('&quot;saved&quot;');
  });

  it('label each kind of file', () => {
    const card = (kind: string) =>
      renderToStaticMarkup(
        <FileCard
          file={{
            id: 'f',
            spaceId: 's',
            name: 'n',
            kind: kind as never,
            size: 1,
            updated: false,
            space: '',
          }}
        />,
      );
    expect(card('html')).toContain('Web page · 1 B');
    expect(card('markdown')).toContain('Document');
    expect(card('csv')).not.toContain('· in');
  });
});

describe('opening a card', () => {
  it('shows the file beside the chat when the chat can, and links to the Space when it cannot', () => {
    const file = {
      id: 'f1',
      spaceId: 's1',
      name: 'a.csv',
      kind: 'csv' as const,
      size: 1,
      updated: false,
      space: 'Research',
    };
    const opened: unknown[] = [];
    const card = FileCard({ file, onOpen: (picked) => opened.push(picked) });
    // The card hands the file to the chat; the small link still opens a new window.
    (card.props as { onOpen: () => void }).onOpen();
    expect(opened).toEqual([{ type: 'file', spaceId: 's1', id: 'f1' }]);
    expect(
      renderToStaticMarkup(<FileCard file={file} onOpen={() => undefined} />),
    ).toContain('target="_blank"');
  });
});

describe('cards for edits and pages', () => {
  it('say when a file was updated', () => {
    expect(
      parseSavedFile(JSON.stringify({ ...saved, updated: true }))?.updated,
    ).toBe(true);
    const html = renderToStaticMarkup(
      <FileCard
        file={{
          id: 'f',
          spaceId: 's',
          name: 'a.csv',
          kind: 'csv',
          size: 10,
          updated: true,
          space: 'Research',
        }}
      />,
    );
    expect(html).toContain('Updated · Table · 10 B · in Research');
  });

  it('read a created or edited page from its tool result', () => {
    const page = {
      id: 'p1',
      spaceId: 's1',
      title: 'Plan',
      content: '# Plan',
      space: 'Research',
      url: '/#/spaces/s1/pages/p1',
    };
    expect(parseSavedPage('create_space_page', JSON.stringify(page))).toEqual({
      id: 'p1',
      spaceId: 's1',
      title: 'Plan',
      updated: false,
      space: 'Research',
    });
    expect(
      parseSavedPage('edit_space_page', JSON.stringify(page))?.updated,
    ).toBe(true);
    // Other tools, errors and malformed results make no card.
    expect(
      parseSavedPage('read_space_page', JSON.stringify(page)),
    ).toBeUndefined();
    expect(
      parseSavedPage('create_space_page', '{"error":"x"}'),
    ).toBeUndefined();
    expect(parseSavedPage('create_space_page', 'nope')).toBeUndefined();
    expect(parseSavedPage('create_space_page', undefined)).toBeUndefined();
  });

  it('show a page card after the Dot’s reply, opening the page beside the chat', () => {
    const page = {
      id: 'p1',
      spaceId: 's1',
      title: 'Plan',
      space: 'Research',
    };
    const messages = turn(page, 'create_space_page');
    const html = renderToStaticMarkup(
      <ChatTranscript
        messages={messages.filter((message) => message.role !== 'tool')}
        allMessages={messages}
        calls={[]}
      />,
    );
    expect(html).toContain('Plan');
    expect(html).toContain('Page · created · in Research');
    expect(html).toContain('href="#/spaces/s1/pages/p1"');
    const opened: unknown[] = [];
    const card = PageCard({
      page: { ...page, updated: true },
      onOpen: (item) => opened.push(item),
    });
    (card.props as { onOpen: () => void }).onOpen();
    expect(opened).toEqual([{ type: 'page', spaceId: 's1', id: 'p1' }]);
  });

  it('keep a message that only saved something, even with no words', () => {
    for (const name of [
      'save_space_file',
      'update_space_file',
      'copy_computer_file_to_space',
      'create_space_page',
      'edit_space_page',
    ])
      expect(hasResultCard(name)).toBe(true);
    expect(hasResultCard('read_space_file')).toBe(false);
    expect(hasResultCard('list_space_files')).toBe(false);
  });
});

describe('card layout', () => {
  it('cannot be squashed by the scrolling transcript', () => {
    // The transcript is a scrolling flex column and a card clips its overflow, so without
    // `flex: none` a long chat shrinks every card to its 2px border and the button disappears.
    const css = readFileSync('src/client/space-files.css', 'utf8');
    const rule = /\.file-card \{([^}]*)\}/.exec(css)?.[1] ?? '';
    expect(rule).toMatch(/flex:\s*none/);
    expect(rule).toMatch(/width:\s*100%/);
  });

  it('says it opens a preview', () => {
    const html = renderToStaticMarkup(
      <FileCard
        file={{
          id: 'f',
          spaceId: 's',
          name: 'a.csv',
          kind: 'csv',
          size: 1,
          updated: false,
          space: '',
        }}
      />,
    );
    expect(html).toContain('Preview');
  });
});
