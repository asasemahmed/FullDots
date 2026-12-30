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

/** What one Dot used of one model on one UTC day (`YYYY-MM-DD`). */
export interface DailySpend extends ModelTokens {
  dotId: string;
  day: string;
  /** US dollars; null without a price. */
  cost: number | null;
}

/** The most one run of a task may use. */
export interface RunLimit {
  unit: 'dollars' | 'tokens';
  amount: number;
}

/** What one run used, or runs like it; null where it is not known. */
export interface RunCost {
  ms: number;
  tokens: number | null;
  /** US dollars; null when a model has no price. */
  dollars: number | null;
}

/** What the earlier runs of a task say about its next one. */
export interface RunForecast {
  /** How many runs it is worked out from. */
  runs: number;
  usual: RunCost;
  /** Nine of ten runs stayed below this. */
  high: RunCost;
  /** Models that need a price before there can be dollars. */
  unpriced: string[];
}

export interface TaskCosts {
  /** Null before the first run. */
  forecast: RunForecast | null;
  last: RunCost | null;
  limit: RunLimit | null;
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

const minutesText = (ms: number) => {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return minutes ? `${minutes} min` : 'under a minute';
  const rest = minutes % 60;
  return `${(minutes - rest) / 60} hr${rest ? ` ${rest} min` : ''}`;
};

/** "about $0.35 and 5 min", or tokens where there is no price. */
export function runCostText({ ms, tokens, dollars: amount }: RunCost): string {
  const used =
    amount !== null
      ? costText({ amount, unpricedTokens: 0, unreportedTurns: 0 })
      : tokens !== null
        ? `${tokenText(tokens)} tokens`
        : undefined;
  return [used, minutesText(ms)].filter(Boolean).join(' and ');
}

export function forecastText(forecast: RunForecast | null): string {
  if (!forecast)
    return 'No history yet. After the first run, this says what a run costs and how long it takes.';
  const { runs, usual, high, unpriced } = forecast;
  const [normal, long] = [runCostText(usual), runCostText(high)];
  return [
    `Usually ${normal}${long === normal ? '' : `, at the high end ${long}`}.`,
    runs === 1 ? 'From its only run so far.' : `From its last ${runs} runs.`,
    usual.tokens === null
      ? 'What it uses is not known, because the provider did not say.'
      : unpriced.length
        ? `To see dollars, enter a price for ${unpriced.join(' and ')} under Model prices.`
        : '',
  ]
    .filter(Boolean)
    .join(' ');
}

export const limitText = ({ unit, amount }: RunLimit): string =>
  unit === 'dollars'
    ? dollars.format(amount)
    : `${amount.toLocaleString('en-US')} tokens`;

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
