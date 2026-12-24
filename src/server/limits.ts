// Tunable work limits, read from the environment. Defaults match the original
// OpenDots values; maximums follow what the OpenBot computer itself accepts.
import {
  DEFAULT_SPACE_FILE_MB,
  MAX_SPACE_FILE_MB,
} from '../shared/space-files.js';
import {
  defaultComputerInputLimits,
  type ComputerInputLimits,
} from '../shared/computer-types.js';

/**
 * What "no time limit" becomes where a timer or a lease needs a number: the voice call, the
 * scheduled-task runner and its database lease. A Dot's own turn treats it as no timer at all.
 * Twenty-four hours is far beyond any real turn, and keeps a lease from outliving a crash by weeks.
 */
export const NO_TIME_LIMIT_MS = 24 * 60 * 60 * 1000;

export const hasTimeLimit = (ms: number) => ms < NO_TIME_LIMIT_MS;

export interface Limits extends ComputerInputLimits {
  agentTurnMs: number;
  /** Extra time a Dot gets to write its summary once the turn limit is reached. */
  agentGraceMs: number;
  agentMaxSteps: number;
  agentMaxTokens: number;
  /** Older messages are summarised above this many tokens; 0 sends every message. See chat-summary.ts. */
  chatHistoryTokens: number;
  taskTimeoutMs: number;
  /** A teammate's turn on handed-over work, wrap-up and stop included; replaces agentTurnMs there. */
  delegationTimeoutMs: number;
  computerRequestMs: number;
  computerResponseBytes: number;
  /** Replay steps kept per Dot; the oldest go first. Zero keeps none. */
  computerReplayFrames: number;
  /** The largest file kept in a Space, in bytes (SPACE_FILE_MAX_MB). */
  spaceFileBytes: number;
}

export const defaultLimits: Limits = {
  ...defaultComputerInputLimits,
  agentTurnMs: 90_000,
  agentGraceMs: 20_000,
  agentMaxSteps: 8,
  agentMaxTokens: 2200,
  chatHistoryTokens: 60_000,
  taskTimeoutMs: 90_000,
  delegationTimeoutMs: 300_000,
  computerRequestMs: 70_000,
  computerResponseBytes: 4_000_000,
  computerReplayFrames: 300,
  spaceFileBytes: DEFAULT_SPACE_FILE_MB * 1024 * 1024,
};

type Env = Record<string, string | undefined>;

function number(
  env: Env,
  name: string,
  fallback: number,
  min: number,
  max: number,
): number {
  const raw = env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max)
    throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  return value;
}

/** Zero turns summaries off. Below 2,000 a summary would leave no room for the chat itself. */
function chatHistoryTokens(env: Env): number {
  const name = 'CHAT_HISTORY_MAX_TOKENS';
  const value = number(
    env,
    name,
    defaultLimits.chatHistoryTokens,
    0,
    2_000_000,
  );
  if (value > 0 && value < 2000)
    throw new Error(`${name} must be 0 or a whole number from 2000.`);
  return value;
}

export function readLimits(env: Env = process.env): Limits {
  const seconds = (name: string, fallback: number, max: number) =>
    number(env, name, fallback / 1000, 1, max) * 1000;
  // 0 means no time limit; see NO_TIME_LIMIT_MS for what the rest of the server sees.
  const unlimitedSeconds = (name: string, fallback: number, max: number) => {
    const value = number(env, name, fallback / 1000, 0, max) * 1000;
    return value === 0 ? NO_TIME_LIMIT_MS : value;
  };
  const execMaxMs = seconds(
    'COMPUTER_EXEC_MAX_TIMEOUT',
    defaultLimits.execMaxMs,
    600, // OpenBot rejects shell timeouts above 10 minutes.
  );
  return {
    agentTurnMs: unlimitedSeconds(
      'AGENT_TURN_TIMEOUT',
      defaultLimits.agentTurnMs,
      7200,
    ),
    agentGraceMs: seconds('AGENT_TURN_GRACE', defaultLimits.agentGraceMs, 600),
    agentMaxSteps: number(
      env,
      'AGENT_MAX_STEPS',
      defaultLimits.agentMaxSteps,
      1,
      1000,
    ),
    agentMaxTokens: number(
      env,
      'AGENT_MAX_TOKENS',
      defaultLimits.agentMaxTokens,
      256,
      128_000,
    ),
    chatHistoryTokens: chatHistoryTokens(env),
    taskTimeoutMs: unlimitedSeconds(
      'TASK_TIMEOUT',
      defaultLimits.taskTimeoutMs,
      7200,
    ),
    delegationTimeoutMs: unlimitedSeconds(
      'DELEGATION_TIMEOUT',
      defaultLimits.delegationTimeoutMs,
      7200,
    ),
    execMaxMs,
    commandChars: number(
      env,
      'COMPUTER_COMMAND_MAX_CHARS',
      defaultLimits.commandChars,
      100,
      100_000,
    ),
    fileChars: number(
      env,
      'COMPUTER_FILE_MAX_CHARS',
      defaultLimits.fileChars,
      1000,
      1_000_000, // OpenBot accepts writes up to 1 MB.
    ),
    typeChars: number(
      env,
      'COMPUTER_TYPE_MAX_CHARS',
      defaultLimits.typeChars,
      100,
      100_000,
    ),
    // A computer request must outlive the longest shell command it carries.
    computerRequestMs: Math.max(
      seconds(
        'COMPUTER_REQUEST_TIMEOUT',
        defaultLimits.computerRequestMs,
        7200,
      ),
      execMaxMs + 10_000,
    ),
    computerResponseBytes:
      number(env, 'COMPUTER_RESPONSE_MAX_MB', 4, 1, 64) * 1_000_000,
    computerReplayFrames: number(
      env,
      'COMPUTER_REPLAY_FRAMES',
      defaultLimits.computerReplayFrames,
      0,
      10_000,
    ),
    spaceFileBytes:
      number(
        env,
        'SPACE_FILE_MAX_MB',
        DEFAULT_SPACE_FILE_MB,
        1,
        MAX_SPACE_FILE_MB,
      ) *
      1024 *
      1024,
  };
}

export interface IntegrationSettings {
  connectorsAllowStdio: boolean;
  /** Off by default: when on, search text is sent to the public MCP registry. */
  connectorsRegistrySearch: boolean;
  connectorResultMaxChars: number;
  approvalTtlMs: number;
  notifyWebhookUrl?: string;
  /** How many background tasks may run at once (different Dots). */
  backgroundConcurrency: number;
  /** Tokens per Dot per day after which the owner is warned once. */
  dailyTokenWarn: number;
  /** How many hand-offs between Dots may chain. */
  teamMaxDepth: number;
  /** How long the results of one turn's hand-offs wait for each other before going back. */
  teamResultBatchMs: number;
  /** Consecutive Dot turns in a group chat without an owner message; then the chat waits for the owner. */
  teamRelayMax: number;
}

/** Connector, approval and notification settings from the environment. */
export function readIntegrationSettings(
  env: Env = process.env,
): IntegrationSettings {
  const stdio = env.CONNECTORS_ALLOW_STDIO?.trim().toLowerCase();
  if (stdio && !['true', 'false', '1', '0'].includes(stdio))
    throw new Error('CONNECTORS_ALLOW_STDIO must be true or false.');
  const registry = env.CONNECTORS_REGISTRY_SEARCH?.trim().toLowerCase();
  if (registry && !['true', 'false', '1', '0'].includes(registry))
    throw new Error('CONNECTORS_REGISTRY_SEARCH must be true or false.');
  const webhook = env.NOTIFY_WEBHOOK_URL?.trim();
  if (webhook && !/^https?:\/\//i.test(webhook))
    throw new Error('NOTIFY_WEBHOOK_URL must be an http(s) URL.');
  return {
    connectorsAllowStdio: stdio === 'true' || stdio === '1',
    connectorsRegistrySearch: registry === 'true' || registry === '1',
    connectorResultMaxChars: number(
      env,
      'CONNECTOR_RESULT_MAX_CHARS',
      20_000,
      1000,
      1_000_000,
    ),
    approvalTtlMs:
      number(env, 'APPROVAL_TTL', 7 * 24 * 3600, 60, 31_536_000) * 1000,
    backgroundConcurrency: number(env, 'BACKGROUND_CONCURRENCY', 4, 1, 8),
    teamMaxDepth: number(env, 'TEAM_MAX_DEPTH', 2, 1, 5),
    teamResultBatchMs: number(env, 'TEAM_RESULT_BATCH_MS', 1500, 0, 60_000),
    teamRelayMax: number(env, 'TEAM_RELAY_MAX', 4, 1, 20),
    dailyTokenWarn: number(
      env,
      'DOT_DAILY_TOKEN_WARN',
      2_000_000,
      1000,
      1_000_000_000,
    ),
    ...(webhook ? { notifyWebhookUrl: webhook } : {}),
  };
}
