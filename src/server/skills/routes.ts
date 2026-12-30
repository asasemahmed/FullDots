// Skills as the owner writes them in Settings. No Dot has a tool to add, change or turn on a skill.
import { Hono, type Context } from 'hono';
import { z } from 'zod';
import {
  SKILL_DESCRIPTION_MAX,
  SKILL_NAME_MAX,
  SKILL_TEXT_MAX,
  SKILLS_MAX,
  withoutHidden,
  type SkillInput,
} from '../../shared/skills.js';
import { redactForStorage } from '../redaction.js';
import { skillFromLink, SkillLinkError } from './from-link.js';
import type { WorkspaceStore } from '../workspace.js';

const text = (max: number, missing: string, long: string) =>
  z
    .string()
    .transform((value) => redactForStorage(withoutHidden(value)).trim())
    .pipe(z.string().min(1, missing).max(max, long));
const oneLine = (value: string) => value.replace(/\s+/g, ' ');

const input = z
  .object({
    name: text(
      SKILL_NAME_MAX,
      'Give the skill a name.',
      `A name is at most ${SKILL_NAME_MAX} characters.`,
    ).transform(oneLine),
    description: text(
      SKILL_DESCRIPTION_MAX,
      'Say when to use the skill.',
      `When to use it is at most ${SKILL_DESCRIPTION_MAX} characters.`,
    ).transform(oneLine),
    text: text(
      SKILL_TEXT_MAX,
      'Write the instructions.',
      `Instructions are at most ${SKILL_TEXT_MAX.toLocaleString('en')} characters.`,
    ),
    fromOthers: z.boolean().default(false),
    dotIds: z.array(z.string().max(200)).max(1000).default([]),
  })
  .strict();

export function skillRoutes(workspace: WorkspaceStore) {
  const app = new Hono();
  const { skills } = workspace;

  /** What to store, or why it cannot be. */
  const read = async (
    c: Context,
    id?: string,
  ): Promise<{ skill: SkillInput } | { error: string }> => {
    const parsed = input.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success)
      return { error: parsed.error.issues[0]?.message ?? 'Invalid skill.' };
    const skill = parsed.data;
    const name = skill.name.toLowerCase();
    if (
      skills
        .list()
        .some((other) => other.id !== id && other.name.toLowerCase() === name)
    )
      return { error: `There is already a skill named “${skill.name}”.` };
    for (const dotId of skill.dotIds) {
      const dot = workspace.dot(dotId);
      if (!dot) return { error: 'Dot not found.' };
      if (dot.agentEndpoint)
        return {
          error: `${dot.name} works through your own agent, which cannot read skills.`,
        };
    }
    return { skill };
  };

  app.get('/skills', (c) => c.json({ skills: skills.list() }));
  app.post('/skills', async (c) => {
    if (skills.list().length >= SKILLS_MAX)
      return c.json(
        { error: `There are already ${SKILLS_MAX} skills. Delete one first.` },
        409,
      );
    const result = await read(c);
    return 'error' in result
      ? c.json(result, 400)
      : c.json(skills.save(result.skill), 201);
  });
  // Only reads the file: the owner sees all of it in the form and saves it there.
  app.post('/skills/from-link', async (c) => {
    const body = z
      .object({ link: z.string().max(2000) })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return c.json({ error: 'Paste a link.' }, 400);
    try {
      return c.json(await skillFromLink(body.data.link));
    } catch (error) {
      if (error instanceof SkillLinkError)
        return c.json({ error: error.message }, 422);
      throw error;
    }
  });
  app.put('/skills/:id', async (c) => {
    const id = c.req.param('id');
    if (!skills.get(id)) return c.json({ error: 'Skill not found.' }, 404);
    const result = await read(c, id);
    return 'error' in result
      ? c.json(result, 400)
      : c.json(skills.save(result.skill, id));
  });
  app.delete('/skills/:id', (c) =>
    skills.delete(c.req.param('id'))
      ? c.json({ deleted: true })
      : c.json({ error: 'Skill not found.' }, 404),
  );
  return app;
}
