// What model use costs. Prices come from the owner; FullDots asks no pricing service. A part that is not
// known is said to be unknown and never counted as zero.

export interface TokenCount {
  /** All input, with what the provider had cached. */
  input: number;
  cachedInput: number;
  output: number;
}

export interface ModelIdentity {
  providerId: string;
  providerName: string;
  model: string;
  /** Runs on the owner's computer, which costs nothing unless the owner enters a price. */
  local: boolean;
}

/** What one model used, for example in a turn. */
export type ModelTokens = ModelIdentity & TokenCount;

/** US dollars per million tokens. */
export interface ModelPrice {
  input: number;
  /** Null: the same as other input. */
  cachedInput: number | null;
  output: number;
}

export interface Cost {
  /** US dollars for the part with a price; null when no part has one. */
  amount: number | null;
  /** Tokens of models without a price, and from before FullDots kept the model. */
  unpricedTokens: number;
  /** Turns whose provider did not say what they used. */
  unreportedTurns: number;
}

/** One model the Dots used in the last 30 days. */
export interface ModelSpend extends ModelIdentity {
  tokens: TokenCount;
  /** What the owner entered. */
  price: ModelPrice | null;
  /** US dollars; null without a price. */
  cost: number | null;
}

export const FREE: ModelPrice = { input: 0, cachedInput: 0, output: 0 };

export const costOf = (tokens: TokenCount, price: ModelPrice): number =>
  ((tokens.input - tokens.cachedInput) * price.input +
    tokens.cachedInput * (price.cachedInput ?? price.input) +
    tokens.output * price.output) /
  1_000_000;

/** "950", "12k" or "1.5M". */
export const tokenText = (value: number) =>
  value >= 1_000_000
    ? `${Number((value / 1_000_000).toFixed(value >= 10_000_000 ? 0 : 1))}M`
    : value >= 1000
      ? `${Math.round(value / 1000)}k`
      : String(value);

const dollars = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
});

/** An estimate in words: "about $1.20", "at least $1.20" when a part is not known, or "cost unknown". */
export function costText({
  amount,
  unpricedTokens,
  unreportedTurns,
}: Cost): string {
  const complete = !unpricedTokens && !unreportedTurns;
  if (amount === null || (!complete && amount < 0.01)) return 'cost unknown';
  if (!complete) return `at least ${dollars.format(amount)}`;
  if (!amount) return 'no cost';
  return amount < 0.01 ? 'under $0.01' : `about ${dollars.format(amount)}`;
}
