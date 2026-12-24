// Counts what the model calls of a turn used. Each call is counted when it ends, so a turn that is stopped
// or fails later still counts what it had used by then.
import { defineChatMiddleware } from '@tanstack/ai';
import type { BaseEvent } from '@ag-ui/core';
import type {
  ModelIdentity,
  ModelTokens,
  TokenCount,
} from '../../shared/costs.js';
import type { ResolvedModel } from '../model-providers.js';

export const identityOf = (
  resolved: Pick<
    ResolvedModel,
    'providerId' | 'providerName' | 'model' | 'preset'
  >,
): ModelIdentity => ({
  providerId: resolved.providerId,
  providerName: resolved.providerName,
  model: resolved.model,
  local: !!resolved.preset.local,
});

export class TurnUsage {
  private tokens?: TokenCount;
  private over = false;

  constructor(
    private model: ModelIdentity,
    /** Gets one entry per model, and none when the provider did not say what it used. */
    private record: (used: ModelTokens[]) => void,
  ) {}

  readonly middleware = defineChatMiddleware({
    name: 'usage',
    onUsage: (_ctx, usage) => {
      const { input, cachedInput, output } = this.tokens ?? {
        input: 0,
        cachedInput: 0,
        output: 0,
      };
      this.tokens = {
        input: input + usage.promptTokens,
        cachedInput:
          cachedInput + (usage.promptTokensDetails?.cachedTokens ?? 0),
        output: output + usage.completionTokens,
      };
    },
  });

  /** The turn is over. One that did not finish and used nothing we know of is not counted. */
  end(finished: boolean) {
    if (this.over || !(this.tokens || finished)) return;
    this.over = true;
    try {
      this.record(this.tokens ? [{ ...this.model, ...this.tokens }] : []);
    } catch (error) {
      console.error(
        'Usage could not be recorded:',
        error instanceof Error ? error.message : 'unknown error',
      );
    }
  }
}

/** Sums the AG-UI `usage` list a finished run carries; null when the provider sent none. */
export function runUsage(event: BaseEvent): TokenCount | null {
  const list = (event as { usage?: unknown }).usage;
  if (!Array.isArray(list) || !list.length) return null;
  const sum = (key: string) =>
    (list as Record<string, unknown>[]).reduce(
      (total, item) =>
        total + (typeof item[key] === 'number' ? (item[key] as number) : 0),
      0,
    );
  return {
    input: sum('inputTokens'),
    cachedInput: sum('cachedInputTokens'),
    output: sum('outputTokens'),
  };
}
