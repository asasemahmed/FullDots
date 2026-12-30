// How much of a subscription is used, on the page of its provider.
import { useEffect, useState } from 'react';
import type { PlanUsage as Usage } from '../shared/model-presets';
import { providerRequest } from './ModelProviderGallery';

const NAMES: Record<Usage['limits'][number]['id'], string> = {
  rolling: '5 hours',
  weekly: 'This week',
  monthly: 'This month',
};

/** "18:30" today, "Mon 02:00" this week, "1 Jan" later. */
export function resetTime(at: number, now = Date.now()): string {
  const date = new Date(at);
  if (at - now > 6 * 24 * 3_600_000)
    return date.toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
    });
  const today = date.toDateString() === new Date(now).toDateString();
  return date.toLocaleString(undefined, {
    ...(today ? {} : { weekday: 'short' }),
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function PlanMeters({ limits, now }: Usage & { now?: number }) {
  return (
    <ul className="mp-plan" aria-label="Plan usage">
      {limits.map(({ id, percent, usedUp, resetsAt }) => (
        <li key={id} data-used-up={usedUp || undefined}>
          <span>{NAMES[id]}</span>
          <span
            className="mp-plan-bar"
            role="meter"
            aria-label={NAMES[id]}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
          >
            <span style={{ width: `${percent}%` }} />
          </span>
          <span>
            {usedUp ? 'Used up' : `${percent}% used`}
            {resetsAt && (percent > 0 || usedUp) && (
              <small>
                {usedUp ? 'Back' : 'Resets'} {resetTime(resetsAt, now)}
              </small>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

export function PlanUsage({ providerId }: { providerId: string }) {
  const [plan, setPlan] = useState<Usage | { error: string }>();
  useEffect(() => {
    let active = true;
    providerRequest<Usage | { error: string }>(
      `/model-providers/${encodeURIComponent(providerId)}/plan`,
    )
      .catch((error: unknown) => ({ error: (error as Error).message }))
      .then((next) => active && setPlan(next));
    return () => {
      active = false;
    };
  }, [providerId]);
  if (!plan) return null;
  return 'error' in plan ? (
    <p className="cs-muted">Plan usage is not known. {plan.error}</p>
  ) : (
    <PlanMeters {...plan} />
  );
}
