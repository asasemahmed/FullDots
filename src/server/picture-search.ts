// Pictures from the web for a chat. The search goes to DuckDuckGo, like a web search. The browser never
// loads a picture from its site: an address chosen by a model or a web page could carry text out of
// FullDots. Only the small version of a picture this search found can be asked for, by its id.
import { Hono } from 'hono';
import { z } from 'zod';
import { PICTURE_ID, type FoundPicture } from '../shared/pictures.js';
import {
  BROWSER_USER_AGENT,
  readLimited,
  readLimitedBytes,
  safeUrl,
  searchSignal,
  type WebConfig,
} from './web-search.js';

/** SearXNG is chosen to keep searches off other services, so pictures are not searched past it. */
export const canSearchPictures = (
  config: Pick<WebConfig, 'webSearchProvider'>,
) =>
  ['duckduckgo', 'browser'].includes(config.webSearchProvider ?? 'duckduckgo');

const answer = z.object({ results: z.array(z.unknown()) });
const found = z.object({
  title: z.string(),
  url: z.string(),
  thumbnail: z.string(),
});

export function parsePictures(data: unknown, limit: number): FoundPicture[] {
  const pictures = new Map<string, FoundPicture>();
  for (const item of answer.parse(data).results) {
    const picture = found.safeParse(item);
    if (!picture.success) continue;
    const id = /^https:\/\/tse\d*\.mm\.bing\.net\/th\/id\/([^/?]+)/.exec(
      picture.data.thumbnail,
    )?.[1];
    const url = safeUrl(picture.data.url);
    if (!id || !PICTURE_ID.test(id) || !url) continue;
    pictures.set(id, { id, url, title: picture.data.title.slice(0, 200) });
    if (pictures.size >= limit) break;
  }
  return [...pictures.values()];
}

export async function searchPictures(
  query: string,
  signal?: AbortSignal,
  limit = 6,
): Promise<FoundPicture[]> {
  const get = async (path: string, params: Record<string, string>) => {
    const response = await fetch(
      `https://duckduckgo.com/${path}?${new URLSearchParams(params).toString()}`,
      {
        headers: {
          'User-Agent': BROWSER_USER_AGENT,
          Referer: 'https://duckduckgo.com/',
        },
        signal: searchSignal(signal),
        redirect: 'error',
      },
    );
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error(`Picture search returned HTTP ${response.status}.`);
    }
    return readLimited(response, 'DuckDuckGo');
  };
  const page = await get('', { q: query, iax: 'images', ia: 'images' });
  const vqd = /vqd=["']?([\d-]+)/.exec(page)?.[1];
  if (!vqd)
    throw new Error(
      "DuckDuckGo did not start the picture search. It may be limiting this server's IP address.",
    );
  // p=1 keeps its safe search on.
  const json = await get('i.js', { q: query, o: 'json', vqd, p: '1' });
  return parsePictures(JSON.parse(json), limit);
}

const TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

/** Mounted under /api, behind the owner and origin checks like every other route. */
export function pictureRoutes(config: Pick<WebConfig, 'webSearchProvider'>) {
  const app = new Hono();
  app.get('/pictures/:id', async (c) => {
    const id = c.req.param('id');
    if (!PICTURE_ID.test(id) || !canSearchPictures(config))
      return c.json({ error: 'Picture not found.' }, 404);
    const failed = () =>
      c.json({ error: 'The picture could not be loaded.' }, 502);
    try {
      const response = await fetch(
        `https://tse1.mm.bing.net/th/id/${id}?pid=Api`,
        { signal: searchSignal(c.req.raw.signal), redirect: 'error' },
      );
      const type = response.headers.get('content-type') ?? '';
      if (!response.ok || !TYPES.includes(type)) {
        await response.body?.cancel();
        return failed();
      }
      return c.body(await readLimitedBytes(response, 'The picture host'), 200, {
        'Content-Type': type,
        'Cache-Control': 'private, max-age=86400',
        'Content-Security-Policy': "sandbox; default-src 'none'",
      });
    } catch {
      return failed();
    }
  });
  return app;
}
