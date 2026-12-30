import { useId, useRef } from 'react';
import { TriangleAlert } from 'lucide-react';
import {
  emptyRules,
  inheritOutcome,
  isLocked,
  RULE_CATEGORIES,
  RULE_LABELS,
  WARN_ON_ALLOW,
  type DotRules,
  type InheritOutcome,
  type Rule,
  type RuleCategory,
} from '../shared/rules';
import type { ApprovalMode } from '../shared/types';
import './dot-list.css';
import './dot-rules.css';

const EXAMPLES: Record<RuleCategory, string> = {
  send_messages: 'Reply in a chat, or press Send',
  spend_money: 'Pay, buy, order or transfer money',
  delete_things: 'Delete a file or remove an item, also by command',
  publish: 'Post publicly, share, push code',
  run_shell: 'A command on its computer, like npm test',
  write_files: 'Save a file on its computer',
  create_pages: 'Add a page to a Space',
  edit_pages: 'Change a page that is in a Space',
  risky_clicks: 'Press Confirm, Submit, or a button it does not know',
  hand_off_work: 'Give a task, or write to a teammate',
  change_fulldots: 'Change a routine or a Dot, add a connector',
};

const DEFAULT_LABELS: Record<InheritOutcome, string> = {
  ask: 'Default (asks first)',
  allow: 'Default (does not ask)',
  some: 'Default (asks for risky ones)',
};

/**
 * The choices of a category. The first one, stored as `inherit`, says what happens without a rule. Allow is
 * never offered for the locked ones, such as spending money.
 */
export const ruleOptions = (
  category: RuleCategory,
  mode: ApprovalMode,
  fullAccess = false,
): { value: Rule; label: string }[] => [
  {
    value: 'inherit',
    label:
      // With Full access, a change of FullDots asks only in the cases that always ask.
      fullAccess && category === 'change_fulldots'
        ? 'Default (mostly does not ask)'
        : DEFAULT_LABELS[inheritOutcome(category, mode)],
  },
  ...(isLocked(category) ? [] : [{ value: 'allow' as const, label: 'Allow' }]),
  { value: 'ask', label: 'Ask me first' },
  { value: 'never', label: 'Never' },
];

/** One row per kind of action, with what the Dot does about it. */
export function DotRulesEditor({
  value,
  mode,
  fullAccess = false,
  onChange,
  disabled = false,
}: {
  value: DotRules;
  /** The approval mode chosen in the dialog, so Default says what it means right now. */
  mode: ApprovalMode;
  fullAccess?: boolean;
  onChange: (value: DotRules) => void;
  /** The saved rules are not known (yet): show no choice rather than a wrong Default. */
  disabled?: boolean;
}) {
  const list = useRef<HTMLUListElement>(null);
  const someSet =
    !disabled &&
    RULE_CATEGORIES.some(
      (category) => (value[category] ?? 'inherit') !== 'inherit',
    );
  return (
    <div className="dr-root">
      <p className="dot-list-note">
        A rule wins over the general choice. Passwords and codes always come to
        you.
      </p>
      <ul className="dot-list" ref={list}>
        {RULE_CATEGORIES.map((category) => (
          <RuleRow
            key={category}
            category={category}
            rule={disabled ? null : (value[category] ?? 'inherit')}
            options={ruleOptions(category, mode, fullAccess)}
            onChange={(rule) => onChange({ ...value, [category]: rule })}
          />
        ))}
      </ul>
      {someSet && (
        <button
          type="button"
          className="dot-quiet dr-reset"
          onClick={() => {
            onChange(emptyRules());
            // This button goes away, and the focus would go with it.
            list.current?.querySelector('select')?.focus();
          }}
        >
          Reset all to default
        </button>
      )}
    </div>
  );
}

function RuleRow({
  category,
  rule,
  options,
  onChange,
}: {
  category: RuleCategory;
  /** Null while the saved rule is not known; the row is locked then. */
  rule: Rule | null;
  options: { value: Rule; label: string }[];
  onChange: (rule: Rule) => void;
}) {
  const uid = useId();
  const label = RULE_LABELS[category];
  const warn = rule === 'allow' && WARN_ON_ALLOW.includes(category);
  return (
    <li data-category={category} data-rule={rule ?? undefined}>
      <div className="dot-row dr-row">
        <label className="dot-row-text" htmlFor={`${uid}-rule`}>
          <span className="dot-row-title" id={`${uid}-label`}>
            {label}
          </span>
          <span className="dot-row-help" id={`${uid}-example`}>
            {EXAMPLES[category]}
          </span>
        </label>
        <select
          id={`${uid}-rule`}
          className="dot-select"
          data-set={rule !== null && rule !== 'inherit'}
          value={rule ?? ''}
          disabled={rule === null}
          aria-labelledby={`${uid}-label`}
          aria-describedby={`${uid}-example${warn ? ` ${uid}-warning` : ''}`}
          onChange={(event) => onChange(event.target.value as Rule)}
        >
          {rule === null && <option value="">Not loaded</option>}
          {options.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
      </div>
      {warn && (
        <p className="dr-warning" id={`${uid}-warning`}>
          <TriangleAlert size={14} strokeWidth={2} aria-hidden="true" />
          This Dot will {label.toLowerCase()} without asking you, in every mode
        </p>
      )}
    </li>
  );
}
