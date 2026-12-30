import { Hono } from 'hono';
import { z } from 'zod';
import { callbackPageResponse } from '../oauth-callback-page.js';
import { ModelProviderError } from '../model-providers.js';
import type { ModelSignIn } from './service.js';

const startBody = z
  .object({
    presetId: z.string().min(1).max(40),
    providerId: z.string().min(1).max(100).optional(),
  })
  .strict();

export function modelSignInRoutes(signIn: ModelSignIn, publicOrigin: string) {
  const app = new Hono();

  app.post('/model-sign-in', async (c) => {
    const body = startBody.safeParse(await c.req.json().catch(() => undefined));
    if (!body.success) return c.json({ error: 'Invalid request.' }, 400);
    try {
      return c.json(
        await signIn.begin(body.data.presetId, body.data.providerId),
      );
    } catch (error) {
      if (error instanceof ModelProviderError)
        return c.json({ error: error.message }, 400);
      return c.json(
        {
          error:
            `The sign-in could not start. ${error instanceof Error ? error.message : ''}`.trim(),
        },
        502,
      );
    }
  });

  // The provider sends the owner's browser here, without the owner token (app.ts lets it through):
  // it only ends a sign-in that the owner started. Never log its address.
  app.get('/model-sign-in/callback', async (c) => {
    const { name, error } = await signIn.finish(c.req.query());
    return callbackPageResponse({
      ok: !error,
      connectorId: '',
      connectorName: name,
      message: error ?? '',
      appOrigin: new URL(publicOrigin).origin,
    });
  });

  app.get('/model-sign-in/:id', async (c) =>
    c.json(await signIn.check(c.req.param('id'))),
  );
  return app;
}
