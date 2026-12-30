// The open Dot, beside its chat. What people change often is changed right here and saved at once; the rest
// has a row that opens the full form at its page. Names and order are those of the form.
import { useEffect, useId, useRef, useState } from 'react';
import {
  ChevronRight,
  Monitor,
  Palette,
  Pause,
  Play,
  Settings2,
  SquarePen,
  X,
} from 'lucide-react';
import type { ApprovalMode, Dot, DotSpend, Task } from '../../shared/types';
import { costText, tokenText } from '../../shared/costs';
import { api } from '../api';
import { actsWithFullAccess } from '../dot-access';
import { DotColorPicker } from '../DotColorPicker';
import { DotLookPicker } from '../DotLookPicker';
import { DOT_INSTRUCTIONS_MAX } from '../dot-form';
import { advancedSummary, memorySummary } from '../dot-form-summary';
import { RoleAuthor } from '../dots/RoleAuthor';
import { Mascot, dotLook } from '../Mascot';
import { dotStatus } from '../sidebar/Sidebar';
import type { DotLive } from '../sidebar/useDotLive';
import { DotModel, type SaveDot } from './DotModel';
import '../dot-list.css';
import './dot-panel.css';

const APPROVALS: { value: ApprovalMode; label: string }[] = [
  { value: 'sensitive', label: 'Before sensitive actions' },
  { value: 'writes', label: 'Before any change' },
  { value: 'off', label: 'Never' },
];

/**
 * A text field that saves when the owner leaves it, and takes over what changed elsewhere. What was
 * typed stays until it is saved, also when that failed; `problem` says why it is not.
 */
function useSavedText(
  saved: string,
  refuse: (text: string) => string | false,
  save: (text: string) => Promise<boolean>,
) {
  const [text, setText] = useState(saved);
  const [problem, setProblem] = useState('');
  const known = useRef(saved);
  const saving = useRef<Promise<void>>(undefined);
  useEffect(() => {
    const before = known.current;
    known.current = saved;
    setText((now) => (now === before || now.trim() === saved ? saved : now));
  }, [saved]);
  return {
    text,
    problem,
    changed: text !== saved,
    /** The save that is running, or the last one. */
    saving,
    change: (next: string) => {
      setText(next);
      setProblem('');
    },
    settle: () => {
      const next = text.trim();
      if (next === saved) return setText(saved);
      const reason = refuse(next);
      if (reason) return setProblem(reason);
      saving.current = save(next).then((ok) => {
        if (!ok) setProblem('Not saved. Your text is still here.');
      });
    },
  };
}

/** What a Dot has scheduled, in a word or two. */
function scheduledText(tasks: Task[]): string {
  const ahead = tasks.filter(
    ({ status, nextRunAt }) =>
      status === 'queued' || status === 'running' || nextRunAt,
  );
  const active = ahead.filter(({ status }) => status !== 'paused').length;
  if (active) return `${active} active`;
  return tasks.some(({ status }) => status === 'paused') ? 'Paused' : 'None';
}

/** What it may use, as far as the Dot itself says it: its connectors would need a request. */
function usesText(dot: Dot, full: boolean): string {
  if (full) return 'Everything';
  const spaces = dot.spaceIds.length;
  return `${spaces || 'No'} ${spaces === 1 ? 'Space' : 'Spaces'}${dot.researchAllowed ? ', web pages' : ''}`;
}

function Row({
  label,
  value,
  onClick,
}: {
  label: string;
  value?: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className="dot-row dot-panel-row" onClick={onClick}>
      <span className="dot-row-title">{label}</span>
      {value && <small className="dot-row-help dot-cut">{value}</small>}
      <ChevronRight size={16} aria-hidden />
    </button>
  );
}

const SAVED_LATER = 'Saved when you leave the field';

export function DotPanel({
  dot,
  dots,
  live,
  tasks,
  defaultModel,
  onSave,
  onClose,
  onNewChat,
  onTogglePause,
  onComputer,
  onEdit,
  onFlows,
  onUsage,
}: {
  dot: Dot;
  dots: Dot[];
  live?: DotLive;
  /** The scheduled work in this Dot's chats. */
  tasks: Task[];
  defaultModel: string | null;
  onSave: SaveDot;
  onClose: () => void;
  onNewChat: () => void;
  onTogglePause: () => void;
  onComputer: () => void;
  /** Opens the full form, at one of its sections. */
  onEdit: (section?: string) => void;
  onFlows: () => void;
  onUsage: () => void;
}) {
  const asksId = useId();
  const [look, setLook] = useState(false);
  const [spend, setSpend] = useState<DotSpend>();
  const name = useSavedText(
    dot.name,
    (text) => !text && 'Not saved. A Dot needs a name.',
    (text) => onSave({ name: text }),
  );
  const role = useSavedText(
    dot.instructions,
    (text) => text.length < 3 && 'Not saved. Write at least 3 characters.',
    (text) => onSave({ instructions: text }),
  );
  /** The full form starts from what is saved, so it waits for a text that is being saved. */
  const edit = async (section?: string) => {
    await Promise.all([name.saving.current, role.saving.current]);
    onEdit(section);
  };
  const status = dotStatus(dot, live);
  useEffect(() => {
    let active = true;
    api<{ dots: DotSpend[] }>('/usage').then(
      (usage) =>
        active && setSpend(usage.dots.find((item) => item.dotId === dot.id)),
      // The row stays without a number; the Usage page says what is wrong.
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [dot.id]);
  const full = actsWithFullAccess(dot);
  return (
    <aside className="result-pane dot-panel" aria-label={`About ${dot.name}`}>
      <div className="pane-header">
        <strong>About {dot.name}</strong>
        <span className="dot-panel-tools">
          <button
            type="button"
            className="icon-button"
            aria-label="All settings of this Dot"
            title="All settings"
            onClick={() => void edit()}
          >
            <Settings2 size={16} aria-hidden />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Close this panel"
            title="Close"
            onClick={onClose}
          >
            <X size={16} aria-hidden />
          </button>
        </span>
      </div>
      <div className="dot-panel-body">
        <div className="dot-panel-hero">
          <button
            type="button"
            className="dot-panel-face"
            aria-expanded={look}
            aria-label={`Change how ${dot.name} looks`}
            title="Change the look"
            onClick={() => setLook(!look)}
          >
            <Mascot
              identity={dot.id}
              {...dotLook(dot)}
              name={dot.name}
              decorative
              state={dot.paused ? 'paused' : (live?.state ?? 'idle')}
            />
            <span className="dot-panel-brush">
              <Palette size={13} aria-hidden />
            </span>
          </button>
          <input
            className="dot-panel-name"
            aria-label="Name"
            value={name.text}
            maxLength={40}
            onChange={(event) => name.change(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing)
                event.currentTarget.blur();
            }}
            onBlur={name.settle}
          />
          {name.problem ? (
            <p className="dot-panel-hint is-problem" role="alert">
              {name.problem}
            </p>
          ) : (
            name.changed && <p className="dot-panel-hint">{SAVED_LATER}</p>
          )}
          <span className={`dot-panel-state ${status.tone}`}>
            {status.tone === 'idle' ? 'Ready' : status.text}
          </span>
          <div className="dot-panel-quick">
            <button type="button" onClick={onNewChat}>
              <SquarePen size={16} aria-hidden /> New chat
            </button>
            <button type="button" onClick={onComputer}>
              <Monitor size={16} aria-hidden /> Computer
            </button>
            <button type="button" onClick={onTogglePause}>
              {dot.paused ? (
                <Play size={16} aria-hidden />
              ) : (
                <Pause size={16} aria-hidden />
              )}
              {dot.paused ? 'Resume' : 'Pause'}
            </button>
          </div>
        </div>
        {look && (
          <div className="dot-panel-look">
            <DotColorPicker
              value={dot.color ?? null}
              onChange={(color) => void onSave({ color })}
              identity={dot.id}
              name={dot.name}
              species={dot.species ?? null}
              gear={dot.gear ?? 'none'}
            />
            <DotLookPicker
              identity={dot.id}
              color={dot.color ?? null}
              species={dot.species ?? null}
              gear={dot.gear ?? 'none'}
              onSpecies={(species) => void onSave({ species })}
              onGear={(gear) => void onSave({ gear })}
            />
          </div>
        )}
        <section className="dot-panel-group">
          <h3>What it does</h3>
          <textarea
            className="dot-panel-role"
            aria-label="Role instructions"
            rows={5}
            maxLength={DOT_INSTRUCTIONS_MAX}
            value={role.text}
            onChange={(event) => role.change(event.target.value)}
            onBlur={role.settle}
          />
          {(role.changed || role.problem) && (
            <p className="dot-panel-hint">
              {role.problem ? (
                <span className="is-problem" role="alert">
                  {role.problem}
                </span>
              ) : (
                <span>{SAVED_LATER}</span>
              )}
              <span>
                {role.text.length} / {DOT_INSTRUCTIONS_MAX}
              </span>
            </p>
          )}
          <RoleAuthor dot={dot} dots={dots} />
        </section>
        <div className="dot-list">
          {dot.agentEndpoint ? (
            <Row label="Your own agent" onClick={() => void edit('agent')} />
          ) : (
            <>
              <div className="dot-row dot-panel-model">
                <span className="dot-row-title" aria-hidden="true">
                  Model
                </span>
                <DotModel
                  dot={dot}
                  defaultLabel={defaultModel}
                  onSave={onSave}
                  row
                />
              </div>
              <div className="dot-row">
                <label className="dot-row-title" htmlFor={asksId}>
                  When it asks you
                </label>
                <select
                  id={asksId}
                  className="dot-select"
                  value={full ? 'full' : (dot.approvalMode ?? 'sensitive')}
                  onChange={({ target: { value } }) => {
                    // The form says what full access means before it counts.
                    if (value === 'full') return void edit('approvals');
                    void onSave({
                      approvalMode: value as ApprovalMode,
                      ...(full ? { fullAccess: false } : {}),
                    });
                  }}
                >
                  {APPROVALS.map(({ value, label }) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                  <option value="full">
                    {full ? 'Full access' : 'Full access…'}
                  </option>
                </select>
              </div>
            </>
          )}
          <Row
            label="What it may use"
            value={usesText(dot, full)}
            onClick={() => void edit('connectors')}
          />
          <Row
            label="Memory"
            value={memorySummary({
              fullAccess: full,
              memory: dot.memoryAllowed,
              pastChats: !!dot.historySearch,
              noteTyped: false,
            })}
            onClick={() => void edit('memory')}
          />
          <Row
            label="Other Dots"
            // Who it hands work to would need a request.
            {...(full || dot.manages?.length
              ? { value: 'May change FullDots' }
              : {})}
            onClick={() => void edit('team')}
          />
          <Row
            label="Advanced"
            value={advancedSummary({
              effort: dot.reasoningEffort ?? null,
              fallback: !!dot.fallbackModel,
              replies:
                (dot.richReplies ?? null) !== null || dot.showGuesses === false,
              // It has a row of its own here.
              agent: false,
            })}
            onClick={() => void edit('fallback')}
          />
        </div>
        <div className="dot-list">
          <Row
            label="Scheduled work"
            value={scheduledText(tasks)}
            onClick={onFlows}
          />
          <Row
            label="Used this month"
            {...(spend
              ? {
                  value: `${tokenText(spend.month)} tokens${spend.cost.month.amount === null ? '' : `, ${costText(spend.cost.month)}`}`,
                }
              : {})}
            onClick={onUsage}
          />
        </div>
      </div>
    </aside>
  );
}
