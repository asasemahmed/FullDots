// A new Dot that another Dot asks for: what it starts with, what the owner reads about that, and how it is
// made. It never starts with more than the Dot that asks has: that one could have it do what it may not do
// itself.
import { z } from 'zod';
import { DOT_INSTRUCTIONS_MAX, DOT_NAME_MAX } from '../../shared/dot-draft.js';
import type { ChangeRow } from '../../shared/managing.js';
import type { DotRules } from '../../shared/rules.js';
import {
  TEMPORARY_DAYS_MAX,
  TEMPORARY_TOKENS_MAX,
  TEMPORARY_TOKENS_MIN,
  stayText,
  type Stay,
} from '../../shared/temporary-dots.js';
import type { Dot } from '../../shared/types.js';
import { readBefore, type Author } from '../managing/area.js';
import type { WorkspaceStore } from '../workspace.js';
import { powersText, withoutAsking } from './without-asking.js';

/** Dots that Dots can make in a day, all together. */
export const NEW_DOTS_MAX = 5;
const DAY_MS = 86_400_000;
export const TRY_MAX = 1000;

export const dotName = z.string().trim().min(1).max(DOT_NAME_MAX);
/** What a new Dot can be given, the same in every tool that makes one. */
export const newDotFields = {
  role: z
    .string()
    .trim()
    .min(3)
    .max(DOT_INSTRUCTIONS_MAX)
    .optional()
    .describe(
      'Its role instructions, written to it ("You ..."): what it does, how, and what it leaves alone. The whole text; it replaces the one before.',
    ),
  sample: z
    .string()
    .trim()
    .max(TRY_MAX)
    .optional()
    .describe(
      'With a role: one small job for it, which the owner can try the role on before they agree.',
    ),
  temporary: z
    .object({
      days: z.number().int().min(1).max(TEMPORARY_DAYS_MAX),
      tokens: z
        .number()
        .int()
        .min(TEMPORARY_TOKENS_MIN)
        .max(TEMPORARY_TOKENS_MAX)
        .describe('In all. One web search with an answer takes about 20000.'),
    })
    .strict()
    .optional()
    .describe('For a new Dot that is needed for one job only.'),
};
export interface NewDot {
  name: string;
  role: string;
  temporary?: Stay;
}

export class NewDots {
  constructor(private workspace: WorkspaceStore) {}

  /** Why there cannot be so many more today; undefined when there can. */
  tooMany(more: number): string | undefined {
    const today = this.workspace.madeByDots(Date.now() - DAY_MS);
    return today + more > NEW_DOTS_MAX
      ? `Dots can make ${NEW_DOTS_MAX} new Dots a day, and ${today ? `${today} of them are made` : 'this is more'}. The owner can make more.`
      : undefined;
  }

  private mode = (asker: Dot) =>
    asker.approvalMode === 'writes' ? 'writes' : 'sensitive';

  /** What the Dot that asks has to ask about or never does, and what it may use up in a day. */
  private limits({ id }: Dot) {
    const { rules, usage } = this.workspace;
    return {
      // What it may do without asking is its own.
      rules: Object.fromEntries(
        Object.entries(rules.get(id)).filter(
          ([, rule]) => rule === 'ask' || rule === 'never',
        ),
      ) as Partial<DotRules>,
      budget: usage.budget(id),
    };
  }

  /**
   * What it may do, in the words that stand for the same in other Dots. To compare another Dot with it,
   * `all` adds what its approval mode never asks about.
   */
  powers = (asker: Dot, all = false): string[] => [
    ...(all
      ? withoutAsking(this.mode(asker), this.limits(asker).rules).byMode
      : []),
    ...(asker.researchAllowed ? ['search the web'] : []),
    ...(asker.memoryAllowed ? ['use your saved memories'] : []),
    `use the Space ${this.workspace.space(asker.spaceId)?.name ?? ''}`,
  ];

  /** What the owner reads before it is made. */
  rows(dot: NewDot, asker: Dot): ChangeRow[] {
    return [
      { label: 'Name', after: dot.name },
      { label: 'Role', after: dot.role },
      ...this.standard(asker),
      ...stays(dot),
    ];
  }

  /** What every new Dot starts with. */
  standard(asker: Dot): ChangeRow[] {
    const { rules, budget } = this.limits(asker);
    const same = [
      ...(Object.keys(rules).length ? ['rules'] : []),
      ...(budget === null ? [] : ['daily budget']),
    ];
    return [
      { label: 'May', after: capital(powersText(this.powers(asker))) },
      {
        label: 'Asks you',
        after:
          this.mode(asker) === 'writes'
            ? 'Before it changes anything'
            : 'Before it does anything sensitive',
      },
      ...(same.length
        ? [
            {
              label: 'Keeps to',
              after: `The same ${same.join(' and ')} as ${asker.name}`,
            },
          ]
        : []),
    ];
  }

  make({ name, role, temporary }: NewDot, by: Author): Dot {
    const { workspace } = this;
    const asker = workspace.dot(by.dotId)!;
    const dot = workspace.createDot(
      asker.spaceId,
      name,
      role,
      asker.researchAllowed,
      asker.memoryAllowed,
      [asker.spaceId],
      null,
      this.mode(asker),
    );
    try {
      const { rules, budget } = this.limits(asker);
      workspace.rules.set(dot.id, rules);
      workspace.usage.setBudget(dot.id, budget);
      workspace.setCreatedBy(dot.id, by.dotId);
      workspace.setRoleAuthor(dot.id, this.author(by));
      if (temporary) workspace.temporary.add(dot.id, temporary);
    } catch (error) {
      // Never one that looks like the owner's own, or that has lost its end.
      workspace.eraseDot(dot.id);
      throw error;
    }
    return dot;
  }

  /** The role it writes now is not the owner's text. */
  author = (by: Author) => ({
    roleBy: by.dotId,
    wroteAfter: readBefore(this.workspace, by),
  });
}

export const stays = ({ temporary }: Pick<NewDot, 'temporary'>): ChangeRow[] =>
  temporary ? [{ label: 'Stays', after: stayText(temporary) }] : [];
export const capital = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);
export const quoted = (name: string) => `“${name}”`;
