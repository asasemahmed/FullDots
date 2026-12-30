// The logos of model providers, and of the companies that make the models they serve.
import { Box, Server } from 'lucide-react';
import { BrandLogo, glyph, logo, type BrandMark } from './brands/BrandLogo';

/** Keyed by preset id. */
const MARKS: Record<string, BrandMark> = {
  openai: logo('openai'),
  chatgpt: logo('openai'),
  anthropic: logo('anthropic'),
  gemini: logo('gemini'),
  opencode: logo('opencode'),
  'opencode-go': logo('opencode'),
  openrouter: logo('openrouter'),
  groq: logo('groq'),
  mistral: logo('mistral'),
  deepseek: logo('deepseek'),
  xai: logo('xai'),
  together: logo('together'),
  fireworks: logo('fireworks'),
  cerebras: logo('cerebras'),
  ollama: logo('ollama'),
  lmstudio: logo('lmstudio'),
  custom: glyph(Server),
};

/** The mark for a preset id; anything unknown looks like a custom server. */
export function modelMark(presetId?: string | null): BrandMark {
  return (presetId && MARKS[presetId]) || MARKS.custom!;
}

/** Providers that serve the models of many makers: a list there says who made each model. */
const MANY_MAKERS = new Set([
  'openrouter',
  'opencode',
  'opencode-go',
  'groq',
  'together',
  'fireworks',
  'cerebras',
  'ollama',
  'lmstudio',
  'custom',
]);
export const servesManyMakers = (presetId?: string | null) =>
  !presetId || MANY_MAKERS.has(presetId);

/** The maker as the providers write it in front of a model: "meta-llama/llama-3.3-70b". */
const VENDORS: Record<string, string> = {
  anthropic: 'claude',
  openai: 'openai',
  google: 'google',
  'meta-llama': 'meta',
  mistralai: 'mistral',
  deepseek: 'deepseek',
  'deepseek-ai': 'deepseek',
  'x-ai': 'xai',
  qwen: 'qwen',
  moonshotai: 'kimi',
  'z-ai': 'zai',
  'zai-org': 'zai',
  minimax: 'minimax',
  minimaxai: 'minimax',
  nvidia: 'nvidia',
  microsoft: 'microsoft',
  cohere: 'cohere',
  perplexity: 'perplexity',
};
/** How the name of a model starts, for each maker. */
const FAMILIES: [RegExp, string][] = [
  [/^claude/, 'claude'],
  [/^(gpt|chatgpt|codex|o[134](-|$))/, 'openai'],
  [/^gemini/, 'gemini'],
  [/^gemma/, 'google'],
  [/^(meta-)?llama/, 'meta'],
  [
    /^(open-)?(mistral|mixtral|codestral|devstral|ministral|magistral|pixtral)/,
    'mistral',
  ],
  [/^deepseek/, 'deepseek'],
  [/^grok/, 'xai'],
  [/^(qwen|qwq)/, 'qwen'],
  [/^(kimi|moonshot)/, 'kimi'],
  [/^glm/, 'zai'],
  [/^minimax/, 'minimax'],
  [/^nemotron/, 'nvidia'],
  [/^phi[-\d]/, 'microsoft'],
  [/^command/, 'cohere'],
  [/^sonar/, 'perplexity'],
];

/**
 * Who made a model, from its id. Only the maker in front of it or the start of its own name counts:
 * "hermes-3-llama-3.1" was built on Llama, but Meta did not make it.
 */
export function modelMaker(model: string): string | undefined {
  const parts = model.toLowerCase().split('/');
  const name = parts.at(-1)!;
  if (name.startsWith('gemini')) return 'gemini';
  const vendor = parts.length > 1 ? VENDORS[parts.at(-2)!] : undefined;
  return vendor ?? FAMILIES.find(([family]) => family.test(name))?.[1];
}

/** A provider's logo. With `model`, the logo of who made that model, where its id tells. */
export function ModelLogo({
  presetId,
  model,
  size = 40,
  plain,
}: {
  presetId?: string | null;
  model?: string;
  size?: number;
  plain?: boolean;
}) {
  const maker = model ? modelMaker(model) : undefined;
  return (
    <BrandLogo
      mark={maker ? logo(maker) : modelMark(presetId)}
      size={size}
      plain={plain}
      className="model-logo"
      preset={presetId ?? 'custom'}
    />
  );
}

/** The maker of a model, small and without a tile, for a line in a list of models. */
export function MakerLogo({
  model,
  size = 18,
}: {
  model: string;
  size?: number;
}) {
  const maker = modelMaker(model);
  return (
    <BrandLogo mark={maker ? logo(maker) : glyph(Box)} size={size} plain />
  );
}
