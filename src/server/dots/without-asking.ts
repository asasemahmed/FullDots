// What a Dot does without asking, in the words that the owner reads on a card.
import {
  RULE_CATEGORIES,
  RULE_LABELS,
  inheritOutcome,
  type DotRules,
} from '../../shared/rules.js';
import type { ApprovalMode } from '../../shared/types.js';

/** Every place names these two in the same words, because what Dots may do is compared by them. */
export const EVERYTHING = 'do everything (Full access)';
export const CHANGES_FULLDOTS = 'change FullDots after you agree';

const WITHOUT_ASKING = ' without asking you';
const list = new Intl.ListFormat('en-GB', { type: 'conjunction' });

/** One phrase for each kind of action: what a rule of the owner allows, and what its approval mode does. */
export function withoutAsking(
  mode: ApprovalMode,
  rules: Partial<DotRules>,
): { byRule: string[]; byMode: string[] } {
  const byRule: string[] = [];
  const byMode: string[] = [];
  for (const category of RULE_CATEGORIES) {
    const rule = rules[category] ?? 'inherit';
    if (rule === 'ask' || rule === 'never') continue;
    const what =
      category === 'risky_clicks'
        ? 'make risky clicks'
        : RULE_LABELS[category].toLowerCase();
    if (inheritOutcome(category, mode) === 'allow')
      byMode.push(what + WITHOUT_ASKING);
    else if (rule === 'allow') byRule.push(what + WITHOUT_ASKING);
  }
  return { byRule, byMode };
}

/** What a Dot may do as one text, which says "without asking you" only once. */
export function powersText(powers: readonly string[]): string {
  const alone = powers.filter((power) => power.endsWith(WITHOUT_ASKING));
  return [
    ...(alone.length
      ? [
          list.format(
            alone.map((power) => power.slice(0, -WITHOUT_ASKING.length)),
          ) + WITHOUT_ASKING,
        ]
      : []),
    ...powers.filter((power) => !alone.includes(power)),
  ].join(', ');
}
