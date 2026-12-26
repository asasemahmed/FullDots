// Model providers FullDots can talk to. Every preset is reached through its OpenAI-compatible
// chat-completions endpoint; the fields below describe each provider's differences. Models that need
// OpenAI's Responses API are served by src/server/responses-api.
// Facts verified against official docs on 2026-10-09 (see MODEL-PROVIDERS-PLAN.md section 1).

export type ModelPresetId =
  | 'chatgpt'
  | 'openai'
  | 'anthropic'
  | 'gemini'
  | 'openrouter'
  | 'opencode-go'
  | 'opencode-free'
  | 'opencode'
  | 'groq'
  | 'mistral'
  | 'deepseek'
  | 'xai'
  | 'together'
  | 'fireworks'
  | 'cerebras'
  | 'ollama'
  | 'lmstudio'
  | 'custom';

export interface ModelPreset {
  id: ModelPresetId;
  name: string;
  /** One short line for the gallery card. */
  description: string;
  docsUrl: string;
  /** Where to create an API key. */
  keysUrl?: string;
  /** Undefined for custom: the owner enters it. */
  baseUrl?: string;
  /** Runs on this computer: http on loopback allowed, key optional. */
  local?: boolean;
  keyOptional?: boolean;
  /**
   * The owner can connect by signing in at the provider (src/server/model-sign-in): `only` where there
   * is no key to paste, `or-key` where both work.
   */
  signIn?: 'only' | 'or-key';
  /**
   * It answers only inside a program that has to be on the computer FullDots runs on
   * (src/server/opencode-program). There is no key.
   */
  program?: {
    name: string;
    installUrl: string;
    /** What the owner has to know before they send something, and where to read more. */
    notice: string;
    noticeUrl: string;
  };
  /** What a sign-in gives. The start page offers the sign-ins that say it. */
  signInText?: string;
  /** Observed key prefixes; the UI only warns, it never rejects. */
  keyHint?: { prefix: string[]; label: string };
  maxTokensKey: 'max_tokens' | 'max_completion_tokens';
  models: {
    path: string;
    shape: 'openai' | 'array' | 'gemini' | 'chatgpt' | 'opencode';
    auth: 'bearer' | 'x-api-key';
    headers?: Record<string, string>;
  };
  /**
   * A path that answers 401 for a bad or expired key. Needed where the model list is public
   * (OpenRouter), so a working list does not prove the key works.
   */
  keyCheckPath?: string;
  /** `keyCheckPath` also says how much of a plan is used (see `PlanUsage`). */
  planUsage?: boolean;
  /** A pattern for a good first model; the newest match is suggested (see `starterModel`). */
  starter?: string;
  /** A pattern for the models known to answer only through the Responses API. */
  responsesModels?: string;
  /** Its model for speech to text, where the provider has the endpoint for it. */
  speechModel?: string;
  /** Top-level request fields the provider rejects (removed before sending). */
  dropFields?: string[];
  /** Top-level request fields the provider needs, unless the request has its own. */
  addFields?: Record<string, unknown>;
  /** Where a request says how long the model may think. Left out: the provider does not take it. */
  effortField?: 'reasoning_effort' | 'reasoning';
  /** A model that thinks sends its content as a list of parts (see src/server/content-parts.ts). */
  contentParts?: boolean;
  defaultHeaders?: Record<string, string>;
  extraFields?: { id: 'anthropicWorkspaceId'; label: string; header: string }[];
}

export type ModelProviderKeyKind = 'stored' | 'env' | 'none';

/** What the API returns about a provider. The key itself never leaves the server. */
export interface ModelProviderView {
  id: string;
  presetId: ModelPresetId;
  name: string;
  baseUrl: string;
  key: {
    kind: ModelProviderKeyKind;
    set: boolean;
    /** Last four characters of a stored key, for recognition only. */
    last4?: string;
    envName?: string;
    /** The owner signed in; there is no key. */
    signedIn?: boolean;
    /** The account they signed in to, where the provider says it. */
    account?: string;
  };
  enabled: boolean;
  createdAt: number;
  updatedAt: number;
  lastTestedAt: number | null;
  lastError: string | null;
  /** The provider configured in .env (OPENAI_API_KEY/OPENAI_BASE_URL): read-only in the UI. */
  builtIn: boolean;
}

/** How a sign-in at a provider is going (`GET /api/model-sign-in/:id`). */
export type SignInStatus =
  | { status: 'waiting' }
  | { status: 'done'; providerId: string }
  | { status: 'failed'; error: string };

/** How much of a subscription is used (`GET /api/model-providers/:id/plan`). */
export interface PlanUsage {
  limits: {
    /** The last five hours, this week, this month. */
    id: 'rolling' | 'weekly' | 'monthly';
    /** 0 to 100. */
    percent: number;
    usedUp: boolean;
    resetsAt?: number;
  }[];
}

export interface ModelInfo {
  id: string;
  name?: string;
  tools?: boolean;
  contextLength?: number;
  images?: boolean;
}

const openaiList = {
  path: '/models',
  shape: 'openai',
  auth: 'bearer',
} as const;

/** One OpenCode account and one key serve both its plan and its pay-as-you-go models. */
const opencodeAccount = {
  keysUrl: 'https://opencode.ai/auth',
  signIn: 'or-key',
  keyHint: {
    prefix: ['oc_sk_'],
    label: 'OpenCode keys usually start with oc_sk_',
  },
  maxTokensKey: 'max_tokens',
  effortField: 'reasoning_effort',
  responsesModels: '^(gpt|grok|muse|subq)-',
  models: { path: '/models', shape: 'opencode', auth: 'bearer' },
} as const satisfies Partial<ModelPreset>;

export const modelPresets: ModelPreset[] = [
  {
    id: 'chatgpt',
    name: 'ChatGPT',
    description: 'Your own Plus or Pro plan. No API key.',
    docsUrl:
      'https://help.openai.com/en/articles/20001410-sign-in-with-chatgpt',
    baseUrl: 'https://api.openai.com/v1',
    signIn: 'only',
    signInText: 'Use your Plus or Pro plan. No key.',
    maxTokensKey: 'max_completion_tokens',
    effortField: 'reasoning_effort',
    responsesModels: '.',
    // In OpenAI's own order, the one it recommends first.
    starter: '.',
    models: { path: '/models', shape: 'chatgpt', auth: 'bearer' },
  },
  {
    id: 'openai',
    name: 'OpenAI',
    description: 'GPT models from OpenAI.',
    docsUrl: 'https://platform.openai.com/docs/api-reference/chat',
    keysUrl: 'https://platform.openai.com/api-keys',
    baseUrl: 'https://api.openai.com/v1',
    keyHint: {
      prefix: ['sk-', 'sk-proj-'],
      label: 'OpenAI keys usually start with sk-',
    },
    maxTokensKey: 'max_completion_tokens',
    effortField: 'reasoning_effort',
    speechModel: 'gpt-transcribe',
    starter: '^gpt-\\d+(\\.\\d+)?(-sol)?$',
    models: openaiList,
  },
  {
    id: 'anthropic',
    name: 'Anthropic',
    description: 'Claude models through the OpenAI compatibility layer.',
    docsUrl: 'https://platform.claude.com/docs/en/api/openai-sdk',
    keysUrl: 'https://platform.claude.com/settings/keys',
    baseUrl: 'https://api.anthropic.com/v1',
    keyHint: {
      prefix: ['sk-ant-'],
      label: 'Anthropic keys usually start with sk-ant-',
    },
    maxTokensKey: 'max_tokens',
    starter: '^claude-sonnet-\\d+(-\\d{1,2})?$',
    // The native list endpoint wants x-api-key and a version header; it pages at 20 unless limit is set.
    models: {
      path: '/models?limit=1000',
      shape: 'openai',
      auth: 'x-api-key',
      headers: { 'anthropic-version': '2023-06-01' },
    },
    extraFields: [
      {
        id: 'anthropicWorkspaceId',
        label: 'Workspace ID (optional)',
        header: 'anthropic-workspace-id',
      },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    description: 'Gemini models from Google AI Studio.',
    docsUrl: 'https://ai.google.dev/gemini-api/docs/openai',
    keysUrl: 'https://aistudio.google.com/apikey',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    keyHint: { prefix: ['AIza'], label: 'Gemini keys usually start with AIza' },
    maxTokensKey: 'max_tokens',
    effortField: 'reasoning_effort',
    starter: '^gemini-[\\d.]+-flash$',
    models: { path: '/models', shape: 'gemini', auth: 'bearer' },
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    description: 'One key for hundreds of models from many labs.',
    docsUrl: 'https://openrouter.ai/docs/api-reference/overview',
    keysUrl: 'https://openrouter.ai/settings/keys',
    signIn: 'or-key',
    signInText: 'One account, hundreds of models. No key to copy.',
    // It picks a fitting model for each message.
    starter: '^openrouter/auto$',
    baseUrl: 'https://openrouter.ai/api/v1',
    keyHint: {
      prefix: ['sk-or-v1-'],
      label: 'OpenRouter keys usually start with sk-or-v1-',
    },
    maxTokensKey: 'max_completion_tokens',
    effortField: 'reasoning',
    // OpenRouter's optional attribution headers (HTTP-Referer, X-Title) are not sent: FullDots
    // identifies itself to no one.
    models: openaiList,
    // The model list is public, so the key is checked separately.
    keyCheckPath: '/key',
  },
  {
    id: 'opencode-go',
    name: 'OpenCode Go',
    description: 'Your Go plan: GLM, Kimi, DeepSeek and more at a fixed price.',
    docsUrl: 'https://opencode.ai/docs/go/',
    baseUrl: 'https://opencode.ai/inference/go/openai/v1',
    signInText: 'Use your Go plan. No key to copy.',
    ...opencodeAccount,
    starter: '^kimi-k\\d+(\\.\\d+)?-pro$',
    // Next to /openai/v1: it answers only where the account has a plan.
    keyCheckPath: '/../../v1/usage',
    planUsage: true,
  },
  {
    id: 'opencode-free',
    name: 'OpenCode Free',
    description: 'Free models through the OpenCode program. No account.',
    docsUrl: 'https://opencode.ai/docs/zen/',
    baseUrl: 'https://opencode.ai/inference/openai/v1',
    keyOptional: true,
    program: {
      name: 'OpenCode',
      installUrl: 'https://opencode.ai/docs/',
      notice:
        'Most free models may keep what a Dot sends them and learn from it. Do not use them for private things.',
      noticeUrl: 'https://opencode.ai/docs/zen/#privacy',
    },
    maxTokensKey: 'max_tokens',
    // Its provider keeps nothing.
    starter: '^deepseek-.+-free$',
    models: openaiList,
  },
  {
    id: 'opencode',
    name: 'OpenCode Zen',
    description: 'GPT, Claude, Kimi, GLM and more, paid by use.',
    docsUrl: 'https://opencode.ai/docs/zen/',
    baseUrl: 'https://opencode.ai/inference/openai/v1',
    ...opencodeAccount,
    starter: '^gpt-\\d+(\\.\\d+)?-sol$',
  },
  {
    id: 'groq',
    name: 'Groq',
    description: 'Fast open-weight models on Groq hardware.',
    docsUrl: 'https://console.groq.com/docs/openai',
    keysUrl: 'https://console.groq.com/keys',
    baseUrl: 'https://api.groq.com/openai/v1',
    keyHint: { prefix: ['gsk_'], label: 'Groq keys usually start with gsk_' },
    maxTokensKey: 'max_completion_tokens',
    effortField: 'reasoning_effort',
    speechModel: 'whisper-large-v3-turbo',
    models: openaiList,
  },
  {
    id: 'mistral',
    name: 'Mistral',
    description: 'Mistral and Codestral models from La Plateforme.',
    docsUrl: 'https://docs.mistral.ai/api/',
    keysUrl: 'https://console.mistral.ai/api-keys',
    baseUrl: 'https://api.mistral.ai/v1',
    maxTokensKey: 'max_tokens',
    effortField: 'reasoning_effort',
    speechModel: 'voxtral-mini-latest',
    models: openaiList,
    contentParts: true,
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    description: 'DeepSeek chat and reasoning models.',
    docsUrl: 'https://api-docs.deepseek.com/',
    keysUrl: 'https://platform.deepseek.com/api_keys',
    baseUrl: 'https://api.deepseek.com',
    keyHint: { prefix: ['sk-'], label: 'DeepSeek keys usually start with sk-' },
    maxTokensKey: 'max_tokens',
    models: openaiList,
    // On by default, and then every request with tools must return the reasoning_content of all
    // earlier replies, which FullDots does not keep.
    addFields: { thinking: { type: 'disabled' } },
  },
  {
    id: 'xai',
    name: 'xAI',
    description: 'Grok models from xAI.',
    docsUrl: 'https://docs.x.ai/api-reference',
    keysUrl: 'https://console.x.ai/',
    baseUrl: 'https://api.x.ai/v1',
    keyHint: { prefix: ['xai-'], label: 'xAI keys usually start with xai-' },
    maxTokensKey: 'max_tokens',
    effortField: 'reasoning_effort',
    models: openaiList,
  },
  {
    id: 'together',
    name: 'Together AI',
    description: 'Open-source models hosted by Together AI.',
    docsUrl: 'https://docs.together.ai/docs/openai-api-compatibility',
    keysUrl: 'https://api.together.ai/settings/api-keys',
    baseUrl: 'https://api.together.ai/v1',
    maxTokensKey: 'max_tokens',
    effortField: 'reasoning_effort',
    // Returns a bare array that also holds image and embedding models.
    models: { path: '/models', shape: 'array', auth: 'bearer' },
  },
  {
    id: 'fireworks',
    name: 'Fireworks AI',
    description: 'Open-source models hosted by Fireworks AI.',
    docsUrl: 'https://docs.fireworks.ai/tools-sdks/openai-compatibility',
    keysUrl: 'https://app.fireworks.ai/settings/users/api-keys',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    keyHint: {
      prefix: ['fw_', 'fw-'],
      label: 'Fireworks keys usually start with fw_',
    },
    maxTokensKey: 'max_tokens',
    effortField: 'reasoning_effort',
    // The model list under /inference/v1 is undocumented; if it fails, type the model id by hand.
    models: openaiList,
  },
  {
    id: 'cerebras',
    name: 'Cerebras',
    description: 'Very fast inference on Cerebras wafer-scale chips.',
    docsUrl: 'https://inference-docs.cerebras.ai/resources/openai',
    keysUrl: 'https://cloud.cerebras.ai/',
    baseUrl: 'https://api.cerebras.ai/v1',
    keyHint: {
      prefix: ['csk-'],
      label: 'Cerebras keys usually start with csk-',
    },
    maxTokensKey: 'max_completion_tokens',
    effortField: 'reasoning_effort',
    models: openaiList,
  },
  {
    id: 'ollama',
    name: 'Ollama',
    description: 'Models running on this computer through Ollama.',
    docsUrl: 'https://docs.ollama.com/api/openai-compatibility',
    baseUrl: 'http://localhost:11434/v1',
    local: true,
    keyOptional: true,
    maxTokensKey: 'max_tokens',
    effortField: 'reasoning_effort',
    models: openaiList,
    // Ollama rejects tool_choice on its OpenAI-compatible endpoint.
    dropFields: ['tool_choice'],
  },
  {
    id: 'lmstudio',
    name: 'LM Studio',
    description: 'Models running on this computer through LM Studio.',
    docsUrl: 'https://lmstudio.ai/docs/app/api/endpoints/openai',
    baseUrl: 'http://localhost:1234/v1',
    local: true,
    keyOptional: true,
    maxTokensKey: 'max_tokens',
    models: openaiList,
  },
  {
    id: 'custom',
    name: 'Custom (OpenAI-compatible)',
    description: 'Any server that speaks the OpenAI chat-completions API.',
    docsUrl: 'https://platform.openai.com/docs/api-reference/chat',
    keyOptional: true,
    maxTokensKey: 'max_tokens',
    effortField: 'reasoning_effort',
    models: openaiList,
  },
];

export function modelPreset(id: string): ModelPreset | undefined {
  return modelPresets.find((preset) => preset.id === id);
}

/** The model to begin with: the newest one of the kind the preset suggests, or the only one there is. */
export function starterModel(
  preset: ModelPreset | undefined,
  models: ModelInfo[],
): string | undefined {
  const pattern = preset?.starter ? new RegExp(preset.starter) : undefined;
  const fitting = models.filter(({ id }) => pattern?.test(id));
  if (preset?.id !== 'chatgpt')
    fitting.sort((a, b) => b.id.localeCompare(a.id, 'en', { numeric: true }));
  return fitting[0]?.id ?? (models.length === 1 ? models[0]!.id : undefined);
}
