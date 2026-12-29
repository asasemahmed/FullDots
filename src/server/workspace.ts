import { ApprovalStore } from './approval-store.js';
import { ComputerStore } from './computer-store.js';
import { ComputerFrameStore } from './computer-frames.js';
import { ConnectorAuthStore } from './connector-auth-store.js';
import { ConnectorKeyStore } from './connector-key-store.js';
import { ConnectorAskStore } from './new-connectors/asks.js';
import { loadConnectorKey, open, seal } from './connector-crypto.js';
import { ConnectorStore } from './connector-store.js';
import { ModelProviderStore } from './model-provider-store.js';
import { HandoffStore } from './handoff-store.js';
import { ResumeStore } from './resume-store.js';
import { UsageStore } from './usage-store.js';
import { TemporaryStore } from './dots/temporary.js';
import { Costs } from './costs/costs.js';
import { DismissedStore } from './handover/service.js';
import { PriceStore } from './costs/price-store.js';
import { RunUsageStore } from './costs/run-usage-store.js';
import { TriggerStore } from './trigger-store.js';
import { TeamStore } from './team-store.js';
import { NamedTeamStore } from './teams/named-team-store.js';
import { RuleStore } from './rule-store.js';
import { BriefStore } from './brief/store.js';
import { OutsideTextStore } from './outside-text/store.js';
import { SkillStore } from './skills/store.js';
import { PrivateNameStore } from './private-names/store.js';
import { PromptStore } from './prompt-store.js';
import { SearchStore } from './search-store.js';
import { ParticipantStore } from './participant-store.js';
import { PinStore } from './pin-store.js';
import { ImportStore } from './import-store.js';
import type { ImportSource } from '../shared/chat-import.js';
import { copyThreadRows } from './thread-branch.js';
import { InboxStore } from './inbox-store.js';
import { AssumptionStore } from './assumption-store.js';
import { BookmarkStore } from './bookmark-store.js';
import { ByHeartStore } from './by-heart/service.js';
import { ReceiptStore } from './receipt/store.js';
import { SpaceChanges } from './take-back/changes.js';
import { ManagedChangeStore } from './managing/store.js';
import { ReminderStore } from './reminders/store.js';
import { VoiceNoteStore } from './voice-notes/store.js';
import { SigningStore } from './signing/store.js';
import { ChatSummaryStore } from './chat-summary.js';
import { DotNotesStore } from './dot-notes-store.js';
import { ComposioStore, composioFields } from './composio-store.js';
import { Pages } from './pages.js';
import { PracticeStore } from './practice-store.js';
import { WorkTimeStore } from './work-time-store.js';
import { SpaceFiles } from './space-files.js';
import { AttachmentStore } from './attachments.js';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  DOT_COLORS,
  DOT_GEAR,
  DOT_SPECIES,
  type ApprovalMode,
  type CallReceipt,
  type Conversation,
  type Dot,
  type DotColor,
  type DotGear,
  type DotSpecies,
  type Space,
} from '../shared/types.js';
import type { FileReader } from '../shared/file-reader.js';
import type { ReasoningEffort } from '../shared/reasoning-effort.js';
import {
  MANAGE_AREAS,
  readAreas,
  type ManageArea,
} from '../shared/managing.js';
import { asItActs, hasFullAccess } from './dots/full-access.js';
import type { ChannelProvider } from '../shared/channels.js';
import type { DeletedDot } from '../shared/deleted-dots.js';
import { DOT_NAME_MAX } from '../shared/dot-draft.js';
import { freeName } from '../shared/team-templates.js';
import type { OutsideSource } from '../shared/outside-text.js';
import { eraseDotRows } from './dots/data.js';
import { NOT_DELETED } from './dots/not-deleted.js';
import type { TeamPlace } from './teams/named-team-store.js';
/** A call still marked active after this long is treated as abandoned. */
const LIVE_CALL_MS = 60 * 60 * 1000;
/**
 * NULL (every Dot from before colours, species or gear) or an unknown value drops the field, so the
 * palette and the penguin follow the Dot's id and the penguin wears nothing.
 */
function knownLook<
  T extends { color?: unknown; species?: unknown; gear?: unknown },
>({ color, species, gear, ...row }: T) {
  return {
    ...row,
    ...(DOT_COLORS.includes(color as DotColor) ? { color } : {}),
    ...(DOT_SPECIES.includes(species as DotSpecies) ? { species } : {}),
    ...(DOT_GEAR.includes(gear as DotGear) && gear !== 'none' ? { gear } : {}),
  };
}
/** How a Dot is drawn; every field is optional and null clears it. */
export interface DotLook {
  color?: DotColor | null;
  species?: DotSpecies | null;
  gear?: DotGear | null;
}
/** What a deleted Dot was taken out of. */
export interface LeftBehind {
  places: TeamPlace[];
  /** Where people wrote to it. Missing for one that an earlier version deleted. */
  channels?: ChannelProvider[];
}
export class WorkspaceStore {
  private db: DatabaseSync;
  private readonly connectorKey: Buffer;
  readonly pages: Pages;
  /** Files kept in Spaces, beside the pages. */
  readonly spaceFiles: SpaceFiles;
  /** Files attached to chat messages; they live and go with their conversation. */
  readonly attachments: AttachmentStore;
  readonly computers: ComputerStore;
  /** Computer replay steps and their pictures. */
  readonly frames: ComputerFrameStore;
  readonly connectors: ConnectorStore;
  readonly connectorAuth: ConnectorAuthStore;
  readonly connectorKeys: ConnectorKeyStore;
  /** Connectors that Dots asked for. */
  readonly connectorAsks: ConnectorAskStore;
  /** Model providers whose API keys are stored encrypted; Dots reference them by id. */
  readonly modelProviders: ModelProviderStore;
  readonly approvals: ApprovalStore;
  readonly handoffs: HandoffStore;
  readonly resumes: ResumeStore;
  readonly usage: UsageStore;
  /** Dots that are there for one job. */
  readonly temporary: TemporaryStore;
  readonly prices: PriceStore;
  readonly costs: Costs;
  readonly runUsage: RunUsageStore;
  readonly triggers: TriggerStore;
  readonly team: TeamStore;
  /** Named teams (a lead and its members) and their runs: see docs/TEAMS.md. */
  readonly teams: NamedTeamStore;
  /** Rules per Dot (send messages, spend money, ...): see docs/APPROVALS.md. */
  readonly rules: RuleStore;
  /** Which chats have read text from outside, and which sources a Dot's owner trusts. */
  readonly outsideText: OutsideTextStore;
  readonly privateNames: PrivateNameStore;
  readonly prompts: PromptStore;
  /** How certain jobs are done, for the Dots they are turned on for. */
  readonly skills: SkillStore;
  readonly search: SearchStore;
  /** Group chats: Dots added to a conversation besides its host. */
  readonly participants: ParticipantStore;
  /** Messages pinned to the top of a conversation. */
  readonly pins: PinStore;
  /** Chats the owner parked, with where they stopped. */
  readonly bookmarks: BookmarkStore;
  /** What a Dot gets in place of the older messages of a long chat. */
  readonly summaries: ChatSummaryStore;
  /** The first steps of repeating tasks, learned from their runs. */
  readonly byHeart: ByHeartStore;
  readonly dismissedRequests: DismissedStore;
  /** Which chats came from another assistant. */
  readonly imports: ImportStore;
  /** Questions from `ask_owner` and results of finished background turns. */
  readonly inbox: InboxStore;
  readonly reminders: ReminderStore;
  /** The morning brief: when it comes, and the latest one. */
  readonly brief: BriefStore;
  /** Voice messages the owner has not decided about yet. */
  readonly voiceNotes: VoiceNoteStore;
  /** What Dots had to guess, with the owner's answers. */
  readonly assumptions: AssumptionStore;
  /** What each turn really did. */
  readonly receipts: ReceiptStore;
  readonly changes: SpaceChanges;
  /** What Dots changed in FullDots itself, for Undo. */
  readonly managedChanges: ManagedChangeStore;
  /** Actions of background work that wait for the owner's signature. */
  readonly signing: SigningStore;
  /** What each Dot remembers about the owner, with every earlier text kept. */
  readonly notes: DotNotesStore;
  readonly practice: PracticeStore;
  /** What jobs were expected to take and what they took, per Space. */
  readonly workTimes: WorkTimeStore;
  /** Per-Dot Composio switch, allow-list and session. The session id never leaves the server. */
  readonly composio: ComposioStore;
  constructor(
    path: string,
    readonly ownerId: string,
    options: { connectorKey?: Buffer } = {},
  ) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;
      CREATE TABLE IF NOT EXISTS spaces(id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, createdAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS dots(id TEXT PRIMARY KEY, spaceId TEXT NOT NULL, name TEXT NOT NULL, instructions TEXT NOT NULL, researchAllowed INTEGER NOT NULL, memoryAllowed INTEGER NOT NULL, createdAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS thread_bindings(id TEXT PRIMARY KEY, dotId TEXT NOT NULL, ownerId TEXT NOT NULL, title TEXT NOT NULL, createdAt INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS task_threads(taskId TEXT PRIMARY KEY, threadId TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS calls(id TEXT PRIMARY KEY, threadId TEXT NOT NULL, startedAt INTEGER NOT NULL, endedAt INTEGER, status TEXT NOT NULL, transcript TEXT NOT NULL, error TEXT);
      CREATE TABLE IF NOT EXISTS captures(threadId TEXT PRIMARY KEY, value TEXT NOT NULL);`);
    for (const [table, column, definition] of [
      ['dots', 'learningContainerId', 'TEXT'],
      ['dots', 'skillDeliveryEnabled', 'INTEGER NOT NULL DEFAULT 0'],
      ['thread_bindings', 'learningContainerId', 'TEXT'],
      ['dots', 'model', 'TEXT'],
      ['dots', 'approvalMode', 'TEXT'],
      ['dots', 'paused', 'INTEGER NOT NULL DEFAULT 0'],
      ['dots', 'modelProviderId', 'TEXT'],
      ['dots', 'fallbackModel', 'TEXT'],
      ['dots', 'fallbackProviderId', 'TEXT'],
      ['dots', 'reasoningEffort', 'TEXT'],
      ['dots', 'color', 'TEXT'],
      ['dots', 'species', 'TEXT'],
      ['dots', 'gear', 'TEXT'],
      // A branch remembers the conversation and message it was copied from.
      ['thread_bindings', 'branchedFromThreadId', 'TEXT'],
      ['thread_bindings', 'branchedFromMessageId', 'TEXT'],
      ['dots', 'notesProposals', 'INTEGER NOT NULL DEFAULT 0'],
      ['dots', 'historySearch', 'INTEGER NOT NULL DEFAULT 0'],
      ['dots', 'showGuesses', 'INTEGER NOT NULL DEFAULT 1'],
      // NULL: FullDots decides by the model.
      ['dots', 'richReplies', 'INTEGER'],
      // The parts of FullDots the Dot may change, as a JSON list. A new Dot has them all.
      ['dots', 'manages', "TEXT NOT NULL DEFAULT '[]'"],
      // The Dot that made this one, the Dot that wrote its role, and what that one had read before.
      ['dots', 'createdBy', 'TEXT'],
      ['dots', 'roleBy', 'TEXT'],
      ['dots', 'wroteAfter', 'TEXT'],
      // A deleted Dot, and what was taken apart for it (see dots/deleting.ts).
      ['dots', 'deletedAt', 'INTEGER'],
      ['dots', 'leftBehind', 'TEXT'],
      // Connected apps. A blank toolkit list is not "off": the switch is its own column.
      ['dots', 'composioAllowed', 'INTEGER NOT NULL DEFAULT 0'],
      ['dots', 'composioToolkits', "TEXT NOT NULL DEFAULT '[]'"],
      ['dots', 'composioSessionId', 'TEXT'],
      ['dots', 'composioPolicyHash', 'TEXT'],
      // A team chat names its team; every other conversation keeps NULL.
      ['thread_bindings', 'teamId', 'TEXT'],
      // A remote AG-UI agent. The header is sealed; the public Dot never carries it.
      ['dots', 'agentEndpoint', 'TEXT'],
      ['dots', 'agentAuth', 'TEXT'],
      // The local model that alone reads the files of the Space, as JSON.
      ['spaces', 'fileReader', 'TEXT'],
    ]) {
      if (
        !this.db
          .prepare(`PRAGMA table_info(${table})`)
          .all()
          .some((field) => field.name === column)
      )
        this.db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    }
    this.addFullAccess();
    // Migrate only once: restarting must never restore a revoked grant.
    if (
      !this.db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type='table' AND name='dot_spaces'",
        )
        .get()
    ) {
      this.db.exec(`BEGIN;
        CREATE TABLE dot_spaces(dotId TEXT NOT NULL, spaceId TEXT NOT NULL, PRIMARY KEY(dotId, spaceId));
        INSERT INTO dot_spaces SELECT id, spaceId FROM dots;
        COMMIT;`);
    }
    this.computers = new ComputerStore(this.db, this.hasFullAccess);
    this.frames = new ComputerFrameStore(this.db);
    this.connectors = new ConnectorStore(this.db, this.hasFullAccess);
    const connectorKey =
      options.connectorKey ??
      loadConnectorKey({ env: process.env, databasePath: path });
    this.connectorKey = connectorKey;
    this.connectorAuth = new ConnectorAuthStore(this.db, connectorKey);
    this.connectorKeys = new ConnectorKeyStore(this.db, connectorKey);
    this.connectorAsks = new ConnectorAskStore(this.db);
    this.modelProviders = new ModelProviderStore(this.db, connectorKey);
    this.approvals = new ApprovalStore(this.db);
    this.handoffs = new HandoffStore(this.db);
    this.resumes = new ResumeStore(this.db);
    this.participants = new ParticipantStore(this.db);
    this.usage = new UsageStore(this.db);
    this.prices = new PriceStore(this.db);
    this.costs = new Costs(this.usage, this.prices);
    this.temporary = new TemporaryStore(this.db);
    this.runUsage = new RunUsageStore(this.db);
    this.triggers = new TriggerStore(this.db, connectorKey);
    this.team = new TeamStore(this.db);
    this.teams = new NamedTeamStore(this.db);
    this.rules = new RuleStore(this.db);
    this.outsideText = new OutsideTextStore(this.db);
    this.privateNames = new PrivateNameStore(this.db, connectorKey);
    const spaceExists = (id: string) =>
      this.spaces().some((space) => space.id === id);
    // Created first: deleting a page moves its files up, so Pages needs the table to exist.
    this.spaceFiles = new SpaceFiles(this.db, spaceExists, (spaceId, id) =>
      this.pages.exists(spaceId, id),
    );
    this.pages = new Pages(this.db, spaceExists);
    this.changes = new SpaceChanges(
      this.db,
      { page: this.pages, file: this.spaceFiles },
      (id) => this.space(id)?.name ?? '',
    );
    this.managedChanges = new ManagedChangeStore(this.db);
    // While an owner had gone back to 2.15.1, only this list says which connectors a Dot came with.
    for (const { targetId } of this.managedChanges.list())
      if (this.connectors.get(targetId)) this.connectorAsks.setFound(targetId);
    this.attachments = new AttachmentStore(this.db);
    this.prompts = new PromptStore(this.db);
    this.skills = new SkillStore(this.db, this.outsideText);
    this.search = new SearchStore(this.db, ownerId);
    this.pins = new PinStore(this.db);
    this.bookmarks = new BookmarkStore(this.db);
    this.summaries = new ChatSummaryStore(this.db);
    this.byHeart = new ByHeartStore(this.db);
    this.dismissedRequests = new DismissedStore(this.db);
    this.imports = new ImportStore(this.db);
    this.inbox = new InboxStore(this.db);
    this.reminders = new ReminderStore(this.db);
    this.brief = new BriefStore(this.db);
    this.voiceNotes = new VoiceNoteStore(this.db);
    this.assumptions = new AssumptionStore(this.db);
    this.receipts = new ReceiptStore(this.db);
    this.signing = new SigningStore(this.db);
    this.notes = new DotNotesStore(this.db);
    this.practice = new PracticeStore(this.db);
    this.workTimes = new WorkTimeStore(this.db);
    this.composio = new ComposioStore(this.db, this.hasFullAccess);
    if (
      !this.db
        .prepare('PRAGMA table_info(calls)')
        .all()
        .some((column) => column.name === 'anchorMessageId')
    )
      this.db.exec('ALTER TABLE calls ADD COLUMN anchorMessageId TEXT');
    if (!this.spaces().length) {
      const space = this.createSpace(
        'Everyday',
        'A little space for your day.',
      );
      this.createDot(
        space.id,
        'Dot',
        'Be thoughtful, practical, and concise. Help the user think clearly and follow through.',
        true,
        true,
      );
    }
  }
  /**
   * Came with 2.16.0, together with a change of what a Dot starts with: before, no Dot could change FullDots
   * until its owner allowed it. Where nothing was chosen, all of it is on from now on, once.
   */
  private addFullAccess() {
    if (
      this.db
        .prepare('PRAGMA table_info(dots)')
        .all()
        .some(({ name }) => name === 'fullAccess')
    )
      return;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.exec(
        'ALTER TABLE dots ADD COLUMN fullAccess INTEGER NOT NULL DEFAULT 0',
      );
      this.db
        .prepare("UPDATE dots SET manages=? WHERE manages='[]'")
        .run(JSON.stringify(MANAGE_AREAS));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  close() {
    this.db.close();
  }
  /** What the owner calls a page, a file or a Space. */
  nameOf(id: string): string | undefined {
    const row = this.db
      .prepare(
        `SELECT title AS name FROM pages WHERE id=:id
         UNION ALL SELECT name FROM space_files WHERE id=:id
         UNION ALL SELECT name FROM spaces WHERE id=:id`,
      )
      .get({ id });
    return row && String(row.name);
  }
  spaces(): Space[] {
    return this.db
      .prepare('SELECT * FROM spaces ORDER BY createdAt')
      .all()
      .map(
        (row) =>
          ({
            ...row,
            fileReader: row.fileReader
              ? (JSON.parse(String(row.fileReader)) as FileReader)
              : null,
          }) as unknown as Space,
      );
  }
  space(id: string): Space | undefined {
    return this.spaces().find((space) => space.id === id);
  }
  /** From now on only this model reads the files of the Space; null lets every Dot read them again. */
  setFileReader(id: string, reader: FileReader | null): Space | undefined {
    this.db
      .prepare('UPDATE spaces SET fileReader=? WHERE id=?')
      .run(reader && JSON.stringify(reader), id);
    return this.space(id);
  }
  createSpace(name: string, description: string): Space {
    const space = {
      id: randomUUID(),
      name,
      description,
      createdAt: Date.now(),
      fileReader: null,
    };
    this.db
      .prepare(
        'INSERT INTO spaces(id, name, description, createdAt) VALUES (?, ?, ?, ?)',
      )
      .run(space.id, name, description, space.createdAt);
    return space;
  }
  dots(): Dot[] {
    const forAWhile = new Map(
      this.temporary.list().map(({ dotId, ...stay }) => [dotId, stay]),
    );
    return (
      this.db
        .prepare(
          'SELECT * FROM dots WHERE deletedAt IS NULL ORDER BY createdAt',
        )
        .all()
        // Learning columns are unread leftovers. The session id and policy hash stay server-side.
        .map(
          ({
            learningContainerId: _learningContainerId,
            skillDeliveryEnabled: _skillDeliveryEnabled,
            composioSessionId: _composioSessionId,
            composioPolicyHash: _composioPolicyHash,
            agentAuth,
            agentEndpoint,
            deletedAt: _deletedAt,
            leftBehind: _leftBehind,
            ...row
          }) => ({
            ...knownLook(row),
            ...(typeof agentEndpoint === 'string' && agentEndpoint
              ? { agentEndpoint }
              : {}),
            ...(typeof agentAuth === 'string' && agentAuth
              ? { agentAuthSet: true }
              : {}),
            ...(forAWhile.has(String(row.id))
              ? { temporary: forAWhile.get(String(row.id)) }
              : {}),
            spaceIds: this.db
              .prepare(
                'SELECT spaceId FROM dot_spaces WHERE dotId=? ORDER BY spaceId',
              )
              .all(String(row.id))
              .map((grant) => String(grant.spaceId)),
            researchAllowed: !!row.researchAllowed,
            memoryAllowed: !!row.memoryAllowed,
            paused: !!row.paused,
            approvalMode: row.approvalMode ?? 'sensitive',
            modelProviderId: row.modelProviderId ?? null,
            notesProposals: !!row.notesProposals,
            historySearch: !!row.historySearch,
            showGuesses: !!row.showGuesses,
            richReplies: row.richReplies === null ? null : !!row.richReplies,
            manages: readAreas(row.manages),
            fullAccess: !!row.fullAccess,
            wroteAfter:
              typeof row.wroteAfter === 'string'
                ? (JSON.parse(row.wroteAfter) as OutsideSource[])
                : null,
            ...composioFields(row),
          }),
        ) as unknown as Dot[]
    );
  }
  /** The Dot with its own settings, as the owner made them. */
  dot(id: string) {
    return this.dots().find((dot) => dot.id === id);
  }
  /** The Dot with what it may do now. It is for acting only: saving it would lose its own settings. */
  actingDot(id: string): Dot | undefined {
    const dot = this.dot(id);
    return (
      dot &&
      asItActs(
        dot,
        this.spaces().map((space) => space.id),
      )
    );
  }
  hasFullAccess = (dotId: string): boolean => hasFullAccess(this.db, dotId);
  /** Whether a Dot has Full access, or does the work of this chat for one that has it. */
  underFullAccess = (dotId: string, threadId: string): boolean =>
    [dotId, ...this.team.ancestors(threadId)].some(this.hasFullAccess);
  setFullAccess(dotId: string, on: boolean) {
    this.db.prepare('UPDATE dots SET fullAccess=? WHERE id=?').run(+on, dotId);
  }
  createDot(
    spaceId: string,
    name: string,
    instructions: string,
    researchAllowed: boolean,
    memoryAllowed: boolean,
    spaceIds: string[] = [spaceId],
    model: string | null = null,
    approvalMode: ApprovalMode = 'sensitive',
    modelProviderId: string | null = null,
    look: DotLook = {},
    manages: readonly ManageArea[] = MANAGE_AREAS,
  ): Dot {
    const color = look.color ?? null;
    const species = look.species ?? null;
    const gear = look.gear && look.gear !== 'none' ? look.gear : null;
    this.validateSpaceAccess(spaceId, spaceIds);
    const dot: Dot = {
      id: randomUUID(),
      spaceId,
      spaceIds: [...new Set(spaceIds)].sort(),
      name,
      instructions,
      researchAllowed,
      memoryAllowed,
      model,
      modelProviderId,
      approvalMode,
      paused: false,
      notesProposals: false,
      historySearch: false,
      showGuesses: true,
      richReplies: null,
      manages: [...manages],
      fullAccess: false,
      ...(color ? { color } : {}),
      ...(species ? { species } : {}),
      ...(gear ? { gear } : {}),
      createdAt: Date.now(),
    };
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          'INSERT INTO dots (id, spaceId, name, instructions, researchAllowed, memoryAllowed, createdAt, model, approvalMode, modelProviderId, color, species, gear, manages) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
        )
        .run(
          dot.id,
          spaceId,
          name,
          instructions,
          +researchAllowed,
          +memoryAllowed,
          dot.createdAt,
          model,
          approvalMode,
          modelProviderId,
          color,
          species,
          gear,
          JSON.stringify(manages),
        );
      for (const id of dot.spaceIds)
        this.db.prepare('INSERT INTO dot_spaces VALUES (?, ?)').run(dot.id, id);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return dot;
  }
  setShowGuesses(dotId: string, show: boolean) {
    this.db
      .prepare('UPDATE dots SET showGuesses=? WHERE id=?')
      .run(+show, dotId);
  }
  setRichReplies(dotId: string, rich: boolean | null) {
    this.db
      .prepare('UPDATE dots SET richReplies=? WHERE id=?')
      .run(rich === null ? null : +rich, dotId);
  }
  setManages(dotId: string, areas: readonly ManageArea[]) {
    this.db
      .prepare('UPDATE dots SET manages=? WHERE id=?')
      .run(JSON.stringify([...new Set(areas)]), dotId);
  }
  /** Says who wrote the role of a Dot. Null: the owner, or they have read it. */
  setRoleAuthor(
    dotId: string,
    author: Required<Pick<Dot, 'roleBy' | 'wroteAfter'>> | null,
  ) {
    this.db
      .prepare('UPDATE dots SET roleBy=?, wroteAfter=? WHERE id=?')
      .run(
        author?.roleBy ?? null,
        author?.wroteAfter ? JSON.stringify(author.wroteAfter) : null,
        dotId,
      );
  }
  setCreatedBy(dotId: string, author: string) {
    this.db
      .prepare('UPDATE dots SET createdBy=? WHERE id=?')
      .run(author, dotId);
  }
  /**
   * How many Dots were made by Dots since then, also those deleted again. One that went away with an Undo
   * was not wanted, and the owner can ask for a better one the same day.
   */
  madeByDots(since: number): number {
    return Number(
      this.db
        .prepare(
          `SELECT count(*) AS n FROM dots WHERE createdBy IS NOT NULL AND createdAt>=?
           AND NOT (deletedAt IS NOT NULL AND EXISTS (SELECT 1 FROM managed_changes
             WHERE before='null' AND undoneAt IS NOT NULL AND instr(targetId, dots.id)))`,
        )
        .get(since)!.n,
    );
  }
  /** Out of sight: no list has the Dot or its chats, and nothing starts it. */
  hideDot(id: string, leftBehind: LeftBehind, now: number) {
    this.db
      .prepare('UPDATE dots SET deletedAt=?, leftBehind=? WHERE id=?')
      .run(now, JSON.stringify(leftBehind), id);
  }
  /** Back in the lists. Returns what was taken apart for it; undefined when it is not a deleted Dot. */
  showDot(id: string): LeftBehind | undefined {
    const row = this.db
      .prepare(
        'SELECT name, leftBehind FROM dots WHERE id=? AND deletedAt IS NOT NULL AND leftBehind IS NOT NULL',
      )
      .get(id);
    if (!row) return undefined;
    this.db
      .prepare(
        'UPDATE dots SET deletedAt=NULL, leftBehind=NULL, name=? WHERE id=?',
      )
      .run(this.freeDotName(String(row.name), id), id);
    return JSON.parse(String(row.leftBehind)) as LeftBehind;
  }
  isDeleted(id: string): boolean {
    return !!this.db
      .prepare('SELECT 1 FROM dots WHERE id=? AND deletedAt IS NOT NULL')
      .get(id);
  }
  /** A chat of a deleted Dot, which others can be part of. */
  isDeletedChat(threadId: string): boolean {
    return !!this.db
      .prepare(
        `SELECT 1 FROM thread_bindings WHERE id=? AND NOT (dotId ${NOT_DELETED})`,
      )
      .get(threadId);
  }
  /** This name, or with a number when another Dot has it. */
  freeDotName(name: string, dotId: string): string {
    return freeName(
      name,
      this.dots()
        .filter(({ id }) => id !== dotId)
        .map((dot) => dot.name),
      DOT_NAME_MAX,
    );
  }
  /** From here on it cannot come back, also when what follows is cut off. */
  startErasing(id: string) {
    this.db.prepare('UPDATE dots SET leftBehind=NULL WHERE id=?').run(id);
  }
  /** The Dots whose time is up, and those that are being erased. */
  dotsToErase(deletedBefore: number): string[] {
    return this.db
      .prepare(
        'SELECT id FROM dots WHERE deletedAt<=? OR (deletedAt IS NOT NULL AND leftBehind IS NULL)',
      )
      .all(deletedBefore)
      .map((row) => String(row.id));
  }
  /** All of them, also those that are being erased. */
  deletedDotIds(): string[] {
    return this.db
      .prepare('SELECT id FROM dots WHERE deletedAt IS NOT NULL')
      .all()
      .map((row) => String(row.id));
  }
  /** Those that can come back, newest first. */
  deletedDots(): DeletedDot[] {
    return this.db
      .prepare(
        `SELECT id, name, color, species, gear, deletedAt,
         (SELECT count(*) FROM thread_bindings WHERE dotId=dots.id) AS chats
         FROM dots WHERE deletedAt IS NOT NULL AND leftBehind IS NOT NULL ORDER BY deletedAt DESC`,
      )
      .all()
      .map((row) => knownLook(row) as unknown as DeletedDot);
  }
  /** The names of those that can come back and would use this model provider then. */
  deletedDotsOn(providerId: string): string[] {
    return this.db
      .prepare(
        `SELECT name FROM dots WHERE deletedAt IS NOT NULL AND leftBehind IS NOT NULL
         AND ? IN (modelProviderId, fallbackProviderId) ORDER BY deletedAt DESC`,
      )
      .all(providerId)
      .map((row) => String(row.name));
  }
  /** The chats of a Dot, also of a deleted one. */
  threadsOf(dotId: string): string[] {
    return this.db
      .prepare('SELECT id FROM thread_bindings WHERE dotId=?')
      .all(dotId)
      .map((row) => String(row.id));
  }
  /** Removes a deleted Dot, its chats and all it had. The history of the chats is kept elsewhere. */
  eraseDot(id: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const chat of this.threadsOf(id)) this.removeThread(chat);
      eraseDotRows(this.db, id);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  /** The model that answers when the Dot's own is down; null means none. */
  setFallbackModel(
    dotId: string,
    fallback: { providerId: string; model: string } | null,
  ) {
    this.db
      .prepare(
        'UPDATE dots SET fallbackModel=?, fallbackProviderId=? WHERE id=?',
      )
      .run(fallback?.model ?? null, fallback?.providerId ?? null, dotId);
  }
  /** How long the Dot's model may think; null leaves it to the model. */
  setReasoningEffort(dotId: string, effort: ReasoningEffort | null) {
    this.db
      .prepare('UPDATE dots SET reasoningEffort=? WHERE id=?')
      .run(effort, dotId);
  }
  setHistorySearch(dotId: string, allowed: boolean) {
    this.db
      .prepare('UPDATE dots SET historySearch=? WHERE id=?')
      .run(+allowed, dotId);
  }
  /** Whether the Dot may use the Space now. */
  canAccessSpace(dotId: string, spaceId: string) {
    return (
      this.hasSpace(dotId, spaceId) ||
      (this.hasFullAccess(dotId) && !!this.space(spaceId))
    );
  }
  /** Whether the owner gave the Dot this Space, also when it can use every Space for now. */
  hasSpace(dotId: string, spaceId: string) {
    return !!this.db
      .prepare('SELECT 1 FROM dot_spaces WHERE dotId=? AND spaceId=?')
      .get(dotId, spaceId);
  }
  private validateSpaceAccess(defaultSpace: string, spaceIds: string[]) {
    if (
      !spaceIds.includes(defaultSpace) ||
      spaceIds.some((id) => !this.spaces().some((space) => space.id === id))
    )
      throw new Error('Space access must include a valid default destination.');
  }
  updateDot(
    id: string,
    patch: Pick<
      Dot,
      'name' | 'instructions' | 'researchAllowed' | 'memoryAllowed'
    > & {
      spaceId?: string;
      spaceIds?: string[];
      model?: string | null;
      modelProviderId?: string | null;
      approvalMode?: ApprovalMode | null;
      /** Undefined keeps the current colour; null clears it. */
      color?: DotColor | null;
      /** Undefined keeps the current species; null clears it. */
      species?: DotSpecies | null;
      /** Undefined keeps the current gear; null or 'none' clears it. */
      gear?: DotGear | null;
      /** Undefined keeps the current choice. */
      notesProposals?: boolean;
    },
  ): Dot {
    const current = this.dot(id);
    if (!current) throw new Error('Dot not found.');
    const defaultSpace = patch.spaceId ?? current.spaceId;
    const spaceIds = patch.spaceIds ?? current.spaceIds;
    this.validateSpaceAccess(defaultSpace, spaceIds);
    const model =
      patch.model === undefined ? (current.model ?? null) : patch.model;
    const modelProviderId =
      patch.modelProviderId === undefined
        ? (current.modelProviderId ?? null)
        : patch.modelProviderId;
    const approvalMode =
      patch.approvalMode ?? current.approvalMode ?? 'sensitive';
    const color =
      patch.color === undefined ? (current.color ?? null) : patch.color;
    const species =
      patch.species === undefined ? (current.species ?? null) : patch.species;
    const gearChoice =
      patch.gear === undefined ? (current.gear ?? null) : patch.gear;
    const gear = gearChoice === 'none' ? null : gearChoice;
    const notesProposals =
      patch.notesProposals ?? current.notesProposals ?? false;
    this.db.exec('BEGIN');
    try {
      this.db
        .prepare(
          // Whoever writes another role here is the owner, unless setRoleAuthor says something else.
          'UPDATE dots SET name=?, wroteAfter=CASE WHEN instructions=? THEN wroteAfter END, roleBy=CASE WHEN instructions=? THEN roleBy END, instructions=?, researchAllowed=?, memoryAllowed=?, model=?, approvalMode=?, modelProviderId=?, color=?, species=?, gear=?, notesProposals=? WHERE id=?',
        )
        .run(
          patch.name,
          patch.instructions,
          patch.instructions,
          patch.instructions,
          +patch.researchAllowed,
          +patch.memoryAllowed,
          model,
          approvalMode,
          modelProviderId,
          color,
          species,
          gear,
          +notesProposals,
          id,
        );
      this.db
        .prepare('UPDATE dots SET spaceId=? WHERE id=?')
        .run(defaultSpace, id);
      this.db.prepare('DELETE FROM dot_spaces WHERE dotId=?').run(id);
      for (const space of new Set(spaceIds))
        this.db.prepare('INSERT INTO dot_spaces VALUES (?, ?)').run(id, space);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.dot(id)!;
  }
  /**
   * Saves the agent address and, when `auth` is a string, seals the authorization header.
   * `auth` undefined keeps the saved header. Null clears it. A null endpoint clears both.
   */
  setAgentEndpoint(
    id: string,
    endpoint: string | null,
    auth: string | null | undefined,
  ): Dot {
    if (!this.dot(id)) throw new Error('Dot not found.');
    const existing = this.db
      .prepare('SELECT agentAuth FROM dots WHERE id=?')
      .get(id) as { agentAuth: string | null } | undefined;
    const sealed = !endpoint
      ? null
      : auth === undefined
        ? (existing?.agentAuth ?? null)
        : auth
          ? seal(this.connectorKey, auth, `${id}:agentAuth`)
          : null;
    this.db
      .prepare('UPDATE dots SET agentEndpoint=?, agentAuth=? WHERE id=?')
      .run(endpoint, sealed, id);
    return this.dot(id)!;
  }
  /** The authorization header for a dial, or undefined when none is saved. */
  openAgentAuth(id: string): string | undefined {
    const row = this.db
      .prepare('SELECT agentAuth FROM dots WHERE id=?')
      .get(id) as { agentAuth: string | null } | undefined;
    if (!row?.agentAuth) return undefined;
    return open(this.connectorKey, row.agentAuth, `${id}:agentAuth`);
  }
  /** True when a header is stored but cannot be opened with this key. */
  agentAuthUnreadable(id: string): boolean {
    const row = this.db
      .prepare('SELECT agentAuth FROM dots WHERE id=?')
      .get(id) as { agentAuth: string | null } | undefined;
    return !!row?.agentAuth && !this.openAgentAuth(id);
  }
  /** Pauses or resumes one Dot: a paused Dot starts no turns and its background work waits. */
  setDotPaused(id: string, paused: boolean): Dot {
    if (!this.dot(id)) throw new Error('Dot not found.');
    this.db.prepare('UPDATE dots SET paused=? WHERE id=?').run(+paused, id);
    // Whoever resumes a Dot that was there for one job, after its end, wants it to stay.
    if (!paused && this.temporary.get(id)?.endedAt) this.temporary.keep(id);
    return this.dot(id)!;
  }
  /** The Dots whose work waits: paused ones, and deleted ones. */
  pausedDotIds(): string[] {
    return this.db
      .prepare('SELECT id FROM dots WHERE paused=1 OR deletedAt IS NOT NULL')
      .all()
      .map((row) => String(row.id));
  }
  conversations(): Conversation[] {
    return this.db
      .prepare(
        `SELECT id, dotId, ownerId, title, createdAt, branchedFromThreadId, branchedFromMessageId, teamId FROM thread_bindings
         WHERE ownerId=? AND dotId ${NOT_DELETED} ORDER BY createdAt DESC`,
      )
      .all(this.ownerId)
      .map(
        ({ branchedFromThreadId, branchedFromMessageId, teamId, ...row }) => ({
          ...(row as unknown as Conversation),
          ...(typeof teamId === 'string' ? { teamId } : {}),
          ...(typeof branchedFromThreadId === 'string'
            ? {
                branchedFrom: {
                  threadId: branchedFromThreadId,
                  messageId:
                    typeof branchedFromMessageId === 'string'
                      ? branchedFromMessageId
                      : null,
                },
              }
            : {}),
        }),
      );
  }
  /** Everything in `run` is written, or nothing of it. */
  transaction<T>(run: () => T): T {
    if (this.db.isTransaction) return run();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = run();
      this.db.exec('COMMIT');
      return value;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  bindThread(id: string, dotId: string, title: string): Conversation {
    const dot = this.dot(dotId);
    if (!dot) throw new Error('Dot not found.');
    const value: Conversation = {
      id,
      dotId,
      ownerId: this.ownerId,
      title,
      createdAt: Date.now(),
    };
    this.db
      .prepare(
        'INSERT INTO thread_bindings (id, dotId, ownerId, title, createdAt) VALUES (?, ?, ?, ?, ?)',
      )
      .run(id, dotId, this.ownerId, title, value.createdAt);
    return value;
  }
  /**
   * Binds a branch of `source` for the same Dot, recording where it came from, and copies the
   * source's participants when the group chat's table exists. One transaction; the chat history is
   * copied before this by thread-branch.ts.
   */
  bindBranch(
    id: string,
    source: Conversation,
    messageId: string | null,
    title: string,
  ): Conversation {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const value = this.bindThread(id, source.dotId, title);
      this.db
        .prepare(
          'UPDATE thread_bindings SET branchedFromThreadId=?, branchedFromMessageId=? WHERE id=?',
        )
        .run(source.id, messageId, id);
      copyThreadRows(this.db, 'thread_participants', source.id, id);
      copyThreadRows(this.db, 'attachments', source.id, id);
      this.outsideText.carry(source.id, id);
      this.db.exec('COMMIT');
      return { ...value, branchedFrom: { threadId: source.id, messageId } };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  /** Binds a chat from another assistant to a Dot, with the day it began there. */
  bindImport(
    id: string,
    dotId: string,
    source: ImportSource,
    chat: { sourceId: string; title: string; createdAt: number },
  ) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.bindThread(id, dotId, chat.title);
      this.db
        .prepare('UPDATE thread_bindings SET createdAt=? WHERE id=?')
        .run(chat.createdAt, id);
      this.imports.add(source, chat.sourceId, id);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  /** The owner's conversation; with `dotId`, only when that Dot is its host or a participant. */
  requireThread(id: string, dotId?: string): Conversation {
    const thread = this.conversations().find((thread) => thread.id === id);
    if (
      !thread ||
      (dotId &&
        thread.dotId !== dotId &&
        !this.participants.has(thread.id, dotId))
    )
      throw new Error('Conversation does not belong to this Dot and owner.');
    return thread;
  }
  /** The host Dot and the participants of a conversation, host first. */
  threadMembers(id: string): string[] {
    const thread = this.requireThread(id);
    return [
      thread.dotId,
      ...this.participants
        .list(id)
        .map((row) => row.dotId)
        .filter((dotId) => dotId !== thread.dotId),
    ];
  }
  renameThread(id: string, title: string): Conversation {
    this.requireThread(id);
    this.db
      .prepare('UPDATE thread_bindings SET title=? WHERE id=? AND ownerId=?')
      .run(title, id, this.ownerId);
    return this.requireThread(id);
  }
  /**
   * Ids of conversations that something other than chat history points at: a
   * page conversation, a scheduled task, a call receipt, a pinned message or an inbox item.
   * Such a conversation is never "empty" even before its first message is stored.
   */
  linkedThreadIds(): Set<string> {
    const rows = this.db
      .prepare(
        `SELECT threadId FROM task_threads
         UNION SELECT threadId FROM page_threads
         UNION SELECT threadId FROM calls
         UNION SELECT threadId FROM pinned_messages
         UNION SELECT threadId FROM bookmarks
         UNION SELECT threadId FROM inbox_items`,
      )
      .all();
    return new Set(rows.map((row) => String(row.threadId)));
  }
  /** A call that has not ended and is recent enough to still be live. */
  hasLiveCall(threadId: string, now = Date.now()): boolean {
    return !!this.db
      .prepare(
        'SELECT 1 FROM calls WHERE threadId=? AND endedAt IS NULL AND startedAt>?',
      )
      .get(threadId, now - LIVE_CALL_MS);
  }
  /** At the start no call can go on: the process that held its line is gone. */
  closeOpenCalls(why: string) {
    this.db
      .prepare(
        "UPDATE calls SET status='failed', error=?, endedAt=? WHERE endedAt IS NULL",
      )
      .run(why, Date.now());
  }
  /**
   * Removes a conversation and everything that exists only because of it:
   * its binding, page-conversation link and review receipts, capture, task
   * binding (the tasks themselves stay) and call receipts. Pages keep their
   * content but forget which conversation produced them.
   */
  deleteThread(id: string) {
    this.requireThread(id);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.removeThread(id);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  private removeThread(id: string) {
    for (const sql of [
      'DELETE FROM calls WHERE threadId=?',
      'DELETE FROM captures WHERE threadId=?',
      'DELETE FROM by_heart WHERE taskId IN (SELECT taskId FROM task_threads WHERE threadId=?)',
      'DELETE FROM task_threads WHERE threadId=?',
      'DELETE FROM page_threads WHERE threadId=?',
      'DELETE FROM page_reviews WHERE threadId=?',
      'UPDATE pages SET sourceThreadId=NULL WHERE sourceThreadId=?',
      'UPDATE space_files SET sourceThreadId=NULL WHERE sourceThreadId=?',
      'DELETE FROM approvals WHERE threadId=?',
      'DELETE FROM handoffs WHERE threadId=?',
      'DELETE FROM resume_markers WHERE threadId=?',
      'DELETE FROM trigger_events WHERE triggerId IN (SELECT id FROM triggers WHERE threadId=?)',
      'DELETE FROM triggers WHERE threadId=?',
      'DELETE FROM computer_frames WHERE threadId=?',
      'DELETE FROM thread_participants WHERE threadId=?',
      'DELETE FROM pinned_messages WHERE threadId=?',
      'DELETE FROM bookmarks WHERE threadId=?',
      'DELETE FROM chat_summaries WHERE threadId=?',
      'DELETE FROM imported_chats WHERE threadId=?',
      'DELETE FROM inbox_items WHERE threadId=?',
      'UPDATE reminders SET threadId=NULL WHERE threadId=?',
      'DELETE FROM voice_notes WHERE threadId=?',
      'DELETE FROM assumptions WHERE threadId=?',
      'DELETE FROM receipts WHERE threadId=?',
      'DELETE FROM space_changes WHERE threadId=?',
      'DELETE FROM held_actions WHERE threadId=?',
      'DELETE FROM outside_text WHERE threadId=?',
      'DELETE FROM team_run_steps WHERE runId IN (SELECT id FROM team_runs WHERE threadId=?)',
      'DELETE FROM team_runs WHERE threadId=?',
    ])
      this.db.prepare(sql).run(id);
    this.brief.forgetThread(id);
    this.attachments.deleteThread(id);
    this.db
      .prepare('DELETE FROM thread_bindings WHERE id=? AND ownerId=?')
      .run(id, this.ownerId);
  }
  bindTask(taskId: string, threadId: string) {
    this.requireThread(threadId);
    this.db
      .prepare('INSERT INTO task_threads VALUES (?, ?)')
      .run(taskId, threadId);
  }
  /** Forgets everything about a task that was deleted. */
  forgetTask(taskId: string) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      for (const table of ['by_heart', 'run_usage', 'task_threads'])
        this.db.prepare(`DELETE FROM ${table} WHERE taskId=?`).run(taskId);
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }
  /** Task ids bound to any of the threads, or to any conversation of any of the Dots. */
  taskIdsFor(exclusions: { threadIds: string[]; dotIds: string[] }): string[] {
    const { threadIds, dotIds } = exclusions;
    if (!threadIds.length && !dotIds.length) return [];
    const marks = (values: string[]) => values.map(() => '?').join(', ');
    return this.db
      .prepare(
        `SELECT taskId FROM task_threads WHERE threadId IN (${marks(threadIds)})
         OR threadId IN (SELECT id FROM thread_bindings WHERE dotId IN (${marks(dotIds)}))`,
      )
      .all(...threadIds, ...dotIds)
      .map((row) => String(row.taskId));
  }
  /** The scheduled task bound to a conversation, if any. */
  threadTask(threadId: string): string | undefined {
    return this.threadTasks(threadId)[0];
  }
  /** Every scheduled task bound to a conversation. */
  threadTasks(threadId: string): string[] {
    return this.db
      .prepare('SELECT taskId FROM task_threads WHERE threadId=?')
      .all(threadId)
      .map((row) => String(row.taskId));
  }
  /** The Dot whose conversation a task runs in. */
  taskDot(taskId: string): string | undefined {
    const row = this.db
      .prepare(
        `SELECT b.dotId FROM task_threads t JOIN thread_bindings b ON b.id=t.threadId
         WHERE t.taskId=? AND b.ownerId=?`,
      )
      .get(taskId, this.ownerId);
    return typeof row?.dotId === 'string' ? row.dotId : undefined;
  }
  taskThread(taskId: string): string | undefined {
    const row = this.db
      .prepare('SELECT threadId FROM task_threads WHERE taskId=?')
      .get(taskId);
    return typeof row?.threadId === 'string' ? row.threadId : undefined;
  }
  calls(threadId?: string): CallReceipt[] {
    if (threadId) this.requireThread(threadId);
    return this.db
      .prepare(
        `SELECT * FROM calls ${threadId ? 'WHERE threadId=?' : ''} ORDER BY startedAt DESC`,
      )
      .all(...(threadId ? [threadId] : [])) as unknown as CallReceipt[];
  }
  createCall(threadId: string): CallReceipt {
    this.requireThread(threadId);
    const call: CallReceipt = {
      id: randomUUID(),
      threadId,
      startedAt: Date.now(),
      endedAt: null,
      status: 'connecting',
      transcript: '',
      error: null,
    };
    this.db
      .prepare(
        'INSERT INTO calls(id, threadId, startedAt, endedAt, status, transcript, error) VALUES (?, ?, ?, NULL, ?, ?, NULL)',
      )
      .run(call.id, threadId, call.startedAt, call.status, '');
    return call;
  }
  call(id: string): CallReceipt {
    const call = this.calls().find((call) => call.id === id);
    if (!call) throw new Error('Call not found.');
    this.requireThread(call.threadId);
    return call;
  }
  setCall(
    id: string,
    status: CallReceipt['status'],
    transcript: string,
    error: string | null = null,
  ) {
    const call = this.call(id);
    if (call.endedAt) return call;
    this.db
      .prepare(
        'UPDATE calls SET status=?, transcript=?, error=?, endedAt=? WHERE id=?',
      )
      .run(
        status,
        transcript,
        error,
        status === 'ended' || status === 'failed' ? Date.now() : null,
        id,
      );
    return this.call(id);
  }
  saveLateTranscript(id: string, transcript: string) {
    this.call(id);
    return (
      this.db
        .prepare(
          "UPDATE calls SET transcript=? WHERE id=? AND transcript='' AND endedAt IS NOT NULL",
        )
        .run(transcript, id).changes > 0
    );
  }
  anchorCall(id: string, anchor: string | undefined) {
    this.call(id);
    this.db
      .prepare('UPDATE calls SET anchorMessageId=? WHERE id=?')
      .run(anchor ?? null, id);
  }
  setCallError(id: string, error: string | null) {
    this.call(id);
    this.db.prepare('UPDATE calls SET error=? WHERE id=?').run(error, id);
  }
  saveCapture(threadId: string, value: unknown) {
    this.requireThread(threadId);
    this.db
      .prepare(
        'INSERT INTO captures VALUES (?, ?) ON CONFLICT(threadId) DO UPDATE SET value=excluded.value',
      )
      .run(threadId, JSON.stringify(value));
  }
  capture(threadId: string): unknown {
    this.requireThread(threadId);
    const row = this.db
      .prepare('SELECT value FROM captures WHERE threadId=?')
      .get(threadId);
    return typeof row?.value === 'string' ? JSON.parse(row.value) : null;
  }
}
