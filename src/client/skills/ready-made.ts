// Skills that come with FullDots: every Markdown file in ready-made/ is one. They are only a start. Nothing is
// stored or turned on before the owner has read the text and saved it.
import { readSkillFile, type SkillInput } from '../../shared/skills';

const files = import.meta.glob<string>('./ready-made/*.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

export const READY_MADE: readonly SkillInput[] = Object.values(files)
  .map((file) => ({ ...readSkillFile(file), fromOthers: false, dotIds: [] }))
  .sort((a, b) => a.name.localeCompare(b.name));
