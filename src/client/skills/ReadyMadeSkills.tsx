import { READY_MADE } from './ready-made';
import type { SkillInput } from '../../shared/skills';

/** Skills that come with FullDots, without the ones the owner has already. */
export function ReadyMadeSkills({
  taken,
  onOpen,
}: {
  /** Names of the skills there are. */
  taken: readonly string[];
  onOpen: (skill: SkillInput) => void;
}) {
  const names = new Set(taken.map((name) => name.toLowerCase()));
  const skills = READY_MADE.filter(
    ({ name }) => !names.has(name.toLowerCase()),
  );
  if (!skills.length) return null;
  return (
    <section className="skill-ready" aria-labelledby="skill-ready-title">
      <h4 id="skill-ready-title">Ready-made</h4>
      <p>Open one, change what you do differently, and save it.</p>
      <ul className="pr-list">
        {skills.map((skill) => (
          <li className="pr-row" key={skill.name}>
            <div className="pr-row-main">
              <span className="pr-row-title">{skill.name}</span>
              <span className="pr-body">{skill.description}</span>
            </div>
            <button
              type="button"
              className="skill-open"
              aria-label={`Open ${skill.name}`}
              onClick={() => onOpen(skill)}
            >
              Open
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
