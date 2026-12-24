// The prices the owner entered, per provider and model. They stay when a provider is deleted, because the
// months in which it was used still have a cost.
import type { DatabaseSync } from 'node:sqlite';
import type { ModelPrice } from '../../shared/costs.js';

export class PriceStore {
  constructor(private db: DatabaseSync) {
    db.exec(`CREATE TABLE IF NOT EXISTS model_prices(providerId TEXT NOT NULL, model TEXT NOT NULL,
      input REAL NOT NULL, cachedInput REAL, output REAL NOT NULL, PRIMARY KEY(providerId, model))`);
  }

  get(providerId: string, model: string): ModelPrice | null {
    const row = this.db
      .prepare(
        'SELECT input, cachedInput, output FROM model_prices WHERE providerId=? AND model=?',
      )
      .get(providerId, model);
    return row
      ? {
          input: Number(row.input),
          cachedInput:
            row.cachedInput === null ? null : Number(row.cachedInput),
          output: Number(row.output),
        }
      : null;
  }

  /** Null removes the price. */
  set(providerId: string, model: string, price: ModelPrice | null) {
    if (!price)
      this.db
        .prepare('DELETE FROM model_prices WHERE providerId=? AND model=?')
        .run(providerId, model);
    else
      this.db
        .prepare(
          `INSERT INTO model_prices(providerId, model, input, cachedInput, output) VALUES (?,?,?,?,?)
           ON CONFLICT(providerId, model) DO UPDATE SET input=excluded.input,
             cachedInput=excluded.cachedInput, output=excluded.output`,
        )
        .run(providerId, model, price.input, price.cachedInput, price.output);
  }
}
