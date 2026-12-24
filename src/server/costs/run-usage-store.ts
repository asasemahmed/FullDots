// What each model used in one run of a task. Kept without a price, like all recorded use.
import type { DatabaseSync } from 'node:sqlite';
import type { ModelTokens } from '../../shared/costs.js';
import { toModelTokens } from '../usage-store.js';

export class RunUsageStore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS run_usage(taskId TEXT NOT NULL, runId TEXT NOT NULL,
      providerId TEXT NOT NULL, model TEXT NOT NULL, providerName TEXT NOT NULL, local INTEGER NOT NULL,
      inputTokens INTEGER NOT NULL, cachedTokens INTEGER NOT NULL, outputTokens INTEGER NOT NULL,
      PRIMARY KEY(taskId, runId, providerId, model))`);
  }

  record(taskId: string, runId: string, used: readonly ModelTokens[]) {
    for (const one of used)
      this.db
        .prepare(
          `INSERT OR REPLACE INTO run_usage(taskId, runId, providerId, model, providerName, local, inputTokens, cachedTokens, outputTokens)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        )
        .run(
          taskId,
          runId,
          one.providerId,
          one.model,
          one.providerName,
          one.local ? 1 : 0,
          one.input,
          one.cachedInput,
          one.output,
        );
  }

  ofRun(taskId: string, runId: string): ModelTokens[] {
    return this.db
      .prepare('SELECT * FROM run_usage WHERE taskId=? AND runId=?')
      .all(taskId, runId)
      .map(toModelTokens);
  }
}
