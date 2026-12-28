// How a turn was worked out, as a list of steps: what the model thought and the tools it used, in
// order. Open while it works, folded once the reply starts.
import { useEffect, useId, useRef, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  CircleAlert,
  Image,
  Lightbulb,
  Search,
  Square,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { SEARCH_IMAGES } from '../../shared/pictures';
import { replyAsMarkdown } from '../../shared/reply-parts/as-text';
import { toolStepLabel } from '../../shared/step-label';
import type { TurnStep } from '../chat-turns';
import { formatDuration } from '../ComputerActivity';
import { clipText, describeComputerStep } from '../ComputerToolCard';
import { Markdown } from '../Markdown';
import { useStopwatch } from './Thinking';

interface Row {
  id: string;
  icon: LucideIcon;
  title: string;
  /** Markdown of a thought, or what a tool was asked for. */
  body: string;
  thought: boolean;
  state: 'running' | 'done' | 'failed' | 'interrupted';
}

/** Models put a bold line above each part of what they think: every part is a step of its own. */
export function splitThought(text: string): { title: string; body: string }[] {
  return text
    .trim()
    .split(/\n+(?=\*\*[^*\n]+\*\*)/)
    .map((part) => {
      const [, title = '', body = part] =
        /^\*\*([^*\n]+)\*\*\s*([\s\S]*)$/.exec(part) ?? [];
      return { title: title.replace(/[.:]$/, ''), body };
    });
}

const ICONS: Record<string, LucideIcon> = {
  search_web: Search,
  [SEARCH_IMAGES]: Image,
};
const ASKED_FOR = ['query', 'title', 'name', 'url', 'path'];

function askedFor(raw: string): string {
  try {
    const args = JSON.parse(raw) as Record<string, unknown>;
    const value = ASKED_FOR.map((key) => args[key]).find(
      (item) => typeof item === 'string',
    );
    return clipText((value as string | undefined) ?? '');
  } catch {
    // Still streaming in.
    return '';
  }
}

function rowsOf(
  steps: readonly TurnStep[],
  results: ReadonlyMap<string, string>,
  live: boolean,
): Row[] {
  return steps.flatMap((step, index): Row[] => {
    if ('thought' in step) {
      const parts = splitThought(step.thought);
      return parts.map(({ title, body }, part) => ({
        id: `${step.id}:${part}`,
        icon: Lightbulb,
        title,
        body,
        thought: true,
        state:
          live && index === steps.length - 1 && part === parts.length - 1
            ? 'running'
            : 'done',
      }));
    }
    const { id, function: called } = step.call;
    const { state, message } = describeComputerStep(
      { id, name: called.name },
      results.get(id),
      { live },
    );
    return [
      {
        id,
        icon:
          ICONS[called.name] ??
          (called.name.startsWith('read_') ? BookOpen : Wrench),
        title: toolStepLabel(called.name),
        body: [askedFor(called.arguments), message].filter(Boolean).join(' · '),
        thought: false,
        state,
      },
    ];
  });
}

const STATE_ICONS = { done: Check, failed: CircleAlert, interrupted: Square };
const STATE_TEXT = { failed: 'Failed', interrupted: 'Stopped' };

export function TurnSteps({
  steps,
  results,
  live,
}: {
  steps: readonly TurnStep[];
  /** Tool results by call id. */
  results: ReadonlyMap<string, string>;
  live: boolean;
}) {
  const [choice, setChoice] = useState<boolean>();
  const open = choice ?? live;
  const elapsed = formatDuration(useStopwatch(live));
  const panel = useId();
  const scroller = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const rows = rowsOf(steps, results, live);
  const current = rows.at(-1);
  const growth = `${rows.length}:${current?.body.length}`;
  useEffect(() => {
    const element = scroller.current;
    if (live && follow.current && element)
      element.scrollTop = element.scrollHeight;
  }, [live, growth]);
  const thought = rows.some((row) => row.thought);
  // Steps loaded from history carry no times, so they show none.
  const title = live
    ? current?.state === 'running' && !current.thought
      ? current.title
      : 'Thinking'
    : `${thought ? 'Thought' : 'Worked'}${elapsed ? ` for ${elapsed}` : ' it through'}`;
  return (
    <div className={`chat-steps${live ? ' is-live' : ''}`}>
      <button
        type="button"
        className="chat-steps-toggle"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setChoice(!open)}
      >
        <span className={live ? 'chat-shimmer' : undefined}>{title}</span>
        {live && elapsed && (
          <span className="chat-elapsed" aria-hidden="true">
            {elapsed}
          </span>
        )}
        {rows.length > 1 && (
          <span className="chat-steps-count">{rows.length} steps</span>
        )}
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      <div
        id={panel}
        className="chat-steps-panel"
        data-open={open}
        inert={!open}
      >
        <div
          ref={scroller}
          className="chat-steps-scroll"
          role="region"
          aria-label="Steps"
          tabIndex={0}
          onScroll={({ currentTarget: element }) => {
            follow.current =
              element.scrollHeight - element.scrollTop - element.clientHeight <
              20;
          }}
        >
          <ol>
            {rows.map((row) => {
              const Icon = row.icon;
              const State =
                row.state === 'running' ? undefined : STATE_ICONS[row.state];
              return (
                <li key={row.id} data-state={row.state}>
                  <span className="chat-step-icon" aria-hidden="true">
                    <Icon size={13} />
                  </span>
                  <div className="chat-step-text">
                    {row.title && <strong>{row.title}</strong>}
                    {row.thought ? (
                      <Markdown content={replyAsMarkdown(row.body)} />
                    ) : (
                      row.body && <p>{row.body}</p>
                    )}
                  </div>
                  {!row.thought && (
                    <span className="chat-step-state">
                      {State ? (
                        <State size={12} aria-hidden="true" />
                      ) : (
                        <span className="chat-activity-spinner" />
                      )}
                      {(row.state === 'failed' ||
                        row.state === 'interrupted') && (
                        <span className="chat-activity-sr">
                          {STATE_TEXT[row.state]}
                        </span>
                      )}
                    </span>
                  )}
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
