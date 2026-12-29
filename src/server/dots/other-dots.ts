// The Dots and teams of the owner as something a Dot may change: make a Dot, give it another role, pause it,
// delete it, and put Dots in teams. What a Dot is allowed to do stays with the owner: no change here gives a
// Dot a connector, a Space, a computer or a freer approval mode.
import { defineTool } from '@copilotkit/runtime/v2';
import { createHash } from 'node:crypto';
import { z } from 'zod';
import {
  belongingsText,
  goesAt,
  staysText,
} from '../../shared/deleted-dots.js';
import {
  CHANGE_DOT,
  CHANGE_TEAM,
  LIST_DOTS,
  SET_UP,
  type ChangePart,
  type ChangeRow,
} from '../../shared/managing.js';
import type { OutsideSource } from '../../shared/outside-text.js';
import {
  MAX_TEAM_MEMBERS,
  TEAM_DESCRIPTION_MAX,
  TEAM_NAME_MAX,
  TEAM_ROLE_MAX,
  type Team,
} from '../../shared/teams.js';
import type { Dot } from '../../shared/types.js';
import {
  GONE,
  UndoError,
  clip,
  readBefore,
  type Area,
  type Author,
  type Made,
  type Plan,
  type Role,
} from '../managing/area.js';
import { teamProblem } from '../teams/named-team-routes.js';
import { distinctSources } from '../outside-text/store.js';
import type { WorkspaceStore } from '../workspace.js';
import type { TrackRecord } from './track-record.js';
import { zodText } from '../zod-text.js';
import { DotDeletingError, type DotDeleting } from './deleting.js';
import { NewDots, capital, dotName, newDotFields, quoted } from './new-dots.js';
import {
  SETUP,
  SetUp,
  newTeam,
  setUpInput,
  strongerNote,
  type SetUpDeps,
} from './set-up.js';
import {
  CHANGES_FULLDOTS,
  EVERYTHING,
  powersText,
  withoutAsking,
} from './without-asking.js';

const LISTED_ROLE_MAX = 300;
/** Stands before the id of a team where the change log names what was changed. */
const TEAM = 'team:';
/** Names the only role in a change of one Dot. */
const ONE_ROLE = 'dot';

const id = z.string();
const changeDotInput = z
  .object({
    action: z.enum(['create', 'change', 'pause', 'resume', 'delete']),
    id: id.optional().describe('Not for create.'),
    name: dotName.optional(),
    role: newDotFields.role.describe(
      'Written to it ("You ..."): what it does, how, and what it leaves alone. The whole text, also for a change.',
    ),
    sample: newDotFields.sample.describe(
      'With a role: one small job the owner can try it on before they agree.',
    ),
    temporary: newDotFields.temporary.describe(
      'For a new Dot with one job only. `tokens` are for all of its work; a web search with its answer takes 20000.',
    ),
  })
  .strict();
const changeTeamInput = z
  .object({
    action: z.enum(['create', 'change', 'archive']),
    id: id.optional().describe('Not for create.'),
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
      .describe('All besides the lead. It replaces the list before.'),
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
  routines: SetUpDeps['routines'];
  /** Something was said in one of its chats. */
  hasChats: (dotId: string) => boolean;
  /** How the work of a Dot went lately, and the outside text that is in it. */
  record: (
    dot: Dot,
    askerId: string,
  ) => { work: TrackRecord; outside: OutsideSource[] };
  /** The lists on the screen are no longer right. */
  changed: () => void;
}

/** In Slack and Telegram there is no card for the owner to say yes to. */
export const fromChannelPrompt =
  'The owner writes to you from outside FullDots. FullDots itself, such as its Dots and routines, can only be changed in a chat in FullDots: when they ask for that, tell them so.';

/** While the owner has not turned this part on, a Dot that is asked for a team can at least say where. */
export const otherDotsOffPrompt =
  'You cannot make or change other Dots or teams yet. If the owner asks for that, tell them how to turn it on: open the menu next to your name in the sidebar, choose Edit Dot, open Other Dots, and turn on Other Dots and teams. Then they can ask you again.';

const stamp = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

export class OtherDots implements Area {
  readonly id = 'dots';
  readonly prompt = `the owner's other Dots and their teams (${LIST_DOTS}, ${CHANGE_DOT}, ${CHANGE_TEAM}, and ${SET_UP} for several at once); a Dot you make starts with standard settings, and only the owner gives it apps, Spaces or a computer`;
  readonly changeTools = [
    {
      name: CHANGE_DOT,
      description:
        'Create, change, pause, resume or delete a Dot: an AI coworker with a name and a role. For a change give only what becomes different.',
      parameters: changeDotInput,
    },
    {
      name: CHANGE_TEAM,
      description:
        'Make a team of Dots that are there, change it, or archive it.',
      parameters: changeTeamInput,
    },
    {
      name: SET_UP,
      description: `Make several new Dots at once, with their team and routines, when the owner wants a whole setup such as "a team for my newsletter". For one Dot, or a team of Dots that are there, use the other tools. \`role\`, \`sample\` and \`temporary\` are as in ${CHANGE_DOT}.`,
      parameters: setUpInput,
    },
  ];
  private readonly newDots: NewDots;
  private readonly setUp: SetUp;

  constructor(private deps: OtherDotsDeps) {
    const { workspace, routines, changed } = deps;
    this.newDots = new NewDots(workspace);
    this.setUp = new SetUp({
      workspace,
      newDots: this.newDots,
      routines,
      changed,
      powers: (dot, all) => this.powers(dot, all),
      stampOf: (targetId) => this.stampOf(targetId),
      teamTarget: (teamId) => TEAM + teamId,
    });
  }

  readTools({ dotId, threadId }: Author, check: () => void) {
    return [
      defineTool({
        name: LIST_DOTS,
        description:
          'The Dots and teams of the owner, with their ids. Give the id of a Dot for its whole role and how its work of the last 30 days went. Look at that before you propose a better role.',
        parameters: z.object({ id: id.optional() }).strict(),
        execute: async ({ id: one }) => {
          check();
          const { workspace } = this.deps;
          const dots = workspace.dots().filter((dot) => !one || dot.id === one);
          const record = one && dots[0] && this.deps.record(dots[0], dotId);
          // What a Dot wrote here can hold what that one had read.
          workspace.outsideText.wasRead(threadId, [
            ...dots.flatMap(({ wroteAfter }) => wroteAfter ?? []),
            ...(record ? record.outside : []),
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
              ...(dot.temporary ? { temporary: true } : {}),
              ...(record ? { work: record.work } : {}),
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
    if (tool === SET_UP) return this.setUp.plan(args, by);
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
      : this.pause(dot, input, input.action === 'pause', by);
  }

  /** The call without the pieces that the owner unticked. */
  without(
    tool: string,
    args: Record<string, unknown>,
    parts: readonly ChangePart[],
    leftOut: readonly string[],
  ) {
    return tool === SET_UP
      ? this.setUp.without(args, parts, leftOut)
      : { error: 'Nothing can be left out of this change.' };
  }

  /** The new role in a change, for the owner to try before they agree. */
  roleIn(
    tool: string,
    args: Record<string, unknown>,
    id: string,
    by: Author,
  ): Role | undefined {
    const { workspace } = this.deps;
    const asker = workspace.dot(by.dotId);
    if (tool === SET_UP) {
      const dot = this.setUp.dotIn(args, id);
      return dot?.role && asker
        ? {
            name: dot.name,
            text: dot.role,
            like: undefined,
            research: asker.researchAllowed,
          }
        : undefined;
    }
    const parsed = changeDotInput.safeParse(args);
    if (tool !== CHANGE_DOT || id !== ONE_ROLE || !parsed.success)
      return undefined;
    const { action, id: dotId, name, role } = parsed.data;
    const like =
      action === 'change' && dotId ? workspace.dot(dotId) : undefined;
    const there = action === 'create' || (like && !like.agentEndpoint);
    return role && asker && there
      ? {
          name: name ?? like?.name ?? '',
          text: role,
          like,
          // The Dot that asks wrote the job and the role, so it gets no web through this.
          research: asker.researchAllowed && (like ?? asker).researchAllowed,
        }
      : undefined;
  }

  // ---- Dots ---------------------------------------------------------------------------------

  private create(input: DotInput, by: Author): Plan | { error: string } {
    const { newDots } = this;
    const { name, role, temporary, sample = '' } = input;
    if (!name || !role) return { error: 'A new Dot needs `name` and `role`.' };
    const problem = this.nameTaken(name) ?? newDots.tooMany(1);
    if (problem) return { error: problem };
    const next = { name, role, temporary };
    return {
      change: {
        what: `create the Dot ${quoted(name)}`,
        rows: newDots.rows(next, this.deps.workspace.dot(by.dotId)!),
        tryable: [{ id: ONE_ROLE, name, job: sample }],
        note: 'You can give it more in its settings.',
        undo: true,
      },
      input,
      from: 'nothing',
      make: () => {
        const dot = newDots.make(next, by);
        this.deps.changed();
        return {
          targetId: dot.id,
          text: `Created the Dot ${quoted(name)}`,
          before: null,
          more: { id: dot.id, name },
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
    const { name = dot.name, role = dot.instructions, sample = '' } = input;
    if (input.temporary) return { error: '`temporary` is for a new Dot only.' };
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
          same('May', capital(powersText(this.powers(dot)))),
        ],
        // The owner's own agent has its own model, and FullDots cannot ask that one.
        ...(role !== dot.instructions && !dot.agentEndpoint
          ? { tryable: [{ id: ONE_ROLE, name, job: sample }] }
          : {}),
        ...(more.length
          ? {
              note: `${dot.name} may do more than ${this.nameOf(by.dotId)}, who asks for this: ${powersText(more)}. Read the new role with that in mind.`,
            }
          : {}),
        ...(more.length || this.hasEverything(dot, by)
          ? { stronger: true }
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
          workspace.setRoleAuthor(dot.id, this.newDots.author(by));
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
    by: Author,
  ): Plan | { error: string } {
    if (!!dot.paused === paused)
      return { error: paused ? 'It is paused already.' : 'It is on already.' };
    return {
      change: {
        ...(this.hasEverything(dot, by) ? { stronger: true } : {}),
        what: `${paused ? 'pause' : 'resume'} the Dot ${quoted(dot.name)}`,
        rows: this.dotRows(dot),
        note: paused
          ? 'It stops what it is doing, and its routines wait until it is resumed.'
          : `Its routines go on, and what came due in the meantime runs once.${dot.temporary?.endedAt ? ' It was there for one job, and that is over. From now on it stays, like your other Dots.' : ''}`,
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
        note: `${had.working ? 'It is working now, and that stops. ' : ''}You can bring it back until ${dayText(goesAt(Date.now()))}, in Settings under Deleted Dots. Then it goes for good. ${staysText(had.computer)}`,
        deletes: true,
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

  /**
   * What a Dot may do and see, the strongest first. For `all` see `NewDots.powers`. With Full access one
   * phrase stands for everything, and the rest is only there for `all`, to compare another Dot with it.
   */
  powers(own: Dot, all = false): string[] {
    const { workspace, connectors } = this.deps;
    const full = workspace.hasFullAccess(own.id);
    if (full && !all) return [EVERYTHING];
    const dot = workspace.actingDot(own.id) ?? own;
    const apps = connectors(dot.id);
    const { byRule, byMode } = withoutAsking(
      dot.approvalMode ?? 'sensitive',
      workspace.rules.get(dot.id),
    );
    const computer = workspace.computers.permissions(dot.id);
    return [
      ...(full ? [EVERYTHING] : []),
      ...(dot.approvalMode === 'off' ? ['act without asking you'] : []),
      ...byRule,
      ...(all ? byMode : []),
      ...(computer.enabled ? ['use its own computer'] : []),
      ...(computer.enabled && computer.shell ? ['run commands there'] : []),
      // A command can change files too, so whoever may run some has this as well.
      ...(computer.enabled && (computer.shell || computer.files)
        ? ['change files there']
        : []),
      ...apps
        .filter(({ writes }) => writes)
        .map(({ name }) => `change things in ${name}`),
      ...(dot.composioAllowed ? ['use your connected apps'] : []),
      ...(dot.manages?.length ? [CHANGES_FULLDOTS] : []),
      ...(dot.agentEndpoint ? ['run on your own agent'] : []),
      // Who may change things there may read there as well.
      ...apps
        .filter(({ writes }) => all || !writes)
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

  /** Another Dot with Full access: its owner decides about it, also when the one that asks has the same. */
  private hasEverything = (dot: Dot, by: Pick<Author, 'dotId'>) =>
    dot.id !== by.dotId && this.deps.workspace.hasFullAccess(dot.id);

  /** What a Dot may do and the one that asks may not. */
  morePowers(dot: Dot, by: Pick<Author, 'dotId'>): string[] {
    const own = this.powers(this.deps.workspace.dot(by.dotId)!, true);
    return this.powers(dot).filter((power) => !own.includes(power));
  }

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
    same('May', capital(powersText(this.powers(dot)))),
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
          deletes: true,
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
    const strength = (dotId: string, all = false) => {
      const dot = workspace.dot(dotId)!;
      return { name: dot.name, powers: this.powers(dot, all) };
    };
    const note = strongerNote(
      strength(lead, true),
      members.map(({ dotId }) => strength(dotId)),
    );
    return {
      change: {
        what: `${team ? 'change' : 'create'} the team ${quoted(team?.name ?? name)}`,
        rows: this.teamRows(team && teamAsItIs(team), next),
        ...(note ? { note, stronger: true } : {}),
        undo: true,
      },
      input,
      from: stamp([team ? this.stampOf(TEAM + team.id) : 'nothing', note]),
      make: () => {
        const before = team && this.teamBefore(team);
        const { id: teamId } = team
          ? this.setTeam(team.id, next)
          : newTeam(workspace, next);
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
      ? dotIds.filter((dotId) => !workspace.hasSpace(dotId, spaceId))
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
    if (targetId.startsWith(SETUP)) {
      const stamps = piecesOf(targetId).map((piece) => this.stampOf(piece));
      return stamps.every((one) => one === GONE) ? GONE : stamp(stamps);
    }
    if (targetId.startsWith(TEAM)) {
      const team = workspace.teams.get(targetId.slice(TEAM.length));
      return team && !team.archivedAt ? stamp(teamAsItIs(team)) : GONE;
    }
    const dot = workspace.dot(targetId);
    if (!dot) return GONE;
    const ended = dot.temporary?.endedAt;
    return stamp([
      dot.name,
      dot.instructions,
      !!dot.paused,
      // To resume it after its end would make it stay for good.
      ...(ended ? [ended] : []),
    ]);
  }

  /** A deleted Dot goes for good after a while. A team is only archived. */
  comesBack(targetId: string): boolean {
    return (
      targetId.startsWith(TEAM) ||
      targetId.startsWith(SETUP) ||
      this.deps.workspace.deletedDots().some(({ id }) => id === targetId)
    );
  }
  inUse(targetId: string): boolean {
    const pieces = targetId.startsWith(SETUP) ? piecesOf(targetId) : [targetId];
    // The chats of a team stay when it goes; those of a Dot go with it.
    return pieces.some(
      (piece) => !piece.startsWith(TEAM) && this.deps.hasChats(piece),
    );
  }

  putBack(targetId: string, before: unknown) {
    const was = before as DotBefore | TeamBefore | null;
    if (targetId.startsWith(SETUP)) this.takeAway(piecesOf(targetId));
    else if (targetId.startsWith(TEAM))
      this.putTeamBack(targetId.slice(TEAM.length), was as TeamBefore | null);
    else this.putDotBack(targetId, was && !isTeam(was) ? was : null);
    this.deps.changed();
  }

  /** Everything one set-up made and that is still there. All of it, or nothing. */
  private takeAway(pieces: string[]) {
    const { workspace } = this.deps;
    const there = pieces.filter((piece) => this.stampOf(piece) !== GONE);
    const dots = there.filter((piece) => !piece.startsWith(TEAM));
    const inCall = dots.find((id) => this.deps.deleting().problem(id));
    if (workspace.dots().length <= dots.length || inCall)
      throw new UndoError(
        inCall
          ? `${this.nameOf(inCall)}: ${this.deps.deleting().problem(inCall)}`
          : 'These are your only Dots. Create another one first.',
      );
    // The team goes first: without its lead it would be archived as something else.
    for (const piece of there)
      if (piece.startsWith(TEAM))
        this.putTeamBack(piece.slice(TEAM.length), null);
    for (const id of dots) this.putDotBack(id, null);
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
    // One that came to its end waits for the owner to keep it; an Undo is not that.
    if (!!dot.paused !== paused && (paused || !dot.temporary?.endedAt))
      pause(dotId, paused);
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

const piecesOf = (targetId: string) => targetId.slice(SETUP.length).split(',');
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
