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
import type { Conversation, Dot, Trigger } from '../shared/types';
import './automations.css';

type ListedTrigger = Trigger & { url: string | null };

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

/** The owner's triggers, or one of them inside its flow (FlowsPage.tsx). */
export function AutomationsPanel({
  dots,
  conversations,
  version,
  only,
  onChanged,
  onOpenThread,
}: {
  dots: Dot[];
  conversations: Conversation[];
  /** Bumped when a trigger was created elsewhere, to reload. */
  version: number;
  /** Shows this trigger alone, without the heading. */
  only?: string;
  onChanged?: () => void;
  onOpenThread: (threadId: string) => void;
}) {
  const [triggers, setTriggers] = useState<ListedTrigger[]>([]);
  const [secret, setSecret] = useState<{ id: string; text: string }>();
  const [editing, setEditing] = useState<string>();
  // Kept apart: a refresh runs every few seconds and must not hide why an action failed.
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');

  const load = useCallback(() => {
    void api<{ triggers: ListedTrigger[] }>('/triggers')
      .then((listed) => {
        setTriggers(
          only
            ? listed.triggers.filter((one) => one.id === only)
            : listed.triggers,
        );
        setLoadError('');
      })
      .catch((e) => setLoadError(e.message));
  }, [only]);
  useEffect(() => {
    load();
    const timer = setInterval(load, 10_000);
    return () => clearInterval(timer);
  }, [load, version]);

  const act = (promise: Promise<unknown>) => {
    setActionError('');
    void promise
      .then(() => {
        load();
        onChanged?.();
      })
      .catch((e) => setActionError(e.message));
  };
  const threadTitle = (id: string) =>
    conversations.find((thread) => thread.id === id)?.title ?? 'Conversation';
  const dotName = (id: string) =>
    dots.find((dot) => dot.id === id)?.name ?? 'Dot';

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
        <h2 id="triggers-heading" className={only ? 'sr-only' : undefined}>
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
    </div>
  );
}
