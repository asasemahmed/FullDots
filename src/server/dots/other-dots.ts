// The Dots and teams of the owner as something a Dot may change: make a Dot, give it another role, pause it,
// delete it, and put Dots in teams. What a Dot is allowed to do stays with the owner: no change here gives a
// Dot a connector, a Space, a computer or a freer approval mode.
import { defineTool } from '@copilotkit/runtime/v2';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { belongingsText, goesAt } from '../../shared/deleted-dots.js';
import { DOT_INSTRUCTIONS_MAX, DOT_NAME_MAX } from '../../shared/dot-draft.js';
import {
  CHANGE_DOT,
  CHANGE_TEAM,
  LIST_DOTS,
  type ChangeRow,
} from '../../shared/managing.js';
import type { OutsideSource } from '../../shared/outside-text.js';
import {
  MAX_TEAM_MEMBERS,
  TEAM_DESCRIPTION_MAX,
  TEAM_EMOJI,
  TEAM_NAME_MAX,
  TEAM_ROLE_MAX,
  type Team,
} from '../../shared/teams.js';
import { DOT_COLORS, type Dot } from '../../shared/types.js';
import {
  GONE,
  UndoError,
  clip,
  readBefore,
  type Area,
  type Author,
  type Made,
  type Plan,
} from '../managing/area.js';
import { teamProblem } from '../teams/named-team-routes.js';
import { distinctSources } from '../outside-text/store.js';
import type { WorkspaceStore } from '../workspace.js';
import { zodText } from '../zod-text.js';
import { DotDeletingError, type DotDeleting } from './deleting.js';

/** Dots that Dots can make in a day, all together. */
export const NEW_DOTS_MAX = 5;
const DAY_MS = 86_400_000;
const LISTED_ROLE_MAX = 300;
/** Stands before the id of a team where the change log names what was changed. */
const TEAM = 'team:';

const id = z.string().min(1).max(100);
const changeDotInput = z
  .object({
    action: z.enum(['create', 'change', 'pause', 'resume', 'delete']),
    id: id.optional().describe(`From ${LIST_DOTS}. Not for create.`),
    name: z.string().trim().min(1).max(DOT_NAME_MAX).optional(),
    role: z
      .string()
      .trim()
      .min(3)
      .max(DOT_INSTRUCTIONS_MAX)
      .optional()
      .describe(
        'Its role instructions, written to it ("You ..."): what it does, how, and what it leaves alone. The whole text; it replaces the one before.',
      ),
  })
  .strict();
const changeTeamInput = z
  .object({
    action: z.enum(['create', 'change', 'archive']),
    id: id.optional().describe(`From ${LIST_DOTS}. Not for create.`),
    name: z.string().trim().min(1).max(TEAM_NAME_MAX).optional(),
    about: z.string().trim().max(TEAM_DESCRIPTION_MAX).optional(),
    lead: id
      .optional()
      .describe(
        'The id of the Dot that gets a request, hands the parts out and puts the results together.',
      ),
    members: z
      .array(
        z
          .object({
            id,
            does: z.string().trim().max(TEAM_ROLE_MAX).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(MAX_TEAM_MEMBERS)
      .optional()
      .describe('All members besides the lead. It replaces the list before.'),
  })
  .strict();
type DotInput = z.infer<typeof changeDotInput>;
type TeamInput = z.infer<typeof changeTeamInput>;

/** A Dot or a team as it was: what Undo puts back. */
type DotBefore = Pick<
  Dot,
  'name' | 'instructions' | 'roleBy' | 'wroteAfter'
> & {
  paused: boolean;
};
type TeamBefore = Pick<
  Team,
  'name' | 'description' | 'leadDotId' | 'reviewerDotId' | 'members'
> & { wroteAfter?: OutsideSource[] };
const isTeam = (before: DotBefore | TeamBefore): before is TeamBefore =>
  'leadDotId' in before;

export interface OtherDotsDeps {
  workspace: WorkspaceStore;
  deleting: () => DotDeleting;
  /** The connectors a Dot may use, and whether it may change things there. */
  connectors: (dotId: string) => { name: string; writes: boolean }[];
  pause: (dotId: string, paused: boolean) => void;
  /** The lists on the screen are no longer right. */
  changed: () => void;
}

const quoted = (name: string) => `“${name}”`;
const stamp = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

export class OtherDots implements Area {
  readonly id = 'dots';
  readonly prompt = `the owner's other Dots and their teams (${LIST_DOTS}, ${CHANGE_DOT}, ${CHANGE_TEAM}); a Dot you make starts with standard settings, and only the owner gives it apps, Spaces or a computer`;
  readonly changeTools = [
    {
      name: CHANGE_DOT,
      description:
        'Create, change, pause, resume or delete a Dot: an AI coworker with a name and a role. The owner sees the change and decides. For a change give only what becomes different.',
      parameters: changeDotInput,
    },
    {
      name: CHANGE_TEAM,
      description:
        'Put Dots together as a team with a lead, change a team, or archive it. The owner sees the change and decides. Create the Dots first.',
      parameters: changeTeamInput,
    },
  ];

  constructor(private deps: OtherDotsDeps) {}

  readTools({ dotId, threadId }: Author, check: () => void) {
    return [
      defineTool({
        name: LIST_DOTS,
        description:
          'The Dots and teams of the owner, with their ids. A long role is cut; give the id of a Dot to get all of it.',
        parameters: z.object({ id: id.optional() }).strict(),
        execute: async ({ id: one }) => {
          check();
          const { workspace } = this.deps;
          const dots = workspace.dots().filter((dot) => !one || dot.id === one);
          // What a Dot wrote here can hold what that one had read.
          workspace.outsideText.wasRead(threadId, [
            ...dots.flatMap(({ wroteAfter }) => wroteAfter ?? []),
            ...(one
              ? []
              : workspace.teams
                  .list()
                  .flatMap((team) => workspace.teams.wroteAfter(team.id))),
          ]);
          return {
            dots: dots.map((dot) => ({
              id: dot.id,
              name: dot.name,
              ...(dot.id === dotId ? { you: true } : {}),
              role: one
                ? dot.instructions
                : clip(dot.instructions, LISTED_ROLE_MAX),
              state: dot.paused ? 'paused' : 'on',
              mayAlso: this.powers(dot),
            })),
            ...(one
              ? {}
              : {
                  teams: workspace.teams.list().map((team) => ({
                    id: team.id,
                    name: team.name,
                    about: team.description,
                    lead: this.nameOf(team.leadDotId),
                    members: team.members.map((member) => ({
                      id: member.dotId,
                      name: this.nameOf(member.dotId),
                      does: member.role,
                    })),
                  })),
                }),
          };
        },
      }),
    ];
  }

  plan(
    tool: string,
    args: Record<string, unknown>,
    by: Author,
  ): Plan | { error: string } {
    const plan = this.planned(tool, args, by);
    // An approval counts only while the card would still say the same.
    return 'error' in plan
      ? plan
      : { ...plan, from: stamp([plan.from, plan.change.rows]) };
  }

  private planned(
    tool: string,
    args: Record<string, unknown>,
    by: Author,
  ): Plan | { error: string } {
    if (tool === CHANGE_TEAM) {
      const parsed = changeTeamInput.safeParse(args);
      return parsed.success
        ? this.planTeam(parsed.data, by)
        : { error: zodText(parsed.error) };
    }
    const parsed = changeDotInput.safeParse(args);
    if (!parsed.success) return { error: zodText(parsed.error) };
    const input = parsed.data;
    if (input.action === 'create') return this.create(input, by);
    const dot = input.id && this.deps.workspace.dot(input.id);
    if (!dot)
      return {
        error: input.id
          ? `No Dot has this id. Look with ${LIST_DOTS}.`
          : `Give the id of the Dot, from ${LIST_DOTS}.`,
      };
    if (input.action === 'change') return this.change(dot, input, by);
    if (dot.id === by.dotId)
      return {
        error: `You cannot ${input.action} yourself. The owner does that in the menu of your name.`,
      };
    return input.action === 'delete'
      ? this.remove(dot, input)
      : this.pause(dot, input, input.action === 'pause');
  }

  // ---- Dots ---------------------------------------------------------------------------------

  private create(input: DotInput, by: Author): Plan | { error: string } {
    const { workspace } = this.deps;
    const { name, role } = input;
    if (!name || !role) return { error: 'A new Dot needs `name` and `role`.' };
    const taken = this.nameTaken(name);
    if (taken) return { error: taken };
    if (workspace.madeByDots(Date.now() - DAY_MS) >= NEW_DOTS_MAX)
      return {
        error: `Dots can make ${NEW_DOTS_MAX} new Dots a day, and that is reached. The owner can make more.`,
      };
    // Never more than the Dot that asks: it could have the new one do what it may not do itself.
    const asker = workspace.dot(by.dotId)!;
    const mode = asker.approvalMode === 'writes' ? 'writes' : 'sensitive';
    const space = workspace.space(asker.spaceId)?.name ?? '';
    return {
      change: {
        what: `create the Dot ${quoted(name)}`,
        rows: [
          { label: 'Name', after: name },
          { label: 'Role', after: role },
          {
            label: 'May',
            after: capital(
              [
                ...(asker.researchAllowed ? ['search the web'] : []),
                ...(asker.memoryAllowed ? ['use your saved memories'] : []),
                `use the Space ${space}`,
              ].join(', '),
            ),
          },
          {
            label: 'Asks you',
            after:
              mode === 'writes'
                ? 'Before it changes anything'
                : 'Before it does anything sensitive',
          },
        ],
        note: 'You can give it more in its settings.',
        undo: true,
      },
      input,
      from: 'nothing',
      make: () => {
        const dot = workspace.createDot(
          asker.spaceId,
          name,
          role,
          asker.researchAllowed,
          asker.memoryAllowed,
          [asker.spaceId],
          null,
          mode,
        );
        workspace.setCreatedBy(dot.id, by.dotId);
        workspace.setRoleAuthor(dot.id, this.author(by));
        this.deps.changed();
        return {
          targetId: dot.id,
          text: `Created the Dot ${quoted(name)}`,
          before: null,
        };
      },
    };
  }

  private change(
    dot: Dot,
    input: DotInput,
    by: Author,
  ): Plan | { error: string } {
    const { workspace } = this.deps;
    const { name = dot.name, role = dot.instructions } = input;
    if (name === dot.name && role === dot.instructions)
      return { error: 'That is how the Dot is already.' };
    const taken = name !== dot.name && this.nameTaken(name, dot.id);
    if (taken) return { error: taken };
    const more = this.morePowers(dot, by);
    return {
      change: {
        what:
          dot.id === by.dotId
            ? 'change its own role or name'
            : `change the Dot ${quoted(dot.name)}`,
        rows: [
          { label: 'Name', before: dot.name, after: name },
          { label: 'Role', before: dot.instructions, after: role },
          same('May', capital(this.powers(dot).join(', '))),
        ],
        ...(more.length
          ? {
              note: `${dot.name} may do more than ${this.nameOf(by.dotId)}, who asks for this: ${more.join(', ')}. Read the new role with that in mind.`,
            }
          : {}),
        undo: true,
      },
      input,
      from: this.stampOf(dot.id),
      make: (): Made => {
        const before = this.dotAsItIs(dot.id);
        workspace.updateDot(dot.id, {
          ...pickSaved(dot),
          name,
          instructions: role,
        });
        if (role !== dot.instructions)
          workspace.setRoleAuthor(dot.id, this.author(by));
        this.deps.changed();
        return {
          targetId: dot.id,
          text: `Changed the Dot ${quoted(name)}`,
          before,
        };
      },
    };
  }

  private pause(
    dot: Dot,
    input: DotInput,
    paused: boolean,
  ): Plan | { error: string } {
    if (!!dot.paused === paused)
      return { error: paused ? 'It is paused already.' : 'It is on already.' };
    return {
      change: {
        what: `${paused ? 'pause' : 'resume'} the Dot ${quoted(dot.name)}`,
        rows: this.dotRows(dot),
        note: paused
          ? 'It stops what it is doing, and its routines wait until it is resumed.'
          : 'Its routines go on, and what came due in the meantime runs once.',
        undo: true,
      },
      input,
      from: this.stampOf(dot.id),
      make: () => {
        const before = this.dotAsItIs(dot.id);
        this.deps.pause(dot.id, paused);
        this.deps.changed();
        return {
          targetId: dot.id,
          text: `${paused ? 'Paused' : 'Resumed'} the Dot ${quoted(dot.name)}`,
          before,
        };
      },
    };
  }

  private remove(dot: Dot, input: DotInput): Plan | { error: string } {
    const deleting = this.deps.deleting();
    const problem = deleting.problem(dot.id);
    if (problem) return { error: problem };
    const had = deleting.belongings(dot.id);
    const along = belongingsText(had);
    return {
      change: {
        what: `delete the Dot ${quoted(dot.name)}`,
        rows: [
          ...this.dotRows(dot),
          ...(along ? [{ label: 'Goes with it', before: along }] : []),
          ...(had.leads.length
            ? [
                {
                  label: 'Archived teams',
                  before: had.leads.join(', '),
                },
              ]
            : []),
          ...(had.channels.length
            ? [
                {
                  label: 'No longer answers in',
                  before: had.channels.join(', '),
                },
              ]
            : []),
        ].map(({ label, before }) => ({ label, before: before ?? '' })),
        note: `${had.working ? 'It is working now, and that stops. ' : ''}You can bring it back until ${dayText(goesAt(Date.now()))}, in Settings under Deleted Dots. Then it goes for good. Its pages stay.`,
        undo: true,
      },
      input,
      from: this.stampOf(dot.id),
      make: () => {
        const before = this.dotAsItIs(dot.id);
        deleting.delete(dot.id);
        return {
          targetId: dot.id,
          text: `Deleted the Dot ${quoted(dot.name)}`,
          before,
        };
      },
    };
  }

  /** What a Dot may do and see, the strongest first. */
  private powers(dot: Dot): string[] {
    const { workspace, connectors } = this.deps;
    const apps = connectors(dot.id);
    return [
      ...(dot.approvalMode === 'off' ? ['act without asking you'] : []),
      ...(workspace.computers.permissions(dot.id).enabled
        ? ['use its own computer']
        : []),
      ...apps
        .filter(({ writes }) => writes)
        .map(({ name }) => `change things in ${name}`),
      ...(dot.composioAllowed ? ['use your connected apps'] : []),
      ...(dot.manages?.length ? ['change FullDots after you agree'] : []),
      ...(dot.agentEndpoint ? ['run on your own agent'] : []),
      ...apps
        .filter(({ writes }) => !writes)
        .map(({ name }) => `read in ${name}`),
      ...(dot.researchAllowed ? ['search the web'] : []),
      ...(dot.memoryAllowed ? ['use your saved memories'] : []),
      ...(dot.historySearch ? ['search its past chats'] : []),
      ...workspace
        .spaces()
        .filter(({ id }) => dot.spaceIds.includes(id))
        .map(({ name }) => `use the Space ${name}`),
    ];
  }

  private morePowers(dot: Dot, by: Author): string[] {
    const own = this.powers(this.deps.workspace.dot(by.dotId)!);
    return this.powers(dot).filter((power) => !own.includes(power));
  }

  /** The role it writes now is not the owner's text. */
  private author = (by: Author) => ({
    roleBy: by.dotId,
    wroteAfter: readBefore(this.deps.workspace, by),
  });

  private nameTaken(name: string, except?: string): string | undefined {
    return this.deps.workspace
      .dots()
      .some(
        (dot) =>
          dot.id !== except && dot.name.toLowerCase() === name.toLowerCase(),
      )
      ? `There is a Dot named ${quoted(name)} already. Choose another name, or change that Dot.`
      : undefined;
  }

  private dotRows = (dot: Dot): ChangeRow[] => [
    same('Name', dot.name),
    same('Role', dot.instructions),
    same('May', capital(this.powers(dot).join(', '))),
  ];
  private nameOf = (dotId: string) =>
    this.deps.workspace.dot(dotId)?.name ?? 'A Dot';
  private dotAsItIs(dotId: string): DotBefore {
    const { name, instructions, roleBy, wroteAfter, paused } =
      this.deps.workspace.dot(dotId)!;
    return { name, instructions, roleBy, wroteAfter, paused: !!paused };
  }

  // ---- Teams --------------------------------------------------------------------------------

  private planTeam(input: TeamInput, by: Author): Plan | { error: string } {
    const { workspace } = this.deps;
    const { teams } = workspace;
    const found = input.id ? teams.get(input.id) : undefined;
    const team = found?.archivedAt ? undefined : found;
    if (input.action !== 'create' && !team)
      return {
        error: input.id
          ? `No team has this id. Look with ${LIST_DOTS}.`
          : `Give the id of the team, from ${LIST_DOTS}.`,
      };
    if (team && input.action === 'archive')
      return {
        change: {
          what: `archive the team ${quoted(team.name)}`,
          rows: this.teamRows(team, undefined),
          note: 'Its Dots and chats stay.',
          undo: true,
        },
        input,
        from: this.stampOf(TEAM + team.id),
        make: () => {
          const before = this.teamBefore(team);
          teams.archive(team.id);
          this.deps.changed();
          return {
            targetId: TEAM + team.id,
            text: `Archived the team ${quoted(team.name)}`,
            before,
          };
        },
      };
    const { name = team?.name, lead = team?.leadDotId } = input;
    const members =
      input.members?.map(({ id: dotId, does = '' }, position) => ({
        dotId,
        role: does,
        position,
      })) ?? team?.members;
    if (!name || !lead || !members?.length)
      return { error: 'A new team needs `name`, `lead` and `members`.' };
    const next: TeamBefore = {
      name,
      description: input.about ?? team?.description ?? '',
      leadDotId: lead,
      reviewerDotId: team?.reviewerDotId ?? null,
      members,
    };
    const other = teams.activeNamed(name);
    const problem =
      other && other.id !== team?.id
        ? `There is a team named ${quoted(name)} already.`
        : (teamProblem(workspace, lead, members, next.reviewerDotId) ??
          this.spaceProblem(team, [
            lead,
            ...members.map(({ dotId }) => dotId),
          ]));
    if (problem) return { error: problem };
    if (team && stamp(teamAsItIs(team)) === stamp(next))
      return { error: 'That is how the team is already.' };
    // The lead hands work out, so it can have its members do what it may not do itself.
    const leader = workspace.dot(lead)!;
    const stronger = members.flatMap(({ dotId }) => {
      const dot = workspace.dot(dotId)!;
      const more = this.morePowers(dot, { ...by, dotId: lead });
      return more.length ? [`${dot.name} may ${more.join(', ')}`] : [];
    });
    const note = stronger.length
      ? `${leader.name} can give them work, and some may do more than ${leader.name}: ${stronger.join('; ')}.`
      : undefined;
    return {
      change: {
        what: `${team ? 'change' : 'create'} the team ${quoted(team?.name ?? name)}`,
        rows: this.teamRows(team && teamAsItIs(team), next),
        ...(note ? { note } : {}),
        undo: true,
      },
      input,
      from: stamp([team ? this.stampOf(TEAM + team.id) : 'nothing', note]),
      make: () => {
        const at = teams.list({ archived: true }).length;
        const before = team && this.teamBefore(team);
        const { id: teamId } = team
          ? this.setTeam(team.id, next)
          : teams.create({
              ...next,
              emoji: TEAM_EMOJI[at % TEAM_EMOJI.length]!,
              color: DOT_COLORS[at % DOT_COLORS.length]!,
            });
        // Its lead reads these words in every chat of the team.
        teams.setWroteAfter(
          teamId,
          distinctSources([
            // The rest of the text is still there.
            ...(team ? teams.wroteAfter(team.id) : []),
            ...readBefore(workspace, by),
          ]),
        );
        this.deps.changed();
        return {
          targetId: TEAM + teamId,
          text: `${team ? 'Changed' : 'Created'} the team ${quoted(name)}`,
          before: before ?? null,
        };
      },
    };
  }

  private teamBefore = (team: Team): TeamBefore => ({
    ...teamAsItIs(team),
    wroteAfter: this.deps.workspace.teams.wroteAfter(team.id),
  });

  /** The home Space of a team opens to everyone who joins it, and only the owner gives a Dot a Space. */
  private spaceProblem(team: Team | undefined, dotIds: string[]) {
    const { workspace } = this.deps;
    const spaceId = team?.spaceId;
    const without = spaceId
      ? dotIds.filter((dotId) => !workspace.canAccessSpace(dotId, spaceId))
      : [];
    return without.length
      ? `This team has a Space of its own that ${without.map(this.nameOf).join(' and ')} cannot use yet. The owner can add them on the page of the team.`
      : undefined;
  }

  private setTeam(
    teamId: string,
    { members, wroteAfter: _wroteAfter, ...patch }: TeamBefore,
  ): Team {
    const { teams } = this.deps.workspace;
    teams.update(teamId, patch);
    return teams.setMembers(teamId, members)!;
  }

  private teamRows(
    before: TeamBefore | undefined,
    after: TeamBefore | undefined,
  ): ChangeRow[] {
    const row = (label: string, text: (team: TeamBefore) => string) => ({
      label,
      ...(before ? { before: text(before) } : {}),
      ...(after ? { after: text(after) } : {}),
    });
    return [
      row('Name', ({ name }) => name),
      ...(before?.description || after?.description
        ? [row('About', ({ description }) => description)]
        : []),
      row('Lead', ({ leadDotId }) => this.nameOf(leadDotId)),
      row('Members', ({ members }) =>
        members
          .map(({ dotId, role }) =>
            role ? `${this.nameOf(dotId)}: ${role}` : this.nameOf(dotId),
          )
          .join('\n'),
      ),
    ];
  }

  // ---- The way back -------------------------------------------------------------------------

  stampOf(targetId: string): string {
    const { workspace } = this.deps;
    if (targetId.startsWith(TEAM)) {
      const team = workspace.teams.get(targetId.slice(TEAM.length));
      return team && !team.archivedAt ? stamp(teamAsItIs(team)) : GONE;
    }
    const dot = workspace.dot(targetId);
    return dot ? stamp([dot.name, dot.instructions, !!dot.paused]) : GONE;
  }

  putBack(targetId: string, before: unknown) {
    const was = before as DotBefore | TeamBefore | null;
    if (targetId.startsWith(TEAM))
      this.putTeamBack(targetId.slice(TEAM.length), was as TeamBefore | null);
    else this.putDotBack(targetId, was && !isTeam(was) ? was : null);
    this.deps.changed();
  }

  private putDotBack(dotId: string, before: DotBefore | null) {
    const { workspace, deleting, pause } = this.deps;
    try {
      if (!before) return deleting().delete(dotId);
      if (!workspace.dot(dotId)) deleting().restore(dotId);
    } catch (error) {
      if (error instanceof DotDeletingError) throw new UndoError(error.message);
      throw error;
    }
    const { name, instructions, paused, roleBy, wroteAfter } = before;
    const dot = workspace.dot(dotId)!;
    workspace.updateDot(dotId, {
      ...pickSaved(dot),
      name: workspace.freeDotName(name, dotId),
      instructions,
    });
    workspace.setRoleAuthor(
      dotId,
      wroteAfter ? { roleBy: roleBy ?? null, wroteAfter } : null,
    );
    if (!!dot.paused !== paused) pause(dotId, paused);
  }

  private putTeamBack(teamId: string, before: TeamBefore | null) {
    const { workspace } = this.deps;
    const { teams } = workspace;
    if (!before) {
      teams.archive(teamId);
      return;
    }
    const { leadDotId, reviewerDotId, members, wroteAfter } = before;
    if (teamProblem(workspace, leadDotId, members, reviewerDotId))
      throw new UndoError('A Dot of this team is not here any more.');
    const now = teams.get(teamId);
    // Archived, it is as it was; else it can have got a Space since.
    const problem =
      now &&
      !now.archivedAt &&
      this.spaceProblem(now, [leadDotId, ...members.map(({ dotId }) => dotId)]);
    if (problem) throw new UndoError(problem);
    teams.unarchive(teamId);
    const other = teams.activeNamed(before.name);
    this.setTeam(teamId, {
      ...before,
      // Another team can have taken the name in the meantime.
      name:
        other && other.id !== teamId ? teams.get(teamId)!.name : before.name,
    });
    teams.setWroteAfter(teamId, wroteAfter ?? []);
  }
}

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const same = (label: string, text: string): ChangeRow => ({
  label,
  before: text,
  after: text,
});
/** What updateDot has to be told again to leave it as it is. */
const pickSaved = ({ researchAllowed, memoryAllowed }: Dot) => ({
  researchAllowed,
  memoryAllowed,
});
const teamAsItIs = (team: Team): TeamBefore => ({
  name: team.name,
  description: team.description,
  leadDotId: team.leadDotId,
  reviewerDotId: team.reviewerDotId,
  members: team.members,
});
const dayText = (at: number) =>
  new Date(at).toLocaleDateString('en-US', { month: 'long', day: 'numeric' });
