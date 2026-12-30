// Skills: how certain jobs are done, written down once and turned on for the Dots that need it. A skill is
// only text. It gives a Dot no tools and no permissions.
import type { OutsideSource } from './outside-text.js';

export const SKILL_NAME_MAX = 64;
export const SKILL_DESCRIPTION_MAX = 1024;
export const SKILL_TEXT_MAX = 20_000;
export const SKILLS_MAX = 100;

export interface Skill {
  id: string;
  name: string;
  /** When to use it. A Dot sees this and the name in every turn, and the text once it asks for it. */
  description: string;
  text: string;
  /** Somebody else wrote it, so it counts as text from outside. */
  fromOthers: boolean;
  /** The Dots it is turned on for. */
  dotIds: string[];
  updatedAt: number;
}

export type SkillInput = Omit<Skill, 'id' | 'updatedAt'>;

/** A skill that a Dot wrote down from a conversation. Nothing is stored before the owner saves it. */
export interface SkillDraft {
  skill: SkillInput;
  /** Who else wrote some of what is in that conversation. */
  outside: OutsideSource[];
  /** The conversation is long, so parts of it were left out. */
  shortened: boolean;
}

/** They join letters or emoji, or choose the picture form of a sign. */
const VISIBLE_EFFECT = new Set([0x200c, 0x200d, 0xfe0e, 0xfe0f]);

/** Without the signs that a person cannot see but a model reads: words can be hidden in them. */
export const withoutHidden = (text: string): string =>
  text.replace(/\p{Default_Ignorable_Code_Point}/gu, (sign) =>
    VISIBLE_EFFECT.has(sign.codePointAt(0)!) ? sign : '',
  );

const FRONTMATTER = /^---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/;

/** One text field of the YAML at the top of the file, on one line. */
function field(head: string, key: string): string {
  const lines = head.split('\n');
  const start = lines.findIndex((line) => line.startsWith(`${key}:`));
  if (start < 0) return '';
  const next = lines.findIndex(
    (line, index) => index > start && /^[^\s#]/.test(line),
  );
  const value = lines
    .slice(start, next < 0 ? undefined : next)
    .join('\n')
    .slice(key.length + 1)
    .trim();
  const joined = value
    // "|" and ">" say that the text begins on the next line.
    .replace(/^[|>][+-]?\d?[ \t]*\n/, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^".*"$/.test(joined))
    try {
      return String(JSON.parse(joined));
    } catch {
      return joined.slice(1, -1);
    }
  if (/^'.*'$/.test(joined)) return joined.slice(1, -1).replaceAll("''", "'");
  return joined;
}

/** A SKILL.md file as other tools write it: name and description at the top, then the instructions. */
export function readSkillFile(
  file: string,
): Pick<Skill, 'name' | 'description' | 'text'> {
  const clean = withoutHidden(file).replace(/\r\n?/g, '\n');
  const match = FRONTMATTER.exec(clean);
  const head = match?.[1] ?? '';
  const text = clean.slice(match?.[0].length ?? 0).trim();
  return {
    name: field(head, 'name') || (/^#\s+(.+)$/m.exec(text)?.[1]?.trim() ?? ''),
    description: field(head, 'description'),
    text,
  };
}
