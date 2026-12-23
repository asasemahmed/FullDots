import { useId } from 'react';
import { Plus, X } from 'lucide-react';
import {
  RULES_MAX,
  RULE_TESTS,
  type RuleTest,
  type TriggerRule,
} from '../shared/trigger-rules';

/** The "Only if" rows of a trigger: a field of the event, a comparison and a value. */
export function TriggerRules({
  rules,
  onChange,
}: {
  rules: TriggerRule[];
  onChange: (rules: TriggerRule[]) => void;
}) {
  const id = useId();
  const change = (index: number, patch: Partial<TriggerRule>) =>
    onChange(
      rules.map((rule, n) => (n === index ? { ...rule, ...patch } : rule)),
    );
  return (
    <fieldset className="trg-rules" aria-describedby={`${id}-hint`}>
      <legend className="field-label">Only if (optional)</legend>
      {rules.map((rule, index) => (
        <div className="trg-rule" key={index}>
          <input
            className="dlg-input"
            aria-label={`Rule ${index + 1}: field`}
            placeholder="data.amount"
            maxLength={200}
            autoCapitalize="none"
            spellCheck={false}
            value={rule.field}
            onChange={(e) => change(index, { field: e.target.value })}
          />
          <select
            className="dlg-input dlg-select"
            aria-label={`Rule ${index + 1}: comparison`}
            value={rule.test}
            onChange={(e) =>
              change(index, { test: e.target.value as RuleTest })
            }
          >
            {RULE_TESTS.map(({ test, label }) => (
              <option key={test} value={test}>
                {label}
              </option>
            ))}
          </select>
          <input
            className="dlg-input"
            aria-label={`Rule ${index + 1}: value`}
            placeholder={rule.test === 'more_than' ? '100' : 'failed'}
            inputMode={rule.test === 'more_than' ? 'decimal' : undefined}
            maxLength={200}
            required
            value={rule.value}
            onChange={(e) => change(index, { value: e.target.value })}
          />
          <button
            type="button"
            className="icon-button"
            aria-label={`Remove rule ${index + 1}`}
            onClick={() => onChange(rules.filter((_, n) => n !== index))}
          >
            <X size={15} aria-hidden="true" />
          </button>
        </div>
      ))}
      {rules.length < RULES_MAX && (
        <button
          type="button"
          className="dlg-btn trg-rule-add"
          onClick={() =>
            onChange([...rules, { field: '', test: 'is', value: '' }])
          }
        >
          <Plus size={14} aria-hidden="true" /> Add a rule
        </button>
      )}
      <p className="dlg-hint" id={`${id}-hint`}>
        {rules.length
          ? 'The Dot starts only when every rule matches. Write a field as a path, such as data.object.status, or leave it empty to look at the whole event. Capital letters do not matter.'
          : 'Without a rule, every event starts the Dot. A rule is checked first and uses no tokens.'}
      </p>
    </fieldset>
  );
}
