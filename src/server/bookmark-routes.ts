// Parking a chat, for the owner only: Dots have no tool that reaches it.
import { Hono } from 'hono';
import { z } from 'zod';
import { BOOKMARK_LINE_MAX } from '../shared/bookmarks.js';
import { BookmarkError, type BookmarkService } from './bookmark-service.js';

const line = z.string().trim().max(BOOKMARK_LINE_MAX);
const linesBody = z.object({ stopped: line, next: line, open: line }).strict();

export function bookmarkRoutes(bookmarks: BookmarkService) {
  const app = new Hono();
  app.onError((error, c) => {
    if (error instanceof BookmarkError)
      return c.json({ error: error.message }, error.status);
    throw error;
  });
  app.get('/conversations/:id/bookmark', (c) =>
    c.json({ bookmark: bookmarks.get(c.req.param('id')) }),
  );
  app.post('/conversations/:id/bookmark', (c) => {
    const bookmark = bookmarks.park(c.req.param('id'));
    return c.json({ bookmark }, 201);
  });
  app.put('/conversations/:id/bookmark', async (c) => {
    const lines = linesBody.safeParse(await c.req.json().catch(() => null));
    if (!lines.success)
      throw new BookmarkError(
        `Each line can have up to ${BOOKMARK_LINE_MAX} characters.`,
      );
    const bookmark = bookmarks.save(c.req.param('id'), lines.data);
    return c.json({ bookmark });
  });
  app.delete('/conversations/:id/bookmark', (c) => {
    bookmarks.remove(c.req.param('id'));
    return c.json({ bookmark: null });
  });
  return app;
}
