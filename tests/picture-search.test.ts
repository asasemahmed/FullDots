import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  canSearchPictures,
  parsePictures,
  pictureRoutes,
  searchPictures,
} from '../src/server/picture-search.js';
import { sourcesOf } from '../src/server/outside-text/tools.js';

afterEach(() => vi.unstubAllGlobals());

const id = 'OIP.3SrT3HAecynNWIRt1rAG0wHaEK';
const found = {
  title: 'A tree',
  url: 'https://example.com/tree',
  image: 'https://example.com/tree.jpg',
  thumbnail: `https://tse3.mm.bing.net/th/id/${id}?r=0&pid=Api`,
};

describe('picture search', () => {
  it('keeps pictures of the one picture host, each once', () => {
    expect(
      parsePictures(
        {
          results: [
            found,
            found,
            {
              ...found,
              thumbnail: 'https://evil.example/th/id/OIP.aaaaaaaaaaaa',
            },
            {
              ...found,
              thumbnail:
                'https://tse1.explicit.bing.net/th/id/OIP.bbbbbbbbbbbb',
            },
            { ...found, url: 'javascript:alert(1)' },
            'nonsense',
          ],
        },
        6,
      ),
    ).toEqual([{ id, title: 'A tree', url: 'https://example.com/tree' }]);
  });

  it('asks for a token, then for the pictures', async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('x vqd="4-123" y'))
      .mockResolvedValueOnce(Response.json({ results: [found] }));
    vi.stubGlobal('fetch', fetch);
    expect(await searchPictures('christmas tree')).toHaveLength(1);
    expect(String(fetch.mock.calls[1]![0])).toContain(
      'i.js?q=christmas+tree&o=json&vqd=4-123&p=1',
    );
    fetch.mockResolvedValueOnce(new Response('a bot check'));
    await expect(searchPictures('x')).rejects.toThrow('limiting');
  });

  it('is off where searches must not go to DuckDuckGo', () => {
    expect(canSearchPictures({})).toBe(true);
    expect(canSearchPictures({ webSearchProvider: 'searxng' })).toBe(false);
    expect(canSearchPictures({ webSearchProvider: 'disabled' })).toBe(false);
  });

  it('counts as text from outside', () => {
    expect(sourcesOf({ tool: 'search_images', args: { query: 'x' } })).toEqual([
      { kind: 'web_search', name: '' },
    ]);
  });
});

describe('GET /pictures/:id', () => {
  it('loads a picture by id from the fixed host, and nothing else', async () => {
    const fetch = vi.fn(
      async () =>
        new Response('bytes', { headers: { 'content-type': 'image/jpeg' } }),
    );
    vi.stubGlobal('fetch', fetch);
    const app = pictureRoutes({});
    const good = await app.request(`/pictures/${id}`);
    expect(good.status).toBe(200);
    expect(good.headers.get('content-type')).toBe('image/jpeg');
    expect(await good.text()).toBe('bytes');
    for (const bad of ['tree.jpg', `${id}%2F..%2Fx`, `${id}%3Fa=b`])
      expect((await app.request(`/pictures/${bad}`)).status).toBe(404);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('refuses an answer that is not a picture', async () => {
    vi.stubGlobal(
      'fetch',
      async () =>
        new Response('<svg/>', {
          headers: { 'content-type': 'image/svg+xml' },
        }),
    );
    expect((await pictureRoutes({}).request(`/pictures/${id}`)).status).toBe(
      502,
    );
  });
});
