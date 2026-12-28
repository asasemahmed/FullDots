// The prices the owner enters for the models their Dots use. FullDots has no price list of its own.
import { useState, type FormEvent } from 'react';
import {
  costText,
  tokenText,
  type ModelPrice,
  type ModelSpend,
} from '../../shared/costs';
import { api } from '../api';
import { MakerLogo } from '../model-logos';
import './costs.css';

const FIELDS = [
  ['input', 'Input'],
  ['cachedInput', 'Cached input'],
  ['output', 'Output'],
] as const;
type Texts = Record<(typeof FIELDS)[number][0], string>;

const textsOf = (price: ModelPrice | null): Texts => ({
  input: String(price?.input ?? ''),
  cachedInput: String(price?.cachedInput ?? ''),
  output: String(price?.output ?? ''),
});

/** What the owner typed as a price: null when all is empty, undefined when it is not a price. */
export function priceFrom(texts: Texts): ModelPrice | null | undefined {
  const [input, cachedInput, output] = FIELDS.map(([key]) => {
    const text = texts[key].trim().replace(',', '.');
    return text ? Number(text) : null;
  });
  if (input === null && cachedInput === null && output === null) return null;
  const right = (value: number | null) =>
    value === null || (value >= 0 && value <= 100_000);
  return input !== null &&
    output !== null &&
    [input, cachedInput, output].every(right)
    ? { input, cachedInput, output }
    : undefined;
}

const spent = ({ cost, local, price }: ModelSpend) =>
  local && !price
    ? 'runs on your computer'
    : costText({
        amount: cost,
        unpricedTokens: 0,
        unreportedTurns: 0,
      });

function PriceRow({
  spend,
  onSaved,
}: {
  spend: ModelSpend;
  onSaved: () => void;
}) {
  const { providerId, providerName, model, tokens, price } = spend;
  const [texts, setTexts] = useState(() => textsOf(price));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const saved = textsOf(price);
  const changed = FIELDS.some(([key]) => texts[key] !== saved[key]);
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const next = priceFrom(texts);
    if (next === undefined)
      return setError('Enter a price for input and one for output.');
    setBusy(true);
    setError('');
    try {
      await api('/usage/prices', 'PUT', { providerId, model, price: next });
      setTexts(textsOf(next));
      onSaved();
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : 'Could not save that.',
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <li>
      <form
        className="price-row"
        aria-label={`Price of ${model}`}
        onSubmit={(event) => void save(event)}
      >
        <span className="price-model">
          <MakerLogo model={model} />
          <strong>{model}</strong>
          <small>
            {providerName} · {tokenText(tokens.input + tokens.output)} tokens ·{' '}
            {spent(spend)}
          </small>
        </span>
        {FIELDS.map(([key, label]) => (
          <label key={key}>
            <span>{label}</span>
            <input
              type="text"
              inputMode="decimal"
              placeholder={key === 'cachedInput' ? 'same' : '$'}
              value={texts[key]}
              disabled={busy}
              onChange={(event) =>
                setTexts({ ...texts, [key]: event.target.value })
              }
            />
          </label>
        ))}
        <button
          type="submit"
          className="ghost-button"
          disabled={busy || !changed}
        >
          Save
        </button>
        {error && (
          <span className="usage-error" role="alert">
            {error}
          </span>
        )}
      </form>
    </li>
  );
}

export function ModelPrices({
  models,
  onSaved,
}: {
  models: readonly ModelSpend[];
  onSaved: () => void;
}) {
  if (!models.length) return null;
  const missing = models.filter((model) => model.cost === null).length;
  return (
    <details className="model-prices">
      <summary>
        Model prices
        {missing > 0 && (
          <span className="model-prices-missing">
            {missing === 1
              ? '1 model without a price'
              : `${missing} models without a price`}
          </span>
        )}
      </summary>
      <p className="automations-hint">
        In US dollars per million tokens, from the price list of your provider.
        FullDots works out the costs above from them, also for earlier days. The
        models are those your Dots used in the last 30 days.
      </p>
      <ul>
        {models.map((spend) => (
          <PriceRow
            key={`${spend.providerId}:${spend.model}`}
            spend={spend}
            onSaved={onSaved}
          />
        ))}
      </ul>
    </details>
  );
}
