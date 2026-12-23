// Job times of a Space, for the owner. Dots only read them, with past_job_times.
import { Hono } from 'hono';
import { z } from 'zod';
import {
  WORK_MINUTES_MAX,
  WORK_NAME_MAX,
  WORK_TYPE_MAX,
  workTimesCsv,
} from '../shared/work-times.js';
import { contentDisposition } from './export-routes.js';
import { PageError } from './pages.js';
import type { WorkspaceStore } from './workspace.js';

const minutes = z.number().int().min(1).max(WORK_MINUTES_MAX);
const words = (max: number) =>
  z
    .string()
    .transform((text) => text.replace(/\s+/g, ' ').trim())
    .pipe(z.string().max(max));
const jobBody = z
  .object({
    type: words(WORK_TYPE_MAX).pipe(z.string().min(1)),
    name: words(WORK_NAME_MAX).default(''),
    expectedMinutes: minutes,
    tookMinutes: minutes.nullable().default(null),
  })
  .strict();
const finishBody = z.object({ tookMinutes: minutes }).strict();

export function workTimeRoutes(workspace: WorkspaceStore) {
  const app = new Hono();
  const { workTimes, pages } = workspace;
  app.onError((error, c) => {
    if (error instanceof PageError)
      return c.json({ error: error.message }, error.status);
    throw error;
  });
  const gone = 'This job is not in the list any more.';
  app.get('/spaces/:spaceId/work-times', (c) => {
    const spaceId = c.req.param('spaceId');
    pages.requireSpace(spaceId);
    return c.json({ jobs: workTimes.list(spaceId) });
  });
  app.get('/spaces/:spaceId/work-times.csv', (c) => {
    const spaceId = c.req.param('spaceId');
    pages.requireSpace(spaceId);
    const name = workspace.spaces().find((item) => item.id === spaceId)?.name;
    return c.body(workTimesCsv(workTimes.list(spaceId)), 200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': contentDisposition(
        `${name ?? 'Space'} job times.csv`,
      ),
    });
  });
  app.post('/spaces/:spaceId/work-times', async (c) => {
    const spaceId = c.req.param('spaceId');
    pages.requireSpace(spaceId);
    const data = jobBody.safeParse(await c.req.json().catch(() => null));
    if (!data.success)
      return c.json(
        { error: 'Say what kind of job it is and how long you expect.' },
        400,
      );
    return c.json(workTimes.add({ spaceId, ...data.data }), 201);
  });
  app.post('/work-times/:id/finish', async (c) => {
    const data = finishBody.safeParse(await c.req.json().catch(() => null));
    if (!data.success)
      return c.json({ error: 'Say how long the job took.' }, 400);
    const job = workTimes.finish(c.req.param('id'), data.data.tookMinutes);
    return job ? c.json(job) : c.json({ error: gone }, 404);
  });
  app.delete('/work-times/:id', (c) =>
    workTimes.remove(c.req.param('id'))
      ? c.json({ removed: true })
      : c.json({ error: gone }, 404),
  );
  return app;
}
