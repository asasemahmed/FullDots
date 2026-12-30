import type { DatabaseSync } from 'node:sqlite';
import type { ModelTokens } from '../shared/costs.js';
import type { DotUsage, UsageDay } from '../shared/types.js';

/** The UTC day a moment belongs to, as `YYYY-MM-DD`. */
export const usageDay = (now = Date.now()) =>
  new Date(now).toISOString().slice(0, 10);

const toDay = (row: Record<string, unknown>): UsageDay => ({
  day: String(row.day),
  inputTokens: Number(row.inputTokens),
  outputTokens: Number(row.outputTokens),
  turns: Number(row.turns),
  unreportedTurns: Number(row.unreportedTurns),
});

/** What one model used, from a row with the columns of `model_usage`. */
export const toModelTokens = (row: Record<string, unknown>): ModelTokens => ({
  providerId: String(row.providerId),
  providerName: String(row.providerName),
  model: String(row.model),
  local: !!row.local,
  input: Number(row.inputTokens),
  cachedInput: Number(row.cachedTokens),
  output: Number(row.outputTokens),
});

/**
 * Tokens each Dot used per UTC day, from the usage providers report at the end of every turn, and the
 * optional daily budget that pauses a Dot's background work. A turn whose provider reports nothing
 * counts as an unreported turn instead of an estimate. The same tokens are also kept per model, which is
 * what their cost is worked out from; days from before that have only the total.
 */
export class UsageStore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS dot_usage(dotId TEXT NOT NULL, day TEXT NOT NULL,
      inputTokens INTEGER NOT NULL DEFAULT 0, outputTokens INTEGER NOT NULL DEFAULT 0,
      turns INTEGER NOT NULL DEFAULT 0, unreportedTurns INTEGER NOT NULL DEFAULT 0,
      warnedAt INTEGER, PRIMARY KEY(dotId, day));
      CREATE TABLE IF NOT EXISTS dot_budgets(dotId TEXT PRIMARY KEY, dailyTokens INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS model_usage(dotId TEXT NOT NULL, day TEXT NOT NULL,
      providerId TEXT NOT NULL, model TEXT NOT NULL, providerName TEXT NOT NULL, local INTEGER NOT NULL,
      inputTokens INTEGER NOT NULL, cachedTokens INTEGER NOT NULL, outputTokens INTEGER NOT NULL,
      PRIMARY KEY(dotId, day, providerId, model));`);
  }

  /**
   * Adds one turn, with what each model used in it; none means that the provider did not say. Returns the
   * Dot's total tokens for that day afterwards.
   */
  record(
    dotId: string,
    used: readonly ModelTokens[],
    now = Date.now(),
  ): number {
    const day = usageDay(now);
    const input = used.reduce((sum, one) => sum + one.input, 0);
    const output = used.reduce((sum, one) => sum + one.output, 0);
    this.db
      .prepare(
        `INSERT INTO dot_usage(dotId, day, inputTokens, outputTokens, turns, unreportedTurns)
         VALUES (?, ?, ?, ?, 1, ?)
         ON CONFLICT(dotId, day) DO UPDATE SET inputTokens=inputTokens+excluded.inputTokens,
           outputTokens=outputTokens+excluded.outputTokens, turns=turns+1,
           unreportedTurns=unreportedTurns+excluded.unreportedTurns`,
      )
      .run(dotId, day, input, output, used.length ? 0 : 1);
    for (const one of used)
      this.db
        .prepare(
          `INSERT INTO model_usage(dotId, day, providerId, model, providerName, local, inputTokens, cachedTokens, outputTokens)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT(dotId, day, providerId, model) DO UPDATE SET providerName=excluded.providerName,
             local=excluded.local, inputTokens=inputTokens+excluded.inputTokens,
             cachedTokens=cachedTokens+excluded.cachedTokens, outputTokens=outputTokens+excluded.outputTokens`,
        )
        .run(
          dotId,
          day,
          one.providerId,
          one.model,
          one.providerName,
          one.local ? 1 : 0,
          one.input,
          one.cachedInput,
          one.output,
        );
    return this.tokensOn(dotId, day);
  }

  /** What each model used from a day on, by one Dot or by all of them. */
  byModel(since: string, dotId: string | null = null): ModelTokens[] {
    return this.db
      .prepare(
        // The newest row gives the name, which the owner may have changed since.
        `SELECT providerId, model, providerName, local, MAX(day), SUM(inputTokens) AS inputTokens,
           SUM(cachedTokens) AS cachedTokens, SUM(outputTokens) AS outputTokens
         FROM model_usage WHERE day>=? AND (? IS NULL OR dotId=?) GROUP BY providerId, model`,
      )
      .all(since, dotId, dotId)
      .map(toModelTokens);
  }

  /** The same, for each Dot and day apart. */
  daily(since: string): (ModelTokens & { dotId: string; day: string })[] {
    return this.db
      .prepare('SELECT * FROM model_usage WHERE day>=? ORDER BY day, dotId')
      .all(since)
      .map((row) => ({
        ...toModelTokens(row),
        dotId: String(row.dotId),
        day: String(row.day),
      }));
  }

  /** Everything a Dot used from a day on, also from before the model was kept. */
  total(
    dotId: string,
    since: string,
  ): { tokens: number; unreportedTurns: number } {
    const row = this.db
      .prepare(
        `SELECT SUM(inputTokens + outputTokens) AS tokens, SUM(unreportedTurns) AS unreportedTurns
         FROM dot_usage WHERE dotId=? AND day>=?`,
      )
      .get(dotId, since);
    return {
      tokens: Number(row?.tokens ?? 0),
      unreportedTurns: Number(row?.unreportedTurns ?? 0),
    };
  }

  tokensOn(dotId: string, day: string): number {
    const row = this.db
      .prepare(
        'SELECT inputTokens + outputTokens AS total FROM dot_usage WHERE dotId=? AND day=?',
      )
      .get(dotId, day);
    return Number(row?.total ?? 0);
  }

  /** True the first time it is called for this Dot and day: the caller sends the warning. */
  claimWarning(dotId: string, now = Date.now()): boolean {
    return (
      this.db
        .prepare(
          'UPDATE dot_usage SET warnedAt=? WHERE dotId=? AND day=? AND warnedAt IS NULL',
        )
        .run(now, dotId, usageDay(now)).changes > 0
    );
  }

  budget(dotId: string): number | null {
    const row = this.db
      .prepare('SELECT dailyTokens FROM dot_budgets WHERE dotId=?')
      .get(dotId);
    return row ? Number(row.dailyTokens) : null;
  }

  setBudget(dotId: string, dailyTokens: number | null) {
    if (dailyTokens === null)
      this.db.prepare('DELETE FROM dot_budgets WHERE dotId=?').run(dotId);
    else
      this.db
        .prepare(
          'INSERT INTO dot_budgets VALUES (?, ?) ON CONFLICT(dotId) DO UPDATE SET dailyTokens=excluded.dailyTokens',
        )
        .run(dotId, Math.round(dailyTokens));
  }

  /** Dots that used their whole daily budget today; their background work waits for tomorrow. */
  overBudgetDots(now = Date.now()): string[] {
    return this.db
      .prepare(
        `SELECT b.dotId FROM dot_budgets b JOIN dot_usage u ON u.dotId=b.dotId AND u.day=?
         WHERE u.inputTokens + u.outputTokens >= b.dailyTokens`,
      )
      .all(usageDay(now))
      .map((row) => String(row.dotId));
  }

  /** Usage of one Dot: today, the current month, and the last `days` days (newest first). */
  summary(dotId: string, now = Date.now(), days = 30): DotUsage {
    const today = usageDay(now);
    const since = usageDay(now - (days - 1) * 86_400_000);
    const rows = this.db
      .prepare(
        'SELECT * FROM dot_usage WHERE dotId=? AND day>=? ORDER BY day DESC',
      )
      .all(dotId, since)
      .map(toDay);
    const month = today.slice(0, 7);
    const sum = (list: UsageDay[]) =>
      list.reduce(
        (total, day) => total + day.inputTokens + day.outputTokens,
        0,
      );
    return {
      dotId,
      today: sum(rows.filter((row) => row.day === today)),
      month: sum(
        this.db
          .prepare('SELECT * FROM dot_usage WHERE dotId=? AND day LIKE ?')
          .all(dotId, `${month}-%`)
          .map(toDay),
      ),
      budget: this.budget(dotId),
      days: rows,
    };
  }

  /** Forgets a deleted Dot. */
  forget(dotId: string) {
    this.db.prepare('DELETE FROM dot_usage WHERE dotId=?').run(dotId);
    this.db.prepare('DELETE FROM model_usage WHERE dotId=?').run(dotId);
    this.db.prepare('DELETE FROM dot_budgets WHERE dotId=?').run(dotId);
  }
}
