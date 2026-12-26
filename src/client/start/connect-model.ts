// What the start page decides, apart from how it looks.
import type {
  ModelInfo,
  ModelPreset,
  ModelProviderView,
} from '../../shared/model-presets';
import type { ModelProvidersData } from '../ModelProviderGallery';

/** The providers shown before "More". */
export const FIRST_KEYS = [
  'openai',
  'anthropic',
  'gemini',
  'openrouter',
  'opencode-go',
  'opencode',
  'groq',
];

export const keyPresets = (presets: ModelPreset[]): ModelPreset[] =>
  presets
    .filter((preset) => preset.keysUrl)
    .sort((a, b) => rank(a.id) - rank(b.id));
const rank = (id: string) => (FIRST_KEYS.indexOf(id) + 1 || 99) - 1;

/**
 * The provider a pasted key belongs to, by how it starts. Some starts are shared ("sk-"): the one
 * chosen stays then, as it does for a key nobody claims. One company can have two of them.
 */
export function providerOfKey(
  value: string,
  chosen: string,
  presets: ModelPreset[],
): string {
  const matches = presets.flatMap((preset) =>
    (preset.keyHint?.prefix ?? [])
      .filter((prefix) => value.trim().startsWith(prefix))
      .map((prefix) => ({
        id: preset.id as string,
        site: preset.baseUrl && new URL(preset.baseUrl).host,
        length: prefix.length,
      })),
  );
  const longest = Math.max(0, ...matches.map(({ length }) => length));
  const best = matches.filter(({ length }) => length === longest);
  const oneSite = new Set(best.map(({ site }) => site)).size === 1;
  return oneSite && !best.some(({ id }) => id === chosen)
    ? best[0]!.id
    : chosen;
}

/** The provider that last answered, when all that is missing is a model. */
export const waitingProvider = ({
  providers,
  defaultModel,
}: ModelProvidersData): ModelProviderView | undefined =>
  defaultModel
    ? undefined
    : providers
        .filter(
          ({ enabled, key, lastError, lastTestedAt, builtIn }) =>
            enabled &&
            !lastError &&
            (lastTestedAt !== null || builtIn) &&
            (key.set || key.kind === 'none'),
        )
        .sort((a, b) => (b.lastTestedAt ?? 0) - (a.lastTestedAt ?? 0))[0];

/** The models that match, those a Dot can work with first. */
export function modelChoices(models: ModelInfo[], query: string): ModelInfo[] {
  const words = query.trim().toLowerCase().split(/\s+/);
  return models
    .filter(({ id, name }) =>
      words.every((word) => `${id} ${name ?? ''}`.toLowerCase().includes(word)),
    )
    .sort((a, b) => Number(a.tools === false) - Number(b.tools === false));
}
