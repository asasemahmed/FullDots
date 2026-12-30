// Live previews of HTML files. A frame cannot send the owner token, so the viewer asks for a ticket
// first: a random address that shows this one file for a short time. The page runs in a sandbox with
// an origin of its own. It cannot reach FullDots, its token or its data, open windows, send forms or
// call anything; pictures, styles and scripts from the web load only when the owner turned that on.
import { randomBytes } from 'node:crypto';
import { Hono } from 'hono';
import { z } from 'zod';
import { SpaceFileError } from './space-files.js';
import type { Platform } from './platform.js';

const TICKET_MS = 10 * 60_000;
const MAX_TICKETS = 200;

/** The only path that answers without the owner token: the ticket in it is the key. */
export const PREVIEW_PATH = /^\/api\/file-previews\/[a-f0-9]{48}$/;

interface Ticket {
  spaceId: string;
  fileId: string;
  web: boolean;
  expires: number;
}

function policy(web: boolean): string {
  const from = web ? ' https:' : '';
  return [
    'sandbox allow-scripts',
    "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval'${from}`,
    `style-src 'unsafe-inline'${from}`,
    `img-src data: blob:${from}`,
    `font-src data:${from}`,
    `media-src data: blob:${from}`,
    "form-action 'none'",
    "base-uri 'none'",
    "frame-ancestors 'self'",
  ].join('; ');
}

export function filePreviewRoutes(platform: Platform, now = Date.now) {
  const tickets = new Map<string, Ticket>();
  const app = new Hono();
  app.onError((error, c) => {
    if (error instanceof SpaceFileError)
      return c.json({ error: error.message }, error.status);
    throw error;
  });
  app.post('/spaces/:spaceId/files/:id/preview', async (c) => {
    const body = z
      .object({ web: z.boolean() })
      .strict()
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json({ error: 'Say whether it may load from the web.' }, 400);
    const file = platform.workspace.spaceFiles.get(
      c.req.param('spaceId'),
      c.req.param('id'),
    );
    if (file.kind !== 'html')
      return c.json({ error: 'Only HTML files have a live preview.' }, 400);
    for (const [id, ticket] of tickets)
      if (ticket.expires <= now() || tickets.size >= MAX_TICKETS)
        tickets.delete(id);
    const id = randomBytes(24).toString('hex');
    tickets.set(id, {
      spaceId: file.spaceId,
      fileId: file.id,
      web: body.data.web,
      expires: now() + TICKET_MS,
    });
    return c.json({ url: `/api/file-previews/${id}` }, 201);
  });
  app.get('/file-previews/:ticket', (c) => {
    const ticket = tickets.get(c.req.param('ticket'));
    if (!ticket || ticket.expires <= now())
      return c.json(
        { error: 'This preview has ended. Open the file again.' },
        404,
      );
    const { file, data } = platform.workspace.spaceFiles.content(
      ticket.spaceId,
      ticket.fileId,
    );
    // Renamed since: only a page is ever sent as one.
    if (file.kind !== 'html') return c.json({ error: 'Not a page.' }, 404);
    return c.body(new Uint8Array(data), 200, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': policy(ticket.web),
    });
  });
  return app;
}
