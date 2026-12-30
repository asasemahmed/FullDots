import { Hono } from 'hono';
import { z } from 'zod';
import { PRACTICE_MAX_NOTES } from '../shared/practice.js';
import { PageError } from './pages.js';
import type { Platform } from './platform.js';
import { PracticeError } from './practice-service.js';

const noteIds = z.array(z.string().min(1)).min(1).max(PRACTICE_MAX_NOTES);
const jobBody = z
  .object({
    dotId: z.string().min(1),
    name: z.string().trim().min(1).max(80),
    instructions: z.string().trim().min(1).max(2000),
  })
  .strict();
const tryBody = z.object({ pageId: z.string().min(1), noteIds }).strict();
const verdictBody = z
  .object({
    verdict: z.enum(['good', 'not_yet']),
    comment: z.string().trim().max(1000).default(''),
  })
  .strict();
const decisionBody = z.object({ accept: z.boolean() }).strict();
const draftBody = z
  .object({ title: z.string().trim().min(1).max(160), noteIds })
  .strict();

/** Quiet practice: owner-only, like every other API route. Dots have no tool that reaches it. */
export function practiceRoutes(platform: Platform) {
  const app = new Hono();
  const { practice } = platform;
  const body = async <T>(
    request: { json: () => Promise<unknown> },
    schema: z.ZodType<T>,
    message: string,
  ): Promise<T> => {
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new PracticeError(message);
    return parsed.data;
  };

  app.get('/spaces/:spaceId/practice', (c) => {
    platform.workspace.pages.requireSpace(c.req.param('spaceId'));
    return c.json({
      jobs: platform.workspace.practice.list(c.req.param('spaceId')),
    });
  });
  app.post('/spaces/:spaceId/practice', async (c) => {
    const spaceId = c.req.param('spaceId');
    platform.workspace.pages.requireSpace(spaceId);
    const data = await body(
      c.req,
      jobBody,
      'Give the job a name (80 characters max), a Dot and a short description (2,000 max).',
    );
    return c.json(practice.create({ spaceId, ...data }), 201);
  });
  app.get('/practice/:id', (c) => c.json(practice.job(c.req.param('id'))));
  app.delete('/practice/:id', (c) => {
    practice.job(c.req.param('id'));
    platform.workspace.practice.delete(c.req.param('id'));
    return c.json({ ok: true });
  });
  app.post('/practice/:id/tries', async (c) => {
    const data = await body(
      c.req,
      tryBody,
      `Choose your page and 1 to ${PRACTICE_MAX_NOTES} pages the Dot may read.`,
    );
    platform.requireReady();
    return c.json(practice.start(c.req.param('id'), data).item, 202);
  });
  app.post('/practice/tries/:id/verdict', async (c) =>
    c.json(
      practice.judge(
        c.req.param('id'),
        await body(
          c.req,
          verdictBody,
          'Say whether the try was good, with a comment up to 1,000 characters.',
        ),
      ),
    ),
  );
  app.post('/practice/:id/decision', async (c) =>
    c.json(
      practice.decide(
        c.req.param('id'),
        (await body(c.req, decisionBody, 'Accept or decline the offer.'))
          .accept,
      ),
    ),
  );
  app.post('/practice/:id/take-back', (c) =>
    c.json(practice.takeBack(c.req.param('id'))),
  );
  app.post('/practice/:id/drafts', async (c) => {
    const data = await body(
      c.req,
      draftBody,
      `Give the draft a title and choose 1 to ${PRACTICE_MAX_NOTES} pages the Dot may read.`,
    );
    platform.requireReady();
    return c.json(await practice.draft(c.req.param('id'), data), 201);
  });
  app.onError((error, c) =>
    error instanceof PracticeError || error instanceof PageError
      ? c.json({ error: error.message }, error.status)
      : c.json(
          {
            error:
              error instanceof Error
                ? platform.models.redact(error.message)
                : 'Practice could not continue.',
          },
          503,
        ),
  );
  return app;
}
