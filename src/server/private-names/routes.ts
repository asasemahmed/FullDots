// The list of private names, as the owner keeps it in Settings. No Dot has a tool to read or change it.
import { Hono } from 'hono';
import { z } from 'zod';
import {
  NAME_KINDS,
  NAME_MAX,
  NAME_MIN,
  NAMES_MAX,
  type PrivateNameList,
} from '../../shared/private-names.js';
import type { PrivateNameStore } from './store.js';

const entry = z
  .object({
    kind: z.enum(NAME_KINDS),
    text: z
      .string()
      .transform((text) => text.replace(/\s+/g, ' ').trim())
      .pipe(
        z
          .string()
          .min(NAME_MIN, `Write at least ${NAME_MIN} characters.`)
          .max(NAME_MAX, `A name is at most ${NAME_MAX} characters.`)
          .regex(/[\p{L}\p{N}]/u, 'Write a name or a number.'),
      ),
  })
  .strict();
const settings = z.object({ sendMedia: z.boolean() }).strict();
const comparable = (text: string) => text.normalize('NFC').toLowerCase();

export function privateNameRoutes(store: PrivateNameStore) {
  const app = new Hono();
  const view = (): PrivateNameList => {
    const { names, unreadable, sendMedia } = store.list();
    return { names, unreadable, sendMedia };
  };

  app.get('/private-names', (c) => c.json(view()));
  app.post('/private-names', async (c) => {
    const parsed = entry.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return c.json(
        { error: parsed.error.issues[0]?.message ?? 'Write a name.' },
        400,
      );
    const { kind, text } = parsed.data;
    const { names } = store.list();
    if (names.some((name) => comparable(name.text) === comparable(text)))
      return c.json({ error: `“${text}” is already on the list.` }, 409);
    if (names.length >= NAMES_MAX)
      return c.json(
        { error: `There are already ${NAMES_MAX} names. Delete one first.` },
        409,
      );
    return c.json(store.add(kind, text), 201);
  });
  app.put('/private-names/settings', async (c) => {
    const parsed = settings.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return c.json({ error: 'Choose yes or no.' }, 400);
    store.setSendMedia(parsed.data.sendMedia);
    return c.json(view());
  });
  app.delete('/private-names/:id', (c) =>
    store.delete(c.req.param('id'))
      ? c.json({ deleted: true })
      : c.json({ error: 'This name is not on the list.' }, 404),
  );
  return app;
}
