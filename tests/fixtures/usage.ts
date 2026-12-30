import type { ModelTokens } from '../../src/shared/costs.js';

/** What one model used, for `UsageStore.record`. */
export const used = (
  input: number,
  output: number,
  more: Partial<ModelTokens> = {},
): ModelTokens[] => [
  {
    providerId: 'openai',
    providerName: 'OpenAI',
    model: 'big',
    local: false,
    input,
    cachedInput: 0,
    output,
    ...more,
  },
];
