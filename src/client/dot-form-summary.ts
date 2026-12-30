// What each row of the Dot form says about what is set on its page.
import { MANAGE_AREAS, type ManageArea } from '../shared/managing';
import type { ReasoningEffort } from '../shared/reasoning-effort';
import { RULE_CATEGORIES, type DotRules } from '../shared/rules';
import type { ApprovalMode } from '../shared/types';

const LOADING = 'Loading…';
const FAILED = 'Could not load';
/** More than this many things do not fit in a row. */
const PARTS_MAX = 3;

const count = (n: number, one: string) =>
  `${n || 'no'} ${one}${n === 1 ? '' : 's'}`;
const sentence = (parts: string[]) => {
  const more = parts.length - PARTS_MAX;
  const text =
    parts.slice(0, PARTS_MAX).join(', ') +
    (more > 0 ? ` and ${more} more` : '');
  return text && text[0]!.toUpperCase() + text.slice(1);
};

export type LoadState = 'loading' | 'failed' | 'ready';

const ASKS: Record<ApprovalMode, string> = {
  sensitive: 'Before sensitive actions',
  writes: 'Before any change',
  off: 'Never',
};

const rulesSet = (rules: DotRules) =>
  RULE_CATEGORIES.filter(
    (category) => (rules[category] ?? 'inherit') !== 'inherit',
  ).length;

export function asksSummary(dot: {
  fullAccess: boolean;
  mode: ApprovalMode;
  rules: DotRules;
  rulesState: LoadState;
}): string {
  const when = dot.fullAccess ? 'Full access' : ASKS[dot.mode];
  if (dot.rulesState === 'failed') return `${when}, rules could not load`;
  const set = dot.rulesState === 'ready' ? rulesSet(dot.rules) : 0;
  return set ? `${when}, ${count(set, 'rule')}` : when;
}

export function rulesSummary(rules: DotRules, state: LoadState): string {
  if (state !== 'ready') return state === 'loading' ? LOADING : FAILED;
  const set = rulesSet(rules);
  return set ? `${set} set` : 'None set';
}

export function toolsSummary(dot: {
  fullAccess: boolean;
  connectors: { state: LoadState; count: number };
  spaces: number;
  research: boolean;
  codingAgents: { state: LoadState; on: boolean };
  apps: boolean;
}): string {
  if (dot.fullAccess) return 'Everything';
  const states = [dot.connectors.state, dot.codingAgents.state];
  if (states.includes('failed')) return FAILED;
  if (states.includes('loading')) return LOADING;
  return sentence([
    ...(dot.connectors.count ? [count(dot.connectors.count, 'connector')] : []),
    count(dot.spaces, 'Space'),
    ...(dot.research ? ['web pages'] : []),
    ...(dot.codingAgents.on ? ['coding agents'] : []),
    ...(dot.apps ? ['connected apps'] : []),
  ]);
}

export function memorySummary(dot: {
  fullAccess: boolean;
  memory: boolean;
  pastChats: boolean;
  noteTyped: boolean;
}): string {
  if (dot.noteTyped) return 'Your note is not saved yet';
  return (
    sentence([
      ...(dot.memory || dot.fullAccess ? ['saved memories'] : []),
      ...(dot.pastChats || dot.fullAccess ? ['past chats'] : []),
    ]) || 'Off'
  );
}

const AREA_NAMES: Record<ManageArea, string> = {
  routines: 'routines',
  dots: 'Dots',
  connectors: 'connectors',
};

export function dotsSummary(dot: {
  fullAccess: boolean;
  team: { state: LoadState; count: number };
  manages: readonly ManageArea[];
}): string {
  if (dot.fullAccess) return 'Works with every Dot, may change FullDots';
  if (dot.team.state !== 'ready')
    return dot.team.state === 'loading' ? LOADING : FAILED;
  const changes =
    dot.manages.length === MANAGE_AREAS.length
      ? 'may change FullDots'
      : dot.manages.length
        ? `may change ${dot.manages.map((area) => AREA_NAMES[area]).join(' and ')}`
        : 'changes nothing in FullDots';
  return sentence([
    ...(dot.team.count
      ? [`hands work to ${count(dot.team.count, 'Dot')}`]
      : []),
    changes,
  ]);
}

export function advancedSummary(dot: {
  effort: ReasoningEffort | null;
  fallback: boolean;
  /** The choices for replies are not the usual ones. */
  replies: boolean;
  agent: boolean;
}): string {
  return (
    sentence([
      ...(dot.agent ? ['your own agent'] : []),
      ...(dot.effort ? ['thinking effort set'] : []),
      ...(dot.fallback ? ['backup model set'] : []),
      ...(dot.replies ? ['replies changed'] : []),
    ]) || 'Standard'
  );
}
