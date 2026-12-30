// "Describe a Dot": turns a sentence of the owner into a name and a role for the form. It creates nothing.
import { Hono } from 'hono';
import { z } from 'zod';
import {
  DOT_INSTRUCTIONS_MAX,
  DOT_NAME_MAX,
  DOT_WISH_MAX,
} from '../shared/dot-draft.js';
import type { Writer } from './practice-writer.js';
import type { WorkspaceStore } from './workspace.js';

const TIMEOUT_MS = 90_000;
const SYSTEM = `You set up an AI assistant for somebody who describes what it is for.
Answer with a name of one to three words on the first line, then an empty line, then its role.
The role speaks to the assistant ("You are ..."), in at most 1200 characters: what it does, how it works, its tone, when it should ask, and what it must not do.
Write in the language of the description. Do not promise abilities, tools or access that the description does not mention. No headings, no comment before or after.`;

/** The name and the role in an answer; undefined when it has no role. */
export function readDraft(
  answer: string,
): { name: string; instructions: string } | undefined {
  const [first = '', ...rest] = answer.trim().split('\n');
  const instructions = rest.join('\n').trim().slice(0, DOT_INSTRUCTIONS_MAX);
  const name = first
    .replace(/^[\s#*_"“]*(name\s*:)?[\s*_"“]*/i, '')
    .replace(/[\s*_"”.]+$/, '')
    .slice(0, DOT_NAME_MAX)
    .trim();
  return name && instructions.length >= 3 ? { name, instructions } : undefined;
}

export function dotDraftRoutes(
  workspace: Pick<WorkspaceStore, 'dots'>,
  write: Writer,
) {
  const app = new Hono();
  app.post('/dots/draft', async (c) => {
    const body = z
      .object({ wish: z.string().trim().min(3).max(DOT_WISH_MAX) })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success)
      return c.json({ error: 'Say what the Dot is for.' }, 400);
    // The default model writes it. Its use has to count for a Dot, and the new one does not exist yet.
    const [first] = workspace.dots();
    if (!first) return c.json({ error: 'There is no Dot yet.' }, 409);
    try {
      const draft = readDraft(
        await write({
          dot: { id: first.id },
          system: SYSTEM,
          prompt: body.data.wish,
          signal: AbortSignal.any([
            c.req.raw.signal,
            AbortSignal.timeout(TIMEOUT_MS),
          ]),
        }),
      );
      return draft
        ? c.json(draft)
        : c.json({ error: 'The model gave no role. Try other words.' }, 502);
    } catch (error) {
      return c.json(
        {
          error:
            error instanceof Error && error.name !== 'TimeoutError'
              ? error.message
              : 'The model took too long. Try again.',
        },
        502,
      );
    }
  });
  return app;
}
