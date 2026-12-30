import { Hono } from 'hono';
import { z } from 'zod';
import {
  AttachmentError,
  MAX_ATTACHED_IMAGE_BYTES,
  checkAttachment,
} from '../shared/attachments.js';
import type { Dot } from '../shared/types.js';
import type { Platform } from './platform.js';

const upload = z
  .object({
    name: z.string().min(1).max(1000),
    /** The file's bytes, base64 encoded. */
    contentBase64: z.string(),
  })
  .strict();
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;

/** The largest request an upload needs: base64 is a third larger than the file. */
export const ATTACHMENT_BODY_BYTES =
  Math.ceil((MAX_ATTACHED_IMAGE_BYTES * 4) / 3) + 64_000;

export const isAttachmentUpload = (method: string, path: string) =>
  method === 'POST' && /^\/api\/conversations\/[^/]+\/attachments$/.test(path);

/** Why this Dot cannot see attached images, or undefined when it can. */
function noImages(platform: Platform, dot: Dot): string | undefined {
  if (dot.agentEndpoint)
    return `${dot.name} answers through another agent, which gets text files only.`;
  if (!platform.models.hasModelImages(dot.modelProviderId, dot.model))
    return `Image input is off for ${dot.name}'s model. If the model can read images, turn it on in Settings → Models.`;
  return undefined;
}

/** Mounted under /api, behind the owner and origin checks like every other route. */
export function attachmentRoutes(platform: Platform) {
  const { workspace } = platform;
  const app = new Hono();
  app.onError((error, c) => {
    if (error instanceof AttachmentError)
      return c.json({ error: error.message }, error.status);
    throw error;
  });

  /** Asked when the owner picks an image, so a refusal comes before the message is sent. */
  app.get('/dots/:id/image-input', (c) => {
    const dot = workspace.dot(c.req.param('id'));
    if (!dot) return c.json({ error: 'Dot not found.' }, 404);
    const reason = noImages(platform, dot);
    return c.json({ images: !reason, ...(reason ? { reason } : {}) });
  });

  app.post('/conversations/:id/attachments', async (c) => {
    const thread = workspace
      .conversations()
      .find((item) => item.id === c.req.param('id'));
    const dot = thread && workspace.dot(thread.dotId);
    if (!thread || !dot)
      return c.json({ error: 'Conversation not found.' }, 404);
    const body = upload.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json({ error: 'Send a name and the file as base64.' }, 400);
    const { name, contentBase64 } = body.data;
    if (contentBase64.length % 4 !== 0 || !BASE64.test(contentBase64))
      return c.json({ error: 'The file content is not valid base64.' }, 400);
    const data = Buffer.from(contentBase64, 'base64');
    if (checkAttachment(name, data).kind === 'image') {
      const reason = noImages(platform, dot);
      if (reason) return c.json({ error: reason }, 400);
    }
    return c.json(workspace.attachments.add(thread.id, name, data), 201);
  });

  app.get('/attachments/:id/content', (c) => {
    const file = workspace.attachments.content(c.req.param('id'));
    return c.body(new Uint8Array(file.data), 200, {
      'Content-Type':
        file.kind === 'text' ? 'text/plain; charset=utf-8' : file.mediaType,
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'Content-Length': String(file.size),
      'Cache-Control': 'private, no-store',
      'Content-Security-Policy': "sandbox; default-src 'none'",
    });
  });

  return app;
}
