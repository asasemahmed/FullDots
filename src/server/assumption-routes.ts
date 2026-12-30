// What the owner says about a Dot's guesses. An answer is only stored: the correction itself is an
// ordinary message the owner sends in the chat.
import { Hono } from 'hono';
import { z } from 'zod';
import {
  ASSUMPTION_TEXT_MAX,
  assumptionNote,
  changeMessage,
} from '../shared/assumptions.js';
import { NoteTooLongError } from './dot-notes-store.js';
import type { WorkspaceStore } from './workspace.js';

/** A correction can explain more than a guess says. */
const CHANGE_MAX = ASSUMPTION_TEXT_MAX * 5;

const answerBody = z.discriminatedUnion('answer', [
  z.object({ answer: z.literal('right') }).strict(),
  z
    .object({
      answer: z.literal('changed'),
      text: z.string().trim().min(1).max(CHANGE_MAX),
    })
    .strict(),
]);

export function assumptionRoutes(deps: {
  workspace: WorkspaceStore;
  /** An answer changes what the chat and the inbox show. */
  changed?: () => void;
}) {
  const app = new Hono();
  const { workspace } = deps;
  app.get('/conversations/:id/assumptions', (c) => {
    const id = c.req.param('id');
    if (!workspace.conversations().some((thread) => thread.id === id))
      return c.json({ error: 'Conversation not found.' }, 404);
    return c.json({ assumptions: workspace.assumptions.list(id) });
  });
  app.post('/assumptions/:id', async (c) => {
    const found = workspace.assumptions.get(c.req.param('id'));
    if (!found) return c.json({ error: 'This guess is gone.' }, 404);
    const body = answerBody.safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json(
        { error: `Say what to use instead, in 1 to ${CHANGE_MAX} characters.` },
        400,
      );
    const assumption = workspace.assumptions.answer(
      found.id,
      body.data.answer,
      body.data.answer === 'changed' ? body.data.text : undefined,
    );
    deps.changed?.();
    return c.json({
      assumption,
      ...(body.data.answer === 'changed'
        ? { message: changeMessage(found.guess, body.data.text) }
        : {}),
    });
  });
  /** The owner wants this guess from now on: it becomes a line of the Dot's note. */
  app.post('/assumptions/:id/remember', (c) => {
    const found = workspace.assumptions.get(c.req.param('id'));
    if (!found) return c.json({ error: 'This guess is gone.' }, 404);
    if (!workspace.dot(found.dotId))
      return c.json({ error: 'Dot not found.' }, 404);
    try {
      workspace.notes.appendLine(found.dotId, assumptionNote(found.guess));
    } catch (error) {
      if (error instanceof NoteTooLongError)
        return c.json(
          { error: 'The note is full. Make room in it, then try again.' },
          409,
        );
      throw error;
    }
    workspace.assumptions.answer(found.id, 'right');
    deps.changed?.();
    return c.json({ assumption: workspace.assumptions.get(found.id) });
  });
  return app;
}
