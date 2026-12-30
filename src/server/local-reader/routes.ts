// Which local model reads the files of a Space.
import { Hono } from 'hono';
import { z } from 'zod';
import type { ModelProviderRegistry } from '../model-providers.js';
import type { WorkspaceStore } from '../workspace.js';
import { whyNotLocal } from './local-model.js';

const body = z
  .object({
    fileReader: z
      .object({
        providerId: z.string().min(1).max(100),
        model: z.string().trim().min(1).max(200),
      })
      .strict()
      .nullable(),
  })
  .strict();

export function fileReaderRoutes(
  workspace: WorkspaceStore,
  models: Pick<ModelProviderRegistry, 'get'>,
) {
  const app = new Hono();
  app.put('/spaces/:spaceId/file-reader', async (c) => {
    const spaceId = c.req.param('spaceId');
    if (!workspace.space(spaceId))
      return c.json({ error: 'Space not found.' }, 404);
    const parsed = body.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Choose a model.' }, 400);
    const { fileReader } = parsed.data;
    const problem = fileReader && whyNotLocal(models, fileReader);
    if (problem) return c.json({ error: problem }, 400);
    return c.json(workspace.setFileReader(spaceId, fileReader));
  });
  return app;
}
