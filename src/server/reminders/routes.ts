// Reminders as the owner handles them in the Inbox, which lists them (GET /api/inbox).
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import { REMINDER_TEXT_MAX } from '../../shared/reminders.js';
import { ReminderError, type ReminderService } from './service.js';

const text = z.string().trim().min(1).max(REMINDER_TEXT_MAX);
const at = z.number().int();
const newReminder = z.object({ text, at }).strict();
const change = z
  .object({ text: text.optional(), at: at.optional() })
  .strict()
  .refine((body) => body.text !== undefined || body.at !== undefined);

const INVALID = `Write 1 to ${REMINDER_TEXT_MAX} characters and choose a day and time.`;

export function reminderRoutes(
  reminders: Pick<ReminderService, 'set' | 'change' | 'remove'>,
) {
  const app = new Hono();
  const answer = (c: Context, run: () => object) => {
    try {
      return c.json(run());
    } catch (error) {
      if (error instanceof ReminderError)
        return c.json({ error: error.message }, error.status);
      throw error;
    }
  };

  app.post('/reminders', async (c) => {
    const body = newReminder.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: INVALID }, 400);
    return answer(c, () => reminders.set(body.data));
  });
  app.patch('/reminders/:id', async (c) => {
    const body = change.safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: INVALID }, 400);
    return answer(c, () => reminders.change(c.req.param('id'), body.data));
  });
  app.delete('/reminders/:id', (c) =>
    answer(c, () => {
      reminders.remove(c.req.param('id'));
      return { ok: true };
    }),
  );
  return app;
}
