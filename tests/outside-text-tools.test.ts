// Which results count as text from outside, also when a service says nothing about its tools.
import { describe, expect, it } from 'vitest';
import {
  fileSource,
  filesInChat,
  opensUnread,
  sourcesOf,
} from '../src/server/outside-text/tools.js';
import { sourceText } from '../src/shared/outside-text.js';

const ID = '0b7c8a52-5c1e-4a53-9d0c-1f7e2a9b3c4d';

describe('a tool of a service', () => {
  it.each([
    'mcp__slack__list_messages',
    'mcp__slack__slack_list_messages',
    'mcp__my-mail__get_message',
    'mcp__blog__get_posts',
    'mcp__blog__searchPosts',
    'mcp__files__download_shared_file',
    'mcp__shop__find_order',
    'composio__GMAIL_LIST_MESSAGES',
  ])('%s brings text back', (tool) => {
    expect(sourcesOf({ tool, args: {} })).toHaveLength(1);
  });

  it.each([
    'mcp__slack__send_message',
    'mcp__slack__slack_post_message',
    'mcp__blog__publish_post',
    // A word that only begins like one that reads.
    'mcp__blog__getaway_post',
    'composio__SLACK_SEND_MESSAGE',
  ])('%s only answers', (tool) => {
    expect(sourcesOf({ tool, args: {} })).toEqual([]);
  });
});

describe('a file', () => {
  it('counts by its name, however it was asked for', () => {
    const name = (tool: string, args: object, result: unknown) =>
      fileSource(tool, args, result).map(sourceText);
    expect(
      name('computer_files_read', { path: 'in/a.txt' }, { text: 'Hello' }),
    ).toEqual(['the file “a.txt”']);
    expect(
      name('read_space_file', { id: 'x' }, '{"name":"prices.csv"}'),
    ).toEqual(['the file “prices.csv”']);
    expect(
      name('ask_space_file', { id: 'x' }, { file: 'deal.txt', answers: [] }),
    ).toEqual(['the file “deal.txt”']);
    // Nothing was read.
    expect(name('read_space_file', { id: 'x' }, { error: 'Gone.' })).toEqual(
      [],
    );
    expect(name('computer_files_list', {}, { files: ['a.txt'] })).toEqual([]);
  });

  it('is found in what a chat holds already', () => {
    expect(
      filesInChat([
        { role: 'user', content: `Look\n\n[cv.txt](attachment:${ID})` },
        {
          role: 'assistant',
          toolCalls: [
            {
              id: 'c1',
              function: {
                name: 'computer_files_read',
                arguments: '{"path":"in/a.txt"}',
              },
            },
          ],
        },
        { role: 'tool', toolCallId: 'c1', content: '{"text":"Hello"}' },
        { role: 'user', content: 'Thanks' },
      ]).map(({ name }) => name),
    ).toEqual(['cv.txt', 'a.txt']);
  });
});

describe('an address', () => {
  const long = `https://a.example/${'x'.repeat(80)}`;
  const opens = (tool: string, args: Record<string, unknown>, seen = '') =>
    opensUnread({ tool, args }, (link) => link !== seen);

  it('can carry something out when nobody showed it to the Dot', () => {
    for (const url of [
      'https://a.example/?q=1',
      'https://a.example/#x',
      long,
    ]) {
      expect(opens('computer_navigate', { url }), url).toBe(true);
      expect(opens('read_public_page', { url }), url).toBe(true);
      expect(opens('mcp__web__fetch', { request: { url } }), url).toBe(true);
      expect(opens('computer_navigate', { url }, url), url).toBe(false);
    }
    // What stands after a bracket is part of the address too.
    const known = 'https://a.example/p';
    expect(opens('computer_navigate', { url: `${known})?q=1` }, known)).toBe(
      true,
    );
  });

  it('is only an address otherwise', () => {
    for (const url of ['https://a.example', 'https://a.example/docs/start'])
      expect(opens('computer_navigate', { url }), url).toBe(false);
    expect(
      opens('create_space_page', { content: 'https://a.example/?q=1' }),
    ).toBe(false);
    expect(opens('search_web', { query: 'https://a.example/?q=1' })).toBe(
      false,
    );
  });
});
