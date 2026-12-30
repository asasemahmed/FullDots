// A skill that somebody shares on GitHub: gets its SKILL.md, for the owner to read before it is saved.
import {
  readSkillFile,
  SKILL_TEXT_MAX,
  type Skill,
} from '../../shared/skills.js';
import { readLimitedBytes } from '../web-search.js';

/** What to tell the owner about a link that did not work. */
export class SkillLinkError extends Error {}

const TIMEOUT_MS = 15_000;

/** Where GitHub keeps the file a link points at. Nothing but GitHub is ever asked. */
export function skillFileUrl(link: string): string {
  const wrong = new SkillLinkError(
    'Paste the link of a folder with a SKILL.md, or of a Markdown file, on github.com.',
  );
  let url: URL;
  try {
    url = new URL(link.trim());
  } catch {
    throw wrong;
  }
  const parts = url.pathname.split('/').filter(Boolean);
  const [owner, repo] = parts;
  if (url.protocol !== 'https:' || url.port || !owner || !repo) throw wrong;
  let branch: string | undefined;
  let path: string[];
  if (url.hostname === 'raw.githubusercontent.com')
    [branch, ...path] = parts.slice(2);
  else if (['github.com', 'www.github.com'].includes(url.hostname)) {
    // shortcut: a branch with a slash in its name is not understood; ask the GitHub API when that matters.
    const [kind, ref, ...rest] = parts.slice(2);
    if (kind && !['tree', 'blob', 'raw'].includes(kind)) throw wrong;
    branch = ref ?? 'HEAD';
    path = kind === 'blob' || kind === 'raw' ? rest : [...rest, 'SKILL.md'];
  } else throw wrong;
  if (!branch || !/\.(md|markdown|txt)$/i.test(path.at(-1) ?? '')) throw wrong;
  const name = repo.replace(/\.git$/, '');
  return `https://raw.githubusercontent.com/${[owner, name, branch, ...path].join('/')}`;
}

export async function skillFromLink(
  link: string,
): Promise<Pick<Skill, 'name' | 'description' | 'text'>> {
  const url = skillFileUrl(link);
  let text: string;
  try {
    const response = await fetch(url, {
      redirect: 'error',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new SkillLinkError(
        response.status === 404
          ? 'There is no such file. Open the skill on GitHub and copy its address; a private repository does not work.'
          : `GitHub answered with status ${response.status}. Try again later.`,
      );
    }
    text = new TextDecoder().decode(await readLimitedBytes(response, 'GitHub'));
  } catch (error) {
    if (error instanceof SkillLinkError) throw error;
    throw new SkillLinkError('GitHub could not be reached. Try again later.');
  }
  const skill = readSkillFile(text);
  if (!skill.text) throw new SkillLinkError('This file has no instructions.');
  if (skill.text.length > SKILL_TEXT_MAX)
    throw new SkillLinkError(
      `Instructions are at most ${SKILL_TEXT_MAX.toLocaleString('en')} characters, and this file has more.`,
    );
  return skill;
}
