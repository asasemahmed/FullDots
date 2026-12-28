// The work that starts by itself, drawn as lines: when it starts, which Dot does it, and what it
// does, with a dot for each of its latest runs. Below them, everything that ran once.
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CircleAlert,
  CirclePause,
  Clock3,
  LoaderCircle,
  Play,
  Plus,
  Radar,
  Search,
  Webhook,
  Workflow,
  Zap,
} from 'lucide-react';
import { api } from '../api';
import { AutomationsPanel } from '../AutomationsPanel';
import { useLiveRefresh } from '../live-refresh';
import { Mascot, dotLook } from '../Mascot';
import { SideColumn, SideItem } from '../pages/Page';
import { TaskRow, taskWaits } from '../TaskPresentation';
import type {
  Approval,
  Conversation,
  Dot,
  Handoff,
  RunMark,
  State,
  Trigger,
  WorkspaceState,
} from '../../shared/types';
import {
  FLOW_STATE_TEXT,
  flowsOf,
  isFlowTask,
  type Flow,
  type FlowState,
} from './flow-model';
import { TaskDetail, type Mutate } from './TaskDetail';
import './flows.css';

type Filter = 'all' | FlowState | `dot:${string}`;

const FILTERS: { id: FlowState; icon: typeof Play }[] = [
  { id: 'running', icon: LoaderCircle },
  { id: 'attention', icon: CircleAlert },
  { id: 'on', icon: Play },
  { id: 'off', icon: CirclePause },
];

function Face({ dot }: { dot: Dot }) {
  return (
    <Mascot
      identity={dot.id}
      {...dotLook(dot)}
      name={dot.name}
      small
      decorative
    />
  );
}

/** One flow as a line of three stops. */
export function FlowLine({
  flow,
  dot,
  chat,
  open,
  onToggle,
}: {
  flow: Flow;
  dot?: Dot;
  chat?: string;
  open: boolean;
  onToggle: () => void;
}) {
  const Icon = !flow.trigger
    ? Clock3
    : flow.trigger.kind === 'webhook'
      ? Webhook
      : Radar;
  return (
    <button
      type="button"
      className="flow-line"
      aria-expanded={open}
      onClick={onToggle}
    >
      <span className="flow-stop">
        <span className="flow-mark">
          <Icon size={17} aria-hidden />
        </span>
        <span className="flow-text">
          <strong>{flow.when}</strong>
          <small>{flow.next}</small>
        </span>
      </span>
      <span className="flow-wire" aria-hidden />
      <span className="flow-stop">
        <span className="flow-face">{dot && <Face dot={dot} />}</span>
        <span className="flow-text">
          <strong>{dot?.name ?? 'No Dot'}</strong>
          {chat && <small>{chat}</small>}
        </span>
      </span>
      <span className="flow-wire" aria-hidden />
      <span className="flow-stop is-what">
        <span className="flow-text">
          <strong>{flow.what}</strong>
          <span className="flow-runs">
            {flow.runs.map((run) => (
              <span
                key={run.id}
                data-status={run.status}
                title={`${run.status}, ${new Date(run.at).toLocaleString()}`}
              />
            ))}
            <small>
              {flow.task?.maxRuns
                ? `${flow.task.runCount} of ${flow.task.maxRuns} runs`
                : flow.runs.length
                  ? flow.runs.length === 1
                    ? 'Last run'
                    : `Last ${flow.runs.length} runs`
                  : 'No runs yet'}
              {flow.runs.at(-1)?.status === 'failed' && ', the newest failed'}
            </small>
          </span>
        </span>
      </span>
      <span className="flow-state">{FLOW_STATE_TEXT[flow.state]}</span>
    </button>
  );
}

function NewFlow({
  dots,
  onStart,
  onClose,
}: {
  dots: Dot[];
  onStart: (dot: Dot, kind: 'schedule' | 'trigger') => Promise<void>;
  onClose: () => void;
}) {
  const [dot, setDot] = useState(dots[0]!);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const start = (kind: 'schedule' | 'trigger') => {
    setBusy(true);
    setError('');
    onStart(dot, kind)
      .then(onClose)
      .catch((e) => {
        setError(e.message);
        setBusy(false);
      });
  };
  return (
    <section className="flow-new" aria-label="New flow">
      <fieldset>
        <legend>Who does it?</legend>
        {dots.map((item) => (
          <button
            key={item.id}
            type="button"
            className="flow-pick"
            aria-pressed={dot.id === item.id}
            onClick={() => setDot(item)}
          >
            <Face dot={item} /> {item.name}
          </button>
        ))}
      </fieldset>
      <fieldset disabled={busy}>
        <legend>What starts it?</legend>
        <button
          type="button"
          className="flow-pick"
          onClick={() => start('schedule')}
        >
          <Clock3 size={16} aria-hidden /> A time
        </button>
        <button
          type="button"
          className="flow-pick"
          onClick={() => start('trigger')}
        >
          <Zap size={16} aria-hidden /> Something that happens
        </button>
      </fieldset>
      {error && (
        <p className="chat-error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

export function FlowsPage({
  focus,
  state,
  workspace,
  approvals,
  handoffs,
  version,
  mutate,
  onRefresh,
  onOpenThread,
  onOpenInbox,
  onSchedule,
  onTrigger,
}: {
  /** A link to one task: its line is open, whatever the page showed before. */
  focus?: { taskId: string };
  state: State;
  workspace: WorkspaceState;
  approvals: Approval[];
  handoffs: Handoff[];
  /** Bumped when a trigger was created elsewhere, to reload. */
  version: number;
  mutate: Mutate;
  onRefresh: () => Promise<void>;
  onOpenThread: (id: string) => void;
  onOpenInbox: () => void;
  onSchedule: (threadId: string) => void;
  onTrigger: (threadId: string, dotId: string) => void;
}) {
  const [triggers, setTriggers] = useState<Trigger[]>([]);
  const [runs, setRuns] = useState<RunMark[]>([]);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [search, setSearch] = useState('');
  const [followed, setFollowed] = useState<typeof focus>();
  const load = useCallback(
    () =>
      Promise.all([
        api<{ triggers: Trigger[] }>('/triggers'),
        api<{ runs: RunMark[] }>('/runs'),
      ])
        .then(([listed, ran]) => {
          setTriggers(listed.triggers);
          setRuns(ran.runs);
          setError('');
        })
        .catch((e) => setError(e.message)),
    // A new trigger makes a new `load`, which runs at once.
    [version],
  );
  useLiveRefresh(load, ['task.changed', 'workspace.changed']);
  useEffect(() => {
    if (!focus) return;
    setFilter('all');
    setSearch('');
    setOpen(focus.taskId);
    setFollowed(focus);
  }, [focus]);
  // Only now, because a page that opens goes to its top first. A new task can be in the list a moment
  // later than its link.
  const focused =
    !!focus &&
    followed === focus &&
    state.tasks.some(({ id }) => id === focus.taskId);
  useEffect(() => {
    if (focused)
      document
        .getElementById(`flow-${focus.taskId}`)
        ?.scrollIntoView?.({ block: 'nearest' });
  }, [focus, focused]);

  const { dots, conversations } = workspace;
  const flows = useMemo(
    () =>
      flowsOf(
        state.tasks,
        triggers,
        runs,
        (id) => conversations.find((chat) => chat.id === id)?.dotId,
        (threadId) => taskWaits({ threadId }, approvals, handoffs),
      ),
    [state.tasks, triggers, runs, conversations, approvals, handoffs],
  );
  const dotOf = (flow: Flow) => dots.find((dot) => dot.id === flow.dotId);
  const words = search.trim().toLowerCase();
  const has = (...texts: (string | undefined)[]) =>
    texts.join(' ').toLowerCase().includes(words);
  const shows = (flow: Flow, by: Filter) =>
    by === 'all' || flow.state === by || `dot:${flow.dotId}` === by;
  const shown = flows.filter(
    (flow) =>
      shows(flow, filter) &&
      has(flow.what, flow.task?.prompt, flow.when, dotOf(flow)?.name),
  );
  const count = (by: Filter) => flows.filter((flow) => shows(flow, by)).length;
  const once = state.tasks.filter(
    (task) => !isFlowTask(task) && has(task.prompt),
  );
  const toggle = (id: string) => setOpen(open === id ? undefined : id);
  const detail = (id: string) => {
    const task = state.tasks.find((item) => item.id === id);
    return (
      task && (
        <TaskDetail
          task={task}
          dots={workspace.dots}
          settings={state.settings}
          mutate={mutate}
          onOpenThread={onOpenThread}
        />
      )
    );
  };

  return (
    <main className="main-content flows-page">
      <SideColumn title="Flows">
        <SideItem
          icon={<Workflow size={16} aria-hidden />}
          label="All flows"
          count={flows.length}
          active={filter === 'all'}
          onClick={() => setFilter('all')}
        />
        {FILTERS.map(({ id, icon: Icon }) => (
          <SideItem
            key={id}
            icon={<Icon size={16} aria-hidden />}
            label={FLOW_STATE_TEXT[id]}
            count={count(id)}
            active={filter === id}
            onClick={() => setFilter(id)}
          />
        ))}
        <h3 className="side-heading">Dots</h3>
        {dots.map((dot) => (
          <SideItem
            key={dot.id}
            icon={<Face dot={dot} />}
            label={dot.name}
            count={count(`dot:${dot.id}`)}
            active={filter === `dot:${dot.id}`}
            onClick={() => setFilter(`dot:${dot.id}`)}
          />
        ))}
      </SideColumn>
      <header className="page-top">
        <div>
          <h1>Flows</h1>
          <p>
            Work that starts by itself, at a time or when something happens.
          </p>
        </div>
        <button
          type="button"
          className="primary"
          aria-expanded={adding}
          disabled={!!workspace.setup.missing.length}
          onClick={() => setAdding(!adding)}
        >
          <Plus size={15} aria-hidden /> New flow
        </button>
      </header>
      {error && (
        <p className="automations-error" role="alert">
          <CircleAlert size={15} aria-hidden /> {error}
        </p>
      )}
      {adding && (
        <NewFlow
          dots={dots}
          onClose={() => setAdding(false)}
          onStart={async (dot, kind) => {
            const chat = await api<Conversation>('/conversations', 'POST', {
              dotId: dot.id,
            });
            await onRefresh();
            if (kind === 'schedule') onSchedule(chat.id);
            else onTrigger(chat.id, dot.id);
          }}
        />
      )}
      <label className="search-box">
        <Search size={16} aria-hidden />
        <input
          aria-label="Search tasks"
          placeholder="Find a task"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </label>
      <div className="flow-canvas">
        {shown.length ? (
          <ul>
            {shown.map((flow) => (
              <li
                key={flow.id}
                id={`flow-${flow.id}`}
                className="flow"
                data-state={flow.state}
              >
                <FlowLine
                  flow={flow}
                  dot={dotOf(flow)}
                  chat={
                    conversations.find((chat) => chat.id === flow.threadId)
                      ?.title
                  }
                  open={open === flow.id}
                  onToggle={() => toggle(flow.id)}
                />
                {open === flow.id && flow.waits.length > 0 && (
                  <button
                    type="button"
                    className="secondary flow-wait"
                    onClick={onOpenInbox}
                  >
                    {flow.waits[0]}. Open the Inbox
                  </button>
                )}
                {open === flow.id &&
                  (flow.trigger ? (
                    <AutomationsPanel
                      only={flow.id}
                      dots={dots}
                      conversations={conversations}
                      version={version}
                      onChanged={() => void load()}
                      onOpenThread={onOpenThread}
                    />
                  ) : (
                    detail(flow.id)
                  ))}
              </li>
            ))}
          </ul>
        ) : (
          <div className="flow-empty">
            <Workflow size={28} strokeWidth={1.4} aria-hidden />
            <h2>{flows.length ? 'No flows here' : 'Nothing runs by itself'}</h2>
            <p>
              {flows.length
                ? words
                  ? 'No flow has these words.'
                  : 'Choose another group on the left.'
                : 'Try a morning summary at 8:00, or a reply to every new order.'}
            </p>
          </div>
        )}
      </div>

      <section aria-labelledby="once-heading">
        <h2 id="once-heading" className="flow-once-head">
          Ran once
        </h2>
        <div className="task-list">
          {once.map((task) => (
            <div key={task.id} id={`flow-${task.id}`}>
              <TaskRow
                task={task}
                waits={taskWaits(task, approvals, handoffs)}
                onWaitingClick={onOpenInbox}
                onClick={() => toggle(task.id)}
              />
              {open === task.id && detail(task.id)}
            </div>
          ))}
        </div>
        {!once.length && (
          <p className="automations-empty">
            {search
              ? 'No task has these words.'
              : 'Single tasks, and work a trigger or another Dot started, show here.'}
          </p>
        )}
      </section>
    </main>
  );
}
