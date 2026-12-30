import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import type { Skill, SkillInput } from '../../shared/skills.js';
import { NOT_DELETED } from '../dots/not-deleted.js';
import type { OutsideTextStore } from '../outside-text/store.js';

/** The skills of the owner, and the Dots each one is turned on for. */
export class SkillStore {
  constructor(
    private db: DatabaseSync,
    private outsideText: Pick<OutsideTextStore, 'forget'>,
  ) {
    db.exec(`CREATE TABLE IF NOT EXISTS skills(id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL,
      text TEXT NOT NULL, fromOthers INTEGER NOT NULL, updatedAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS dot_skills(dotId TEXT NOT NULL, skillId TEXT NOT NULL,
      PRIMARY KEY(dotId, skillId)) WITHOUT ROWID;`);
  }

  list(): Skill[] {
    const dots = this.db.prepare(
      'SELECT dotId FROM dot_skills WHERE skillId=? ORDER BY dotId',
    );
    return this.db
      .prepare('SELECT * FROM skills ORDER BY name COLLATE NOCASE')
      .all()
      .map((row) => ({
        id: String(row.id),
        name: String(row.name),
        description: String(row.description),
        text: String(row.text),
        fromOthers: !!row.fromOthers,
        dotIds: dots.all(row.id!).map(({ dotId }) => String(dotId)),
        updatedAt: Number(row.updatedAt),
      }));
  }

  /** What is turned on for a Dot. */
  forDot(dotId: string): Skill[] {
    return this.list().filter(({ dotIds }) => dotIds.includes(dotId));
  }

  get(id: string): Skill | undefined {
    return this.list().find((skill) => skill.id === id);
  }

  /** Stores a new skill, or a changed one under its id. */
  save(input: SkillInput, id: string = randomUUID()): Skill {
    const before = this.get(id);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db
        .prepare(
          `INSERT INTO skills VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT DO UPDATE SET name=excluded.name,
           description=excluded.description, text=excluded.text, fromOthers=excluded.fromOthers,
           updatedAt=excluded.updatedAt`,
        )
        .run(
          id,
          input.name,
          input.description,
          input.text,
          +input.fromOthers,
          Date.now(),
        );
      // A deleted Dot keeps the skill for when it comes back.
      this.db
        .prepare(
          `DELETE FROM dot_skills WHERE skillId=? AND dotId ${NOT_DELETED}`,
        )
        .run(id);
      const turnOn = this.db.prepare('INSERT INTO dot_skills VALUES (?, ?)');
      for (const dotId of new Set(input.dotIds)) turnOn.run(dotId, id);
      // Trust was given to the words the owner read then.
      if (
        before &&
        (before.name !== input.name ||
          before.description !== input.description ||
          before.text !== input.text)
      )
        this.distrust(before);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.get(id)!;
  }

  /** False when there is no such skill. */
  delete(id: string): boolean {
    const skill = this.get(id);
    if (!skill) return false;
    this.db.prepare('DELETE FROM dot_skills WHERE skillId=?').run(id);
    this.db.prepare('DELETE FROM skills WHERE id=?').run(id);
    this.distrust(skill);
    return true;
  }

  private distrust({ name }: Skill) {
    this.outsideText.forget({ kind: 'skill', name });
  }
}
