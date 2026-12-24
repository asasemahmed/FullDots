import { useCallback, useEffect, useState } from 'react';
import {
  CircleAlert,
  Filter,
  KeyRound,
  Radar,
  Trash2,
  Webhook,
  Zap,
} from 'lucide-react';
import { api } from './api';
import { relative } from './TaskPresentation';
import { TriggerRules } from './TriggerRules';
import { ruleText, type TriggerRule } from '../shared/trigger-rules';
import { costText, tokenText, type ModelSpend } from '../shared/costs';
import type { Conversation, Dot, DotSpend, Trigger } from '../shared/types';
import { ModelPrices } from './costs/ModelPrices';
import './automations.css';

type ListedTrigger = Trigger & { url: string | null };

function BudgetEditor({
  usage,
  onSaved,
}: {
  usage: DotSpend;
  onSaved: (next: DotSpend) => void;
}) {
  const [value, setValue] = useState(usage.budget ? String(usage.budget) : '');
  const [error, setError] = useState('');
  const save = (dailyTokens: number | null) =>
    api<DotSpend>(`/usage/${usage.dotId}/budget`, 'PUT', { dailyTokens })
      .then((next) => {
        setError('');
        onSaved(next);
      })
      .catch((e) => setError(e.message));
  return (
    <form
      className="usage-budget"
      onSubmit={(e) => {
        e.preventDefault();
        void save(value.trim() ? Number(value) : null);
      }}
    >
      <label>
        <span className="usage-vh">Daily token budget</span>
        <input
          type="number"
          min={1000}
          step={1000}
          inputMode="numeric"
          placeholder="No budget"
          title="Daily token budget"
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
      </label>
      <button type="submit" className="ghost-button">
        Save
      </button>
      {error && (
        <span className="usage-error" role="alert">
          {error}
        </span>
      )}
    </form>
  );
}

/** What the tokens cost, from the prices the owner entered. */
function CostLine({ usage }: { usage: DotSpend }) {
  const { today, month } = usage.cost;
  const text = costText(month);
  if (!usage.month && !month.unreportedTurns) return null;
  return (
    <span
      className="usage-cost"
      title="An estimate from the prices you entered. Your provider's bill decides."
    >
      {text === 'cost unknown'
        ? 'Cost unknown'
        : `${costText(today)} today · ${text} month`}
    </span>
  );
}

/** The "Only if" rules of an existing trigger, edited in place. */
function RulesEditor({
  trigger,
  onSave,
  onClose,
}: {
  trigger: Trigger;
  onSave: (rules: TriggerRule[]) => Promise<unknown>;
  onClose: () => void;
}) {
  const [rules, setRules] = useState(trigger.rules);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="trigger-rules-form"
      aria-label={`Rules of ${trigger.name}`}
      onSubmit={(e) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        onSave(rules)
          .then(onClose)
          .catch((e) => {
            setError(e.message);
            setBusy(false);
          });
      }}
    >
      <TriggerRules rules={rules} onChange={setRules} />
      {error && (
        <span className="usage-error" role="alert">
          {error}
        </span>
      )}
      <div className="trigger-rules-actions">
        <button type="button" className="ghost-button" onClick={onClose}>
          Cancel
        </button>
        <button type="submit" className="ghost-button" disabled={busy}>
          Save rules
        </button>
      </div>
    </form>
  );
}

/** Triggers and token usage, shown above the task list in "Scheduled and activity". */
export function AutomationsPanel({
  dots,
  conversations,
  version,
  onOpenThread,
}: {
  dots: Dot[];
  conversations: Conversation[];
  /** Bumped when a trigger was created elsewhere, to reload. */
  version: number;
  onOpenThread: (threadId: string) => void;
}) {
  const [triggers, setTriggers] = useState<ListedTrigger[]>([]);
  const [usage, setUsage] = useState<DotSpend[]>([]);
  const [models, setModels] = useState<ModelSpend[]>([]);
  const [warnAt, setWarnAt] = useState(2_000_000);
  const [secret, setSecret] = useState<{ id: string; text: string }>();
  const [editing, setEditing] = useState<string>();
  // Kept apart: a refresh runs every few seconds and must not hide why an action failed.
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');

  const load = useCallback(() => {
    void Promise.all([
      api<{ triggers: ListedTrigger[] }>('/triggers'),
      api<{ warnAt: number; dots: DotSpend[]; models: ModelSpend[] }>('/usage'),
    ])
      .then(([listed, used]) => {
        setTriggers(listed.triggers);
        setUsage(used.dots);
        setModels(used.models);
        setWarnAt(used.warnAt);
        setLoadError('');
      })
      .catch((e) => setLoadError(e.message));
  }, []);
  useEffect(() => {
    load();
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, [load, version]);

  const act = (promise: Promise<unknown>) => {
    setActionError('');
    void promise.then(load).catch((e) => setActionError(e.message));
  };
  const threadTitle = (id: string) =>
    conversations.find((thread) => thread.id === id)?.title ?? 'Conversation';
  const dotName = (id: string) =>
    dots.find((dot) => dot.id === id)?.name ?? 'Dot';
  const used = usage;

  return (
    <div className="automations">
      {[...new Set([actionError, loadError])].filter(Boolean).map((error) => (
        <p key={error} className="automations-error" role="alert">
          <CircleAlert size={15} aria-hidden="true" /> {error}
        </p>
      ))}
      <section
        className="automations-section"
        aria-labelledby="triggers-heading"
      >
        <h2 id="triggers-heading">
          <Zap size={16} aria-hidden="true" /> Triggers
        </h2>
        {!triggers.length ? (
          <p className="automations-empty">
            Open a conversation and use the lightning button to start a
            Dot&apos;s work from a webhook or a connector.
          </p>
        ) : (
          <ul className="trigger-list">
            {triggers.map((trigger) => (
              <li
                key={trigger.id}
                className="trigger-row"
                data-enabled={trigger.enabled}
              >
                <span className="trigger-icon" aria-hidden="true">
                  {trigger.kind === 'webhook' ? (
                    <Webhook size={17} />
                  ) : (
                    <Radar size={17} />
                  )}
                </span>
                <div className="trigger-main">
                  <strong>{trigger.name}</strong>
                  <span>
                    {dotName(trigger.dotId)} ·{' '}
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => onOpenThread(trigger.threadId)}
                    >
                      {threadTitle(trigger.threadId)}
                    </button>{' '}
                    ·{' '}
                    {trigger.kind === 'poll'
                      ? `checks ${trigger.tool} every ${Math.round((trigger.intervalSeconds ?? 300) / 60)} min`
                      : 'webhook'}
                    {' · '}
                    {trigger.lastFiredAt
                      ? `fired ${relative(trigger.lastFiredAt)} (${trigger.eventCount})`
                      : 'not fired yet'}
                    {trigger.skippedCount > 0 &&
                      ` · ${trigger.skippedCount} skipped`}
                  </span>
                  {trigger.rules.length > 0 && editing !== trigger.id && (
                    <span>
                      Only if {trigger.rules.map(ruleText).join(' and ')}
                    </span>
                  )}
                  {trigger.lastError && (
                    <span className="trigger-error">{trigger.lastError}</span>
                  )}
                  {secret?.id === trigger.id && (
                    <span className="trigger-secret">
                      New secret, shown once: <code>{secret.text}</code>
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Edit the rules of ${trigger.name}`}
                  aria-expanded={editing === trigger.id}
                  title="Only if…"
                  onClick={() =>
                    setEditing(editing === trigger.id ? undefined : trigger.id)
                  }
                >
                  <Filter size={15} />
                </button>
                <label className="trigger-toggle">
                  <input
                    type="checkbox"
                    checked={trigger.enabled}
                    onChange={(e) =>
                      act(
                        api(`/triggers/${trigger.id}`, 'PATCH', {
                          enabled: e.target.checked,
                        }),
                      )
                    }
                  />
                  <span>{trigger.enabled ? 'On' : 'Off'}</span>
                </label>
                {trigger.kind === 'webhook' && (
                  <button
                    type="button"
                    className="icon-button"
                    aria-label={`Rotate the secret of ${trigger.name}`}
                    title="Rotate secret"
                    onClick={() => {
                      if (
                        !window.confirm(
                          `Make a new secret for "${trigger.name}"? The old one stops working at once.`,
                        )
                      )
                        return;
                      act(
                        api<{ secret: string }>(
                          `/triggers/${trigger.id}/rotate`,
                          'POST',
                          {},
                        ).then((result) =>
                          setSecret({ id: trigger.id, text: result.secret }),
                        ),
                      );
                    }}
                  >
                    <KeyRound size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="icon-button"
                  aria-label={`Delete ${trigger.name}`}
                  onClick={() => {
                    if (
                      !window.confirm(`Delete the trigger "${trigger.name}"?`)
                    )
                      return;
                    act(api(`/triggers/${trigger.id}`, 'DELETE', {}));
                  }}
                >
                  <Trash2 size={15} />
                </button>
                {editing === trigger.id && (
                  <RulesEditor
                    trigger={trigger}
                    onClose={() => setEditing(undefined)}
                    onSave={(rules) =>
                      api(`/triggers/${trigger.id}`, 'PATCH', { rules }).then(
                        load,
                      )
                    }
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="automations-section" aria-labelledby="usage-heading">
        <h2 id="usage-heading">Token use (UTC days) and daily budgets</h2>
        {!used.length ? (
          <p className="automations-empty">
            No model use recorded yet. Each Dot&apos;s tokens appear here after
            its first turn.
          </p>
        ) : (
          <ul className="usage-list">
            {used.map((item) => {
              const limit = item.budget ?? warnAt;
              const share = Math.min(1, item.today / limit);
              const unreported = item.days.some((day) => day.unreportedTurns);
              return (
                <li key={item.dotId} className="usage-row">
                  <strong className="usage-name">{dotName(item.dotId)}</strong>
                  <div
                    className="usage-bar"
                    role="meter"
                    aria-label={`${dotName(item.dotId)} tokens today`}
                    aria-valuemin={0}
                    aria-valuemax={limit}
                    aria-valuenow={item.today}
                    data-over={item.today >= limit}
                  >
                    <span style={{ width: `${share * 100}%` }} />
                  </div>
                  <span className="usage-numbers">
                    {tokenText(item.today)} today · {tokenText(item.month)}{' '}
                    month
                    <CostLine usage={item} />
                  </span>
                  {unreported && (
                    <span className="usage-note">
                      Some turns used a provider that reports no usage; they are
                      not counted.
                    </span>
                  )}
                  <BudgetEditor
                    usage={item}
                    onSaved={(next) =>
                      setUsage((list) =>
                        list.map((entry) =>
                          entry.dotId === next.dotId ? next : entry,
                        ),
                      )
                    }
                  />
                </li>
              );
            })}
          </ul>
        )}
        <p className="automations-hint">
          The owner is warned once a day when a Dot passes {tokenText(warnAt)}{' '}
          tokens. Over its budget, a Dot&apos;s background work waits until
          tomorrow; chat still works.
        </p>
        <ModelPrices models={models} onSaved={load} />
      </section>
    </div>
  );
}
