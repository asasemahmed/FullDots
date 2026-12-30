// "Only if" for triggers: an event starts work only when every rule matches. The check runs before the
// Dot does, on the event itself, so an event that does not match costs no tokens.

export type RuleTest = 'is' | 'is_not' | 'contains' | 'more_than';

export interface TriggerRule {
  /** A field of the event's JSON, as a path (`data.object.status`). Empty means the whole text. */
  field: string;
  test: RuleTest;
  value: string;
}

export const RULES_MAX = 5;
export const RULE_TESTS: readonly { test: RuleTest; label: string }[] = [
  { test: 'is', label: 'is' },
  { test: 'is_not', label: 'is not' },
  { test: 'contains', label: 'contains' },
  { test: 'more_than', label: 'is more than' },
];

/** Reads `a.b.0.c` from a JSON value; undefined when a part is missing. */
export function pick(value: unknown, path: string): unknown {
  let current = value;
  for (const part of path.split('.').filter(Boolean)) {
    if (
      current === null ||
      typeof current !== 'object' ||
      !Object.hasOwn(current, part)
    )
      return undefined;
    current = (current as Record<string, unknown>)[part];
  }
  return current;
}

const fold = (text: string) => text.trim().toLowerCase();
const number = (value: unknown) =>
  typeof value === 'number'
    ? value
    : typeof value === 'string' && value.trim()
      ? Number(value)
      : NaN;

function ruleMatches(rule: TriggerRule, event: unknown, text: string) {
  const found = rule.field ? pick(event, rule.field) : text;
  // A field the event does not have matches nothing, not even "is not".
  if (found === undefined) return false;
  if (rule.test === 'more_than') return number(found) > number(rule.value);
  const nested = found !== null && typeof found === 'object';
  const actual = fold(nested ? JSON.stringify(found) : String(found));
  const wanted = fold(rule.value);
  if (rule.test === 'contains') return actual.includes(wanted);
  return (!nested && actual === wanted) === (rule.test === 'is');
}

/** Whether an event starts the trigger's work. Without rules every event does. */
export function eventMatches(rules: readonly TriggerRule[], text: string) {
  if (!rules.length) return true;
  let event: unknown;
  try {
    event = JSON.parse(text);
  } catch {
    // Plain text: only a rule about the whole text can match.
  }
  return rules.every((rule) => ruleMatches(rule, event, text));
}

/** "data.amount is more than 100", for lists. */
export const ruleText = (rule: TriggerRule) =>
  `${rule.field || 'the event'} ${RULE_TESTS.find((item) => item.test === rule.test)!.label} ${rule.value}`;
