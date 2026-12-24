// Learning from the owner's changes to a page. Owner-only, like every other API route: no Dot has a tool for it.
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { LESSON_MAX } from '../../shared/lessons.js';
import { PageError } from '../pages.js';
import type { Platform } from '../platform.js';
import { LessonError } from './service.js';

const lessonBody = z
  .object({ lesson: z.string().trim().min(1).max(LESSON_MAX) })
  .strict();
const PAGE = '/spaces/:spaceId/pages/:id/lesson';

export function lessonRoutes(platform: Platform) {
  const app = new Hono();
  const { lessons } = platform;
  const page = (c: Context) =>
    [c.req.param('spaceId')!, c.req.param('id')!] as const;
  const lesson = async (c: Context) => {
    const body = lessonBody.safeParse(await c.req.json().catch(() => null));
    if (body.success) return body.data.lesson.replace(/\s+/g, ' ');
    throw new LessonError(
      `Write a lesson of 1 to ${LESSON_MAX} characters.`,
      400,
    );
  };

  app.post(PAGE, async (c) => {
    platform.requireReady();
    return c.json(await lessons.suggest(...page(c), c.req.raw.signal));
  });
  app.post(`${PAGE}/trials`, async (c) => {
    const text = await lesson(c);
    platform.requireReady();
    return c.json({
      trials: await lessons.tryOut(...page(c), text, c.req.raw.signal),
    });
  });
  app.post(`${PAGE}/keep`, async (c) =>
    c.json(lessons.keep(...page(c), await lesson(c))),
  );
  app.onError((error, c) =>
    error instanceof LessonError || error instanceof PageError
      ? c.json({ error: error.message }, error.status)
      : c.json({ error: platform.models.redact(error.message) }, 503),
  );
  return app;
}
