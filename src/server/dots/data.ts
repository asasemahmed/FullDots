// Every column that names a Dot, and what becomes of it when a deleted Dot goes for good. A new table with a
// Dot in it has to be listed here: tests/deleting-dots.test.ts looks through the whole database for them.
import type { DatabaseSync } from 'node:sqlite';

export type Fate =
  /** The row goes with the Dot. */
  | 'goes'
  /** The row stays, without the Dot. */
  | 'forgets'
  /** The row stays as it is, and this is why. */
  | { stays: string };

const OTHER_CHAT = 'It is part of a chat of another Dot.';
const UNDO = 'What the Dot changed is still there, and can be undone.';

export const DOT_COLUMNS: Readonly<Record<string, Fate>> = {
  'action_audit.dotId': 'goes',
  'approvals.dotId': 'goes',
  'approved_facts.dotId': 'goes',
  'assumptions.dotId': 'goes',
  'channel_threads.dotId': 'goes',
  'chat_runs.agentId': { stays: OTHER_CHAT },
  'chat_threads.agentId': { stays: OTHER_CHAT },
  'coding_agent_settings.dotId': 'goes',
  'coding_sessions.dotId': 'goes',
  'computer_audit.dotId': 'goes',
  'computer_frames.dotId': 'goes',
  'computer_permissions.dotId': 'goes',
  'connector_asks.dotId': {
    stays: 'The connector stays, and that a Dot asked for it.',
  },
  'delegations.childDotId': { stays: OTHER_CHAT },
  'delegations.parentDotId': { stays: OTHER_CHAT },
  'dot_budgets.dotId': 'goes',
  'dot_connectors.dotId': 'goes',
  'dot_note_versions.dotId': 'goes',
  'dot_notes.dotId': 'goes',
  'dot_rules.dotId': 'goes',
  'dot_skills.dotId': 'goes',
  'dot_spaces.dotId': 'goes',
  'dot_teams.delegateId': 'goes',
  'dot_teams.dotId': 'goes',
  'dot_usage.dotId': 'goes',
  'dots.createdBy': 'forgets',
  'dots.roleBy': 'forgets',
  'handoffs.dotId': 'goes',
  'held_actions.dotId': 'goes',
  'inbox_items.dotId': 'goes',
  'managed_changes.dotId': { stays: UNDO },
  'managed_changes.dotName': { stays: UNDO },
  'model_usage.dotId': {
    stays: 'It holds numbers only, and the costs of past months stay right.',
  },
  'page_threads.dotId': 'goes',
  'page_versions.author': { stays: 'Pages stay, with their history.' },
  'pages.author': { stays: 'Pages stay.' },
  'practice_jobs.dotId': 'goes',
  'prompts.dotId': { stays: 'The owner wrote it, and can use it elsewhere.' },
  'reminders.dotId': 'forgets',
  'resume_markers.dotId': 'goes',
  'tasks.createdBy': 'forgets',
  'team_members.dotId': 'goes',
  'team_run_steps.dotId': { stays: OTHER_CHAT },
  'team_runs.reviewerDotId': { stays: OTHER_CHAT },
  'team_space_grants.dotId': 'goes',
  'teams.leadDotId': { stays: 'The team is archived, and can be read.' },
  'teams.reviewerDotId': 'forgets',
  'temporary_dots.dotId': 'goes',
  'thread_authors.agentId': { stays: OTHER_CHAT },
  'thread_bindings.dotId': 'goes',
  'thread_participants.dotId': 'goes',
  'triggers.dotId': 'goes',
  'trusted_sources.dotId': 'goes',
  'voice_notes.dotId': 'goes',
};

/** What hangs on a row that goes: [its table, its column, the table and column of the row]. */
const HANGS_ON = [
  ['channel_outbox', 'threadId', 'channel_threads'],
  ['practice_tries', 'jobId', 'practice_jobs'],
  ['trigger_events', 'triggerId', 'triggers'],
] as const;

/** Removes a Dot, whose chats are gone already, from every table. Runs inside a transaction. */
export function eraseDotRows(db: DatabaseSync, dotId: string) {
  const tables = new Set(
    db
      .prepare("SELECT name FROM sqlite_master WHERE type='table'")
      .all()
      .map(({ name }) => String(name)),
  );
  for (const [table, column, parent] of HANGS_ON)
    if (tables.has(table) && tables.has(parent))
      db.prepare(
        `DELETE FROM ${table} WHERE ${column} IN (SELECT id FROM ${parent} WHERE dotId=?)`,
      ).run(dotId);
  for (const [name, fate] of Object.entries(DOT_COLUMNS)) {
    const [table, column] = name.split('.') as [string, string];
    if (typeof fate === 'object' || !tables.has(table)) continue;
    db.prepare(
      fate === 'goes'
        ? `DELETE FROM ${table} WHERE ${column}=?`
        : `UPDATE ${table} SET ${column}=NULL WHERE ${column}=?`,
    ).run(dotId);
  }
  db.prepare('DELETE FROM dots WHERE id=?').run(dotId);
}
