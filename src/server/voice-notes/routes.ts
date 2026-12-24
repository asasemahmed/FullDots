// Voice messages as the owner handles them in the Inbox, which lists them (GET /api/inbox).
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  VOICE_ITEM_MAX,
  VOICE_TEXT_MAX,
  VOICE_TITLE_MAX,
} from '../../shared/voice-notes.js';
import { PageError } from '../pages.js';
import { ReminderError } from '../reminders/service.js';
import { VoiceNoteError, type VoiceNotes } from './service.js';

const correction = z
  .object({ text: z.string().trim().min(1).max(VOICE_TEXT_MAX) })
  .strict();
const itemEdit = z
  .object({
    title: z.string().trim().min(1).max(VOICE_TITLE_MAX).optional(),
    text: z.string().trim().min(1).max(VOICE_ITEM_MAX).optional(),
    at: z.number().int().optional(),
  })
  .strict();

export function voiceNoteRoutes(
  notes: Pick<VoiceNotes, 'correct' | 'keep' | 'discard' | 'remove'>,
) {
  const app = new Hono();
  const answer = async (c: Context, run: () => unknown) => {
    try {
      await run();
      return c.json({ ok: true });
    } catch (error) {
      if (error instanceof VoiceNoteError || error instanceof ReminderError)
        return c.json({ error: error.message }, error.status);
      if (error instanceof PageError)
        return c.json({ error: error.message }, 400);
      throw error;
    }
  };

  app.patch('/voice-notes/:id', async (c) => {
    const body = correction.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'Write what you said.' }, 400);
    return answer(c, () => notes.correct(c.req.param('id'), body.data.text));
  });
  app.delete('/voice-notes/:id', (c) =>
    answer(c, () => notes.remove(c.req.param('id'))),
  );
  app.post('/voice-notes/:id/items/:item', async (c) => {
    const body = itemEdit.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json({ error: 'It needs a title and a text.' }, 400);
    const { id, item } = c.req.param();
    return answer(c, () => notes.keep(id, item, body.data));
  });
  app.delete('/voice-notes/:id/items/:item', (c) => {
    const { id, item } = c.req.param();
    return answer(c, () => notes.discard(id, item));
  });
  return app;
}
