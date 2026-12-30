// Several new Dots in one step, with their team and the work they do by themselves: "Set up a team for my
// newsletter". The owner sees one card and unticks what they do not want. The rest is made together or not
// at all, and one Undo takes it away again.
import { z } from 'zod';
import {
  CHANGE_TEAM,
  keptParts,
  type ChangePart,
  type ChangeRow,
  type SetUpStart,
  type TryableRole,
} from '../../shared/managing.js';
import {
  MAX_TEAM_MEMBERS,
  TEAM_DESCRIPTION_MAX,
  TEAM_EMOJI,
  TEAM_NAME_MAX,
  TEAM_ROLE_MAX,
  type Team,
  type TeamMember,
} from '../../shared/teams.js';
import { DOT_COLORS, type Dot } from '../../shared/types.js';
import { readBefore, type Author, type Plan } from '../managing/area.js';
import {
  newRoutineInput,
  type NewRoutine,
  type Routines,
} from '../routines/routines.js';
import type { WorkspaceStore } from '../workspace.js';
import { zodText } from '../zod-text.js';
import {
  dotName,
  newDotFields,
  quoted,
  stays,
  type NewDots,
} from './new-dots.js';
import { powersText } from './without-asking.js';

/** Stands before the ids of what one set-up made, where the change log names what was changed. */
export const SETUP = 'setup:';

export const setUpInput = z
  .object({
    dots: z
      .array(
        z
          .object({
            name: dotName.describe(
              'A new name. That of a Dot that is there puts it in the team; then give only what it `does`.',
            ),
            ...newDotFields,
            does: z
              .string()
              .trim()
              .max(TEAM_ROLE_MAX)
              .optional()
              .describe('Its part in the team.'),
            routine: newRoutineInput
              .optional()
              .describe('Work that a new Dot does by itself.'),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_TEAM_MEMBERS + 1),
    team: z
      .object({
        name: z.string().trim().min(1).max(TEAM_NAME_MAX),
        about: z.string().trim().max(TEAM_DESCRIPTION_MAX).optional(),
        lead: dotName.describe(
          'The name of the Dot that gets a request and puts the results together.',
        ),
      })
      .strict()
      .optional(),
    later: z
      .array(z.string().trim().min(1).max(160))
      .max(5)
      .optional()
      .describe(
        'What only the owner can do afterwards, such as connecting an app. Short lines.',
      ),
  })
  .strict();
type SetUpInput = z.infer<typeof setUpInput>;
type OneDot = SetUpInput['dots'][number];

const TEAM_PART = 'team';
const dotPart = (at: number) => `dot:${at}`;
const routinePart = (at: number) => `routine:${at}`;
const count = (many: number, what: string) =>
  `${many} ${what}${many === 1 ? '' : 's'}`;
const list = (parts: string[]) =>
  parts.length > 1
    ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`
    : (parts[0] ?? '');
/** The rows of a piece as one text. */
const asText = (rows: readonly ChangeRow[]) =>
  rows.map(({ label, after }) => `${label}: ${after}`).join('\n');

/** The words about a team that a Dot wrote, and the look that the next team gets. */
export function newTeam(
  workspace: WorkspaceStore,
  team: Pick<Team, 'name' | 'description' | 'leadDotId'> & {
    members: TeamMember[];
  },
): Team {
  const { teams } = workspace;
  const at = teams.list({ archived: true }).length;
  return teams.create({
    ...team,
    emoji: TEAM_EMOJI[at % TEAM_EMOJI.length]!,
    color: DOT_COLORS[at % DOT_COLORS.length]!,
  });
}

/** A lead hands work out, so it can have its members do what it may not do itself. */
export function strongerNote(
  lead: { name: string; powers: readonly string[] },
  members: readonly { name: string; powers: readonly string[] }[],
): string | undefined {
  const stronger = members.flatMap(({ name, powers }) => {
    const more = powers.filter((power) => !lead.powers.includes(power));
    return more.length ? [`${name} may ${powersText(more)}`] : [];
  });
  return stronger.length
    ? `${lead.name} can give them work, and some may do more than ${lead.name}: ${stronger.join('; ')}.`
    : undefined;
}

export interface SetUpDeps {
  workspace: WorkspaceStore;
  newDots: NewDots;
  routines: Pick<Routines, 'forNewDot' | 'delete'>;
  /** See `NewDots.powers`. */
  powers: (dot: Dot, all?: boolean) => string[];
  stampOf: (targetId: string) => string;
  /** The name under which the change log knows a team. */
  teamTarget: (teamId: string) => string;
  changed: () => void;
}

/** One of the Dots as it was understood: a new one, or one that is there. */
interface Member {
  input: OneDot;
  there?: Dot;
  routine?: NewRoutine;
}

export class SetUp {
  constructor(private deps: SetUpDeps) {}

  plan(args: unknown, by: Author): Plan | { error: string } {
    const parsed = setUpInput.safeParse(args);
    if (!parsed.success) return { error: zodText(parsed.error) };
    const input = parsed.data;
    const { workspace, newDots, changed } = this.deps;
    const asker = workspace.dot(by.dotId)!;
    const members: Member[] = [];
    for (const dot of input.dots) {
      const member = this.member(dot, by);
      if ('error' in member) return member;
      members.push(member);
    }
    const problem = this.problem(input, members);
    if (problem) return { error: problem };

    const fresh = members.filter(({ there }) => !there);
    const parts = this.parts(input, members);
    const common = newDots.standard(asker).map(({ label, after }) => ({
      label:
        label === 'Model'
          ? 'The model of each new Dot'
          : `Each new Dot ${label.charAt(0).toLowerCase()}${label.slice(1)}`,
      after,
    }));
    const routines = fresh.filter(({ routine }) => routine).length;
    const what = list([
      count(fresh.length, 'new Dot'),
      ...(routines ? [count(routines, 'routine')] : []),
    ]);
    const { team } = input;
    const title = team
      ? `the team ${quoted(team.name)} with ${what}`
      : `${what}: ${list(fresh.map(({ input: { name } }) => quoted(name)))}`;
    const note = team && this.stronger(team.lead, members, asker);
    return {
      change: {
        what: `set up ${title}`,
        // The text of every piece, for the log and for places without the card.
        rows: [
          ...parts.map((part) => ({
            label: part.title,
            after: asText(part.rows),
          })),
          ...common,
        ],
        parts,
        common,
        tryable: tryableIn(members),
        ...(input.later?.length ? { later: input.later } : {}),
        ...(note ? { note, stronger: true } : {}),
        undo: true,
      },
      input,
      from: JSON.stringify([
        note,
        members.map(({ there }) => there && this.deps.stampOf(there.id)),
      ]),
      make: () => {
        const { targets, start, made } = this.make(input, members, by);
        changed();
        return {
          targetId: `${SETUP}${targets.join(',')}`,
          text: `Set up ${title}`,
          before: null,
          more: {
            ...(input.later?.length
              ? {
                  note: 'It is done; do not call it again. If the owner asked for more that needs this, go on with it now in this same reply, for example write to a new Dot with message_dot. Then tell the owner in one short sentence that it is set up, and what is left for them to do.',
                  leftForTheOwner: input.later,
                }
              : {}),
            start,
            newDots: made,
          },
        };
      },
    };
  }

  /** The call that is left without the pieces the owner unticked. */
  without(
    args: unknown,
    parts: readonly ChangePart[],
    leftOut: readonly string[],
  ): Record<string, unknown> | { error: string } {
    const input = setUpInput.parse(args);
    const kept = keptParts(parts, leftOut);
    const team = kept.has(TEAM_PART) ? input.team : undefined;
    const dots = input.dots.flatMap(({ routine, ...dot }, at) =>
      kept.has(dotPart(at))
        ? [
            {
              ...dot,
              ...(routine && kept.has(routinePart(at)) ? { routine } : {}),
            },
          ]
        : [],
    );
    // A step for a Dot that is not made is no step.
    const names = new Set(dots.map(({ name }) => name));
    const later = input.later?.filter((step) => {
      const about = input.dots.filter(({ name }) => mentions(step, name));
      return !about.length || about.some((dot) => names.has(dot.name));
    });
    return dots.length
      ? {
          dots,
          ...(team ? { team } : {}),
          ...(later?.length ? { later } : {}),
        }
      : { error: 'Nothing is left of it. Deny it instead.' };
  }

  /** The new Dot that a piece of the card is about. */
  dotIn(args: unknown, id: string): OneDot | undefined {
    const parsed = setUpInput.safeParse(args);
    return parsed.success
      ? parsed.data.dots.find((_, at) => dotPart(at) === id)
      : undefined;
  }

  private member(input: OneDot, by: Author): Member | { error: string } {
    const { workspace, routines } = this.deps;
    const { name, role } = input;
    const there = workspace
      .dots()
      .find((dot) => dot.name.toLowerCase() === name.toLowerCase());
    if (there)
      return role || input.routine || input.temporary || input.sample
        ? {
            error: `There is a Dot named ${quoted(name)} already. Give only its name and what it \`does\` to put it in the team, or choose another name.`,
          }
        : { input, there };
    if (!role)
      return { error: `The new Dot ${quoted(name)} needs a \`role\`.` };
    if (!input.routine) return { input };
    const routine = routines.forNewDot(input.routine, by);
    return 'error' in routine
      ? { error: `The routine of ${quoted(name)}: ${routine.error}` }
      : { input, routine };
  }

  private problem(input: SetUpInput, members: Member[]): string | undefined {
    const { workspace, newDots } = this.deps;
    const names = input.dots.map(({ name }) => name.toLowerCase());
    if (new Set(names).size < names.length)
      return 'Each Dot can be in it once.';
    const there = members.filter((member) => member.there);
    if (there.length === members.length)
      return `There is no new Dot in it. Use ${CHANGE_TEAM} for Dots that are there.`;
    const { team } = input;
    if (!team)
      return there.length
        ? `Without a \`team\` there is nothing to do for ${there[0]!.input.name}, which is there already.`
        : newDots.tooMany(members.length);
    if (!names.includes(team.lead.toLowerCase()))
      return 'The lead has to be one of the `dots`.';
    if (members.length < 2)
      return 'A team needs a lead and at least one more Dot.';
    if (workspace.teams.activeNamed(team.name))
      return `There is a team named ${quoted(team.name)} already.`;
    return newDots.tooMany(members.length - there.length);
  }

  /** The card, piece by piece. */
  private parts({ team }: SetUpInput, members: Member[]): ChangePart[] {
    const leadAt = team ? this.leadAt(team.lead, members) : -1;
    const others = members.flatMap((_, at) => (at === leadAt ? [] : [at]));
    const fresh = members.flatMap(({ there }, at) => (there ? [] : [at]));
    return [
      ...members.flatMap(({ input, there, routine }, at): ChangePart[] => {
        const { name, role = '', temporary, does } = input;
        const part = does ? [{ label: 'In the team', after: does }] : [];
        return [
          there
            ? {
                id: dotPart(at),
                title: `${there.name}, from your Dots`,
                rows: part.length
                  ? part
                  : [
                      {
                        label: 'In the team',
                        after: at === leadAt ? 'It leads' : 'A member',
                      },
                    ],
                needs: [TEAM_PART],
              }
            : {
                id: dotPart(at),
                title: `New Dot ${name}`,
                rows: [
                  { label: 'Role', after: role },
                  ...stays({ temporary }),
                  ...part,
                ],
              },
          ...(routine
            ? [
                {
                  id: routinePart(at),
                  title: `Routine of ${name}`,
                  rows: routine.rows,
                  needs: [dotPart(at)],
                },
              ]
            : []),
        ];
      }),
      ...(team
        ? [
            {
              id: TEAM_PART,
              title: `Team ${team.name}`,
              rows: [
                ...(team.about ? [{ label: 'About', after: team.about }] : []),
                { label: 'Lead', after: nameOf(members[leadAt]!) },
                {
                  label: 'Members',
                  after: others.map((at) => nameOf(members[at]!)).join(', '),
                },
              ],
              needs: [dotPart(leadAt)],
              needsOne: [
                { of: others.map(dotPart), what: 'one more Dot' },
                // Without one it is no set-up any more.
                { of: fresh.map(dotPart), what: 'a new Dot' },
              ],
            },
          ]
        : []),
    ];
  }

  private leadAt = (lead: string, members: Member[]) =>
    members.findIndex(
      ({ input }) => input.name.toLowerCase() === lead.toLowerCase(),
    );

  private stronger(lead: string, members: Member[], asker: Dot) {
    const { newDots, powers } = this.deps;
    const leadAt = this.leadAt(lead, members);
    const [leader, ...others] = [
      members[leadAt]!,
      ...members.filter((_, at) => at !== leadAt),
    ].map((member, at) => ({
      name: nameOf(member),
      powers: member.there
        ? powers(member.there, at === 0)
        : newDots.powers(asker, at === 0),
    }));
    return strongerNote(leader!, others);
  }

  /** Everything, or nothing: what was made before something failed is taken away again. */
  private make(
    input: SetUpInput,
    members: Member[],
    by: Author,
  ): {
    targets: string[];
    start: SetUpStart;
    made: { id: string; name: string }[];
  } {
    const { workspace, newDots, routines, teamTarget } = this.deps;
    const dots: string[] = [];
    const tasks: string[] = [];
    const teams: string[] = [];
    try {
      const ids = members.map(({ input: { name, role, temporary }, there }) => {
        if (there) return there.id;
        const { id } = newDots.make({ name, role: role!, temporary }, by);
        dots.push(id);
        return id;
      });
      members.forEach(({ routine }, at) => {
        if (routine) tasks.push(routine.make(ids[at]!));
      });
      const made = members.flatMap((member, at) =>
        member.there ? [] : [{ id: ids[at]!, name: nameOf(member) }],
      );
      if (!input.team) {
        const first = members.findIndex(({ there }) => !there);
        return {
          targets: dots,
          start: { is: 'dot', id: ids[first]!, name: nameOf(members[first]!) },
          made,
        };
      }
      // The last one, because it is the only piece that cannot be erased.
      const { name, about = '', lead } = input.team;
      const leadAt = this.leadAt(lead, members);
      const team = newTeam(workspace, {
        name,
        description: about,
        leadDotId: ids[leadAt]!,
        members: members
          .map(({ input: { does = '' } }, at) => ({
            dotId: ids[at]!,
            role: does,
          }))
          .filter((_, at) => at !== leadAt)
          .map((member, position) => ({ ...member, position })),
      });
      teams.push(team.id);
      workspace.teams.setWroteAfter(team.id, readBefore(workspace, by));
      return {
        targets: [...dots, teamTarget(team.id)],
        start: { is: 'team', id: team.id, name },
        made,
      };
    } catch (error) {
      each(teams, (id) => workspace.teams.archive(id));
      each(tasks, (id) => routines.delete(id));
      each(dots, (id) => workspace.eraseDot(id));
      throw new Error(
        'It could not be set up, and nothing of it was made. Tell the owner.',
        { cause: error },
      );
    }
  }
}

const nameOf = ({ input, there }: Member) => there?.name ?? input.name;
/** True when a name stands in a text as a word of its own. */
const mentions = (text: string, name: string) =>
  ` ${text.toLowerCase()} `
    .split(name.toLowerCase())
    .some(
      (before, at, all) =>
        at < all.length - 1 &&
        !/[\p{L}\p{N}]$/u.test(before) &&
        !/^[\p{L}\p{N}]/u.test(all[at + 1]!),
    );
/** Tries every step, also when one of them fails. */
const each = <T>(items: readonly T[], step: (item: T) => void) => {
  for (const item of items)
    try {
      step(item);
    } catch (error) {
      console.error(
        'A part of a set-up that failed is still there:',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
};

const tryableIn = (members: readonly Member[]): TryableRole[] =>
  members.flatMap(({ input: { name, sample = '' }, there }, at) =>
    there ? [] : [{ id: dotPart(at), name, job: sample }],
  );
