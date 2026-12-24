import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  requestedUrls,
  research,
  type Config,
} from '../src/server/research.js';
const signal = new AbortController().signal;
const config: Config = {
  mode: 'live',
  webSearchProvider: 'duckduckgo',
  apiKey: 'secret',
  model: 'test-model',
  baseUrl: 'https://model.example/v1',
  browserUrl: 'http://browser:4311',
  browserSecret: 'browser-secret',
};
afterEach(() => vi.unstubAllGlobals());
describe('research adapters', () => {
  it('does not contact providers in sample mode and labels every result', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    const result = await research(
      'Something useful',
      [],
      { mode: 'sample', baseUrl: '' },
      signal,
      () => {},
    );
    expect(result.sample).toBe(true);
    expect(result.text).toContain('fictional');
    expect(fetch).not.toHaveBeenCalled();
  });
  it('fails visibly for missing live config or disabled search', async () => {
    await expect(
      research('Research', [], { mode: 'live', baseUrl: '' }, signal, () => {}),
    ).rejects.toThrow('not configured');
    await expect(
      research(
        'Research',
        [],
        { ...config, webSearchProvider: 'disabled' },
        signal,
        () => {},
      ),
    ).rejects.toThrow('not configured');
  });
  it('searches the web when no URL is given and reads the top results', async () => {
    const html = `<div class="result results_links web-result"><a rel="nofollow" class="result__a" href="https://example.com/a">Result A</a><a class="result__snippet" href="https://example.com/a">Snippet A</a></div>`;
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response(html))
      .mockResolvedValueOnce(
        Response.json({
          title: 'A',
          url: 'https://example.com/a',
          text: 'Page A text',
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ choices: [{ message: { content: 'Brief.' } }] }),
      );
    vi.stubGlobal('fetch', fetch);
    const result = await research('Find A', [], config, signal, () => {});
    expect(String(fetch.mock.calls[0][0])).toContain('duckduckgo.com');
    expect(result.sources[0].url).toBe('https://example.com/a');
    expect(result.text).toBe('Brief.');
    // Newer models refuse any temperature but their own.
    expect(String(fetch.mock.calls[2]![1]?.body)).not.toContain('temperature');
  });
  it('grounds model input in browser evidence and returns provider output', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          title: 'Evidence',
          url: 'https://example.com',
          text: 'Verified source text',
        }),
      )
      .mockResolvedValueOnce(
        Response.json({
          choices: [{ message: { content: 'A grounded brief.' } }],
        }),
      );
    vi.stubGlobal('fetch', fetch);
    const result = await research(
      'Summarize https://example.com',
      [],
      config,
      signal,
      () => {},
    );
    expect(result.text).toBe('A grounded brief.');
    expect(result.sample).toBe(false);
    expect(
      JSON.parse(fetch.mock.calls[1][1].body).messages[1].content,
    ).toContain('Verified source text');
  });
  it('surfaces browser and model failures without presenting success', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ error: 'Blocked address' }, { status: 502 }),
        ),
    );
    await expect(
      research('Read https://example.com', [], config, signal, () => {}),
    ).rejects.toThrow('Blocked address');
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          Response.json({
            title: 'Page',
            url: 'https://example.com',
            text: 'Source',
          }),
        )
        .mockResolvedValueOnce(new Response('', { status: 429 })),
    );
    await expect(
      research('Read https://example.com', [], config, signal, () => {}),
    ).rejects.toThrow('429');
  });
  it('keeps balanced brackets in requested URLs and trims wrapping ones', () => {
    expect(
      requestedUrls(
        'Read https://en.wikipedia.org/wiki/Rust_(programming_language).',
      ),
    ).toEqual(['https://en.wikipedia.org/wiki/Rust_(programming_language)']);
    expect(
      requestedUrls(
        'See (https://example.com/a) and [https://example.com/b], or [x](https://example.com/c).',
      ),
    ).toEqual([
      'https://example.com/a',
      'https://example.com/b',
      'https://example.com/c',
    ]);
    expect(
      requestedUrls('Read https://example.com twice https://example.com'),
    ).toEqual(['https://example.com']);
  });
  it('parses Markdown links whose label is also a URL as separate occurrences', () => {
    expect(
      requestedUrls('Summarize [https://example.com](https://example.com).'),
    ).toEqual(['https://example.com']);
    expect(
      requestedUrls(
        'See [https://example.com/label](https://example.com/dest) for details.',
      ),
    ).toEqual(['https://example.com/label', 'https://example.com/dest']);
  });
});
