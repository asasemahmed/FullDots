import {
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import {
  Bookmark,
  CircleAlert,
  Cpu,
  EyeOff,
  FileInput,
  FolderLock,
  GraduationCap,
  Info,
  NotebookPen,
  ListChecks,
  Plug,
  Radio,
  Users,
  Monitor,
  Moon,
  Server,
  Settings2,
  ShieldCheck,
  Sparkles,
  Sun,
  X,
  type LucideIcon,
} from 'lucide-react';
import { api } from './api';
import { useModalDialog } from './useModalDialog';
import { parseToolkitField } from '../shared/composio';
import { ComposioAccounts } from './ComposioAccounts';
import { ConnectorsSettings } from './ConnectorsSettings';
import { ComputersSettings } from './ComputersSettings';
import { ImportSettings } from './import/ImportSettings';
import { ChannelsSettings } from './ChannelsSettings';
import { SpeechSettings } from './voice-notes/SpeechSettings';
import {
  ApprovalModeField,
  DotConnectorGrants,
  type GrantInput,
} from './DotConnectorGrants';
import { DotColorPicker } from './DotColorPicker';
import { DotLookPicker } from './DotLookPicker';
import { DotNotes } from './DotNotes';
import { ExportDotButton, ImportDotPanel } from './DotPack';
import { DotRulesEditor } from './DotRulesEditor';
import { Mascot } from './Mascot';
import { ModelPicker, modelFields, type ModelChoice } from './ModelPicker';
import { ModelProvidersSettings } from './ModelProvidersSettings';
import { ReasoningEffortField } from './ReasoningEffortField';
import { PromptsSettings } from './palette/PromptsSettings';
import { PrivateNamesSettings } from './private-names/PrivateNamesSettings';
import { SkillsSettings } from './skills/SkillsSettings';
import { TryFirstField } from './first-try/TryFirstField';
import { readTopics } from '../shared/first-try';
import type { ScheduleProposal } from '../shared/schedule-proposal';
import {
  ScheduleFields,
  newSchedule,
  scheduleOf,
  schedulePayload,
  type ScheduleDraft,
} from './schedule/ScheduleFields';
import { useThemePreference, type ThemePreference } from './theme';
import { DotDelegatesField } from './teams/DotDelegatesField';
import { SCHEDULE_KINDS, type ScheduleKind } from './schedule/kinds';
import { HoldOutgoing } from './signing/HoldOutgoing';
import { OutsideTextField } from './outside-text/OutsideTextField';
import {
  CodingAgentsField,
  type CodingProviderChoice,
} from './CodingAgentsField';
import type {
  ApprovalMode,
  ConnectorView,
  Dot,
  DotColor,
  DotGear,
  DotSpecies,
  DotConnectorGrant,
  Memory,
  State,
  WorkspaceState,
} from '../shared/types';
import type { ReasoningEffort } from '../shared/reasoning-effort';
import { emptyRules, type DotRules } from '../shared/rules';
import './dialog.css';
export type Dialog =
  | { type: 'space' }
  | { type: 'dot'; dot?: Dot; spaceId: string }
  | { type: 'settings'; tab?: SettingsTab }
  | { type: 'memory'; memory?: Memory }
  | {
      type: 'schedule';
      threadId: string;
      prompt?: string;
      /** What a Dot proposed, to begin with. */
      proposal?: ScheduleProposal;
    };
export type SettingsTab =
  | 'general'
  | 'models'
  | 'connectors'
  | 'computers'
  | 'channels'
  | 'prompts'
  | 'skills'
  | 'names'
  | 'import'
  | 'about';
const SETTINGS_TABS: { id: SettingsTab; label: string; icon: LucideIcon }[] = [
  { id: 'general', label: 'General', icon: Settings2 },
  { id: 'models', label: 'Models', icon: Cpu },
  { id: 'connectors', label: 'Connectors', icon: Plug },
  { id: 'computers', label: 'Computers', icon: Server },
  { id: 'channels', label: 'Channels', icon: Radio },
  { id: 'prompts', label: 'Prompts', icon: Bookmark },
  { id: 'skills', label: 'Skills', icon: GraduationCap },
  { id: 'names', label: 'Private names', icon: EyeOff },
  { id: 'import', label: 'Import', icon: FileInput },
  { id: 'about', label: 'About', icon: Info },
];
const TAB_STORAGE_KEY = 'fulldots-settings-tab';
/** The tab used last time; storage can be missing or blocked, so every access is guarded. */
export function readStoredTab(): SettingsTab {
  try {
    const stored = localStorage.getItem(TAB_STORAGE_KEY);
    if (SETTINGS_TABS.some((item) => item.id === stored))
      return stored as SettingsTab;
  } catch {
    /* private window or blocked storage */
  }
  return 'general';
}
function storeTab(tab: SettingsTab) {
  try {
    localStorage.setItem(TAB_STORAGE_KEY, tab);
  } catch {
    /* ignore */
  }
}

/** Longest role instructions the server accepts. */
const DOT_INSTRUCTIONS_MAX = 2000;

/** One titled group of the Dot form: icon tile, title, one-line description, then the fields. */
function DotSection({
  id,
  icon: Icon,
  title,
  description,
  children,
}: {
  id: string;
  icon: LucideIcon;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="dlg-section" role="group" aria-labelledby={`dot-sec-${id}`}>
      <div className="dlg-section-head">
        <span className="dlg-icon" aria-hidden="true">
          <Icon size={16} strokeWidth={1.9} />
        </span>
        <div>
          <h3 id={`dot-sec-${id}`}>{title}</h3>
          <p>{description}</p>
        </div>
      </div>
      <div className="dlg-section-body">{children}</div>
    </div>
  );
}

const THEME_OPTIONS: {
  value: ThemePreference;
  label: string;
  icon: LucideIcon;
}[] = [
  { value: 'system', label: 'System', icon: Monitor },
  { value: 'light', label: 'Light', icon: Sun },
  { value: 'dark', label: 'Dark', icon: Moon },
];

/** Appearance: follow the operating system, or pin one theme. Applies at once and is saved per browser. */
function ThemeField() {
  const { preference, theme, setPreference } = useThemePreference();
  return (
    <fieldset className="theme-field">
      <legend className="theme-field-label">Appearance</legend>
      <p className="theme-field-note">
        Dark unless you pick another. System follows your device. Every screen
        has a light and a dark version.
      </p>
      <div className="theme-choice">
        {THEME_OPTIONS.map(({ value, label, icon: Icon }) => (
          <label
            key={value}
            className={`theme-option${preference === value ? ' is-active' : ''}`}
          >
            <input
              type="radio"
              name="theme"
              value={value}
              checked={preference === value}
              onChange={() => setPreference(value)}
            />
            <Icon size={16} aria-hidden="true" />
            <span>{label}</span>
          </label>
        ))}
      </div>
      <p className="theme-field-status" role="status">
        Using the {theme} theme.
      </p>
    </fieldset>
  );
}

/** A permission row with a real checkbox (role switch) drawn as a toggle. */
function DotSwitchRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="dlg-switch-row">
      <span className="dlg-switch-text">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <input
        type="checkbox"
        role="switch"
        className="dlg-sr"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="dlg-switch-track" aria-hidden="true" />
    </label>
  );
}

/** The two workspace-wide permission switches, shared by the Dot form and Settings. */
function PermissionRows({
  research,
  memory,
  onResearch,
  onMemory,
}: {
  research: boolean;
  memory: boolean;
  onResearch: (value: boolean) => void;
  onMemory: (value: boolean) => void;
}) {
  return (
    <>
      <label className="permission-row">
        <input
          type="checkbox"
          checked={research}
          onChange={(e) => onResearch(e.target.checked)}
        />
        <span>
          <strong>Public-page research</strong>
          <small>
            Allow the server-side read-only browser tool. Global settings always
            take precedence.
          </small>
        </span>
      </label>
      <label className="permission-row">
        <input
          type="checkbox"
          checked={memory}
          onChange={(e) => onMemory(e.target.checked)}
        />
        <span>
          <strong>Use saved memories</strong>
          <small>
            Include your preferences in new turns. Changing permission stops
            active work.
          </small>
        </span>
      </label>
    </>
  );
}

/**
 * A Dot's rules or teammates. Saving replaces the whole set on the server, so it can be
 * changed and saved only after the saved one has loaded. A new Dot has nothing to load.
 */
function useDotSet<T>(
  dotId: string | undefined,
  part: 'rules' | 'team',
  read: (data: { rules?: T; delegateIds?: T }) => T | undefined,
  empty: () => T,
) {
  const [value, setValue] = useState<T>(empty);
  const [loaded, setLoaded] = useState(!dotId);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    // Nothing of the Dot shown before may reach this one.
    setValue(empty);
    setDirty(false);
    setError(null);
    setLoaded(!dotId);
    if (!dotId) return;
    let active = true;
    void api<{ rules?: T; delegateIds?: T }>(`/dots/${dotId}/${part}`)
      .then((data) => {
        if (!active) return;
        const saved = read(data);
        // An unreadable answer can still have status 200.
        if (!saved) throw new Error('The server sent an unreadable response.');
        setValue(saved);
        setLoaded(true);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'The request failed.');
      });
    return () => {
      active = false;
    };
  }, [dotId, attempt]);
  return {
    value,
    loaded,
    error,
    shouldSave: loaded && dirty,
    change: (next: T) => {
      setValue(next);
      setDirty(true);
    },
    retry: () => setAttempt((count) => count + 1),
    attempt,
  };
}

/** Says why a section of the Dot form is locked: still loading, or it could not load. */
function DotSetStatus({
  name,
  set,
}: {
  name: string;
  set: { loaded: boolean; error: string | null; retry: () => void };
}) {
  if (set.error)
    return (
      <div className="dlg-error dlg-load-status" role="alert">
        <span>
          Could not load the saved {name}, so they are locked. Saving leaves
          them unchanged. {set.error}
        </span>
        <button
          type="button"
          className="dlg-btn"
          aria-label={`Retry loading ${name}`}
          onClick={set.retry}
        >
          Retry
        </button>
      </div>
    );
  if (set.loaded) return null;
  return (
    <p className="dlg-hint dlg-load-status" role="status" aria-live="polite">
      Loading {name}…
    </p>
  );
}

export function WorkspaceDialog({
  dialog,
  state,
  workspace,
  onClose,
  onDialog,
  mutate,
}: {
  dialog: Dialog;
  state: State;
  workspace: WorkspaceState;
  onClose: () => void;
  /** Opens another dialog in place of this one. */
  onDialog?: (dialog: Dialog) => void;
  mutate: (path: string, method: string, body?: unknown) => Promise<boolean>;
}) {
  const [name, setName] = useState(
    dialog.type === 'dot' ? (dialog.dot?.name ?? '') : '',
  );
  const [text, setText] = useState(
    dialog.type === 'dot'
      ? (dialog.dot?.instructions ?? '')
      : dialog.type === 'memory'
        ? (dialog.memory?.text ?? '')
        : dialog.type === 'schedule'
          ? (dialog.proposal?.prompt ?? dialog.prompt ?? '')
          : '',
  );
  const [research, setResearch] = useState(
    dialog.type === 'dot'
      ? (dialog.dot?.researchAllowed ?? true)
      : state.settings.researchAllowed,
  );
  const [memory, setMemory] = useState(
    dialog.type === 'dot'
      ? (dialog.dot?.memoryAllowed ?? true)
      : state.settings.memoryAllowed,
  );
  const [guesses, setGuesses] = useState(
    dialog.type !== 'dot' || (dialog.dot?.showGuesses ?? true),
  );
  const [pastChats, setPastChats] = useState(
    dialog.type === 'dot' && !!dialog.dot?.historySearch,
  );
  const [apps, setApps] = useState(
    dialog.type === 'dot'
      ? !!dialog.dot?.composioAllowed
      : !!state.settings.composioAllowed,
  );
  const [tryFirst, setTryFirst] = useState(
    (state.settings.tryFirst ?? []).join(', '),
  );
  const [toolkits, setToolkits] = useState(
    dialog.type === 'dot'
      ? (dialog.dot?.composioToolkits ?? []).join(', ')
      : '',
  );
  const [spaceIds, setSpaceIds] = useState(
    dialog.type === 'dot' ? (dialog.dot?.spaceIds ?? [dialog.spaceId]) : [],
  );
  const [defaultSpace, setDefaultSpace] = useState(
    dialog.type === 'dot' ? (dialog.dot?.spaceId ?? dialog.spaceId) : '',
  );
  const proposal = dialog.type === 'schedule' ? dialog.proposal : undefined;
  const [schedule, setSchedule] = useState<ScheduleDraft>(() =>
    proposal ? scheduleOf(proposal) : newSchedule(),
  );
  const [scheduleKind, setScheduleKind] = useState<ScheduleKind>(
    proposal?.kind ?? 'repeat',
  );
  const kind = SCHEDULE_KINDS[scheduleKind];
  const [maxRuns, setMaxRuns] = useState('');
  const [holdOutgoing, setHoldOutgoing] = useState(false);
  // A model id plus the provider that serves it; a null provider means the default one.
  const [modelChoice, setModelChoice] = useState<ModelChoice>({
    providerId:
      dialog.type === 'dot' ? (dialog.dot?.modelProviderId ?? null) : null,
    model: dialog.type === 'dot' ? (dialog.dot?.model ?? '') : '',
  });
  // Answers when the first model is down; an empty choice means none.
  const [fallbackChoice, setFallbackChoice] = useState<ModelChoice>({
    providerId:
      dialog.type === 'dot' ? (dialog.dot?.fallbackProviderId ?? null) : null,
    model: dialog.type === 'dot' ? (dialog.dot?.fallbackModel ?? '') : '',
  });
  const [effort, setEffort] = useState<ReasoningEffort | null>(
    dialog.type === 'dot' ? (dialog.dot?.reasoningEffort ?? null) : null,
  );
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>(
    dialog.type === 'dot'
      ? (dialog.dot?.approvalMode ?? 'sensitive')
      : 'sensitive',
  );
  const [agentEndpoint, setAgentEndpoint] = useState(
    dialog.type === 'dot' ? (dialog.dot?.agentEndpoint ?? '') : '',
  );
  const [agentAuth, setAgentAuth] = useState('');
  const [clearAgentAuth, setClearAgentAuth] = useState(false);
  const [color, setColor] = useState<DotColor | null>(
    dialog.type === 'dot' ? (dialog.dot?.color ?? null) : null,
  );
  const [species, setSpecies] = useState<DotSpecies | null>(
    dialog.type === 'dot' ? (dialog.dot?.species ?? null) : null,
  );
  const [gear, setGear] = useState<DotGear>(
    dialog.type === 'dot' ? (dialog.dot?.gear ?? 'none') : 'none',
  );
  const [connectors, setConnectors] = useState<ConnectorView[]>([]);
  const [grants, setGrants] = useState<GrantInput[]>([]);
  const [grantsDirty, setGrantsDirty] = useState(false);
  const editedDotId = dialog.type === 'dot' ? dialog.dot?.id : undefined;
  const team = useDotSet<string[]>(
    editedDotId,
    'team',
    (data) => data.delegateIds,
    () => [],
  );
  const rules = useDotSet<DotRules>(
    editedDotId,
    'rules',
    (data) => data.rules,
    emptyRules,
  );
  const savedDotId = useRef<string | undefined>(undefined);
  const [codingAgents, setCodingAgents] = useState(false);
  const [codingProvider, setCodingProvider] =
    useState<CodingProviderChoice>('claude');
  const [codingAgentsLoading, setCodingAgentsLoading] = useState(
    dialog.type === 'dot' && Boolean(dialog.dot),
  );
  const [codingAgentsLoaded, setCodingAgentsLoaded] = useState(
    dialog.type === 'dot' ? !dialog.dot : false,
  );
  const [codingAgentsError, setCodingAgentsError] = useState<string | null>(
    null,
  );
  const [codingAgentsDirty, setCodingAgentsDirty] = useState(false);
  const [codingAgentsRetry, setCodingAgentsRetry] = useState(0);

  useEffect(() => {
    if (dialog.type !== 'dot') return;
    if (!dialog.dot) {
      setCodingAgents(false);
      setCodingProvider('claude');
      setCodingAgentsLoading(false);
      setCodingAgentsLoaded(true);
      setCodingAgentsError(null);
      setCodingAgentsDirty(false);
      return;
    }
    let active = true;
    setCodingAgentsLoading(true);
    setCodingAgentsLoaded(false);
    setCodingAgentsError(null);
    void api<{ enabled: boolean; provider?: CodingProviderChoice }>(
      `/dots/${dialog.dot.id}/coding-agents`,
    )
      .then((res) => {
        if (!active) return;
        setCodingAgents(Boolean(res?.enabled));
        setCodingProvider(res?.provider === 'codex' ? 'codex' : 'claude');
        setCodingAgentsLoaded(true);
        setCodingAgentsLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        setCodingAgentsError(
          err instanceof Error
            ? err.message
            : 'Could not load coding agent settings.',
        );
        setCodingAgentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [dialog, codingAgentsRetry]);

  const onCodingAgentsChange = (next: boolean) => {
    setCodingAgents(next);
    setCodingAgentsDirty(true);
  };

  const onCodingProviderChange = (next: CodingProviderChoice) => {
    setCodingProvider(next);
    setCodingAgentsDirty(true);
  };

  const shouldSaveCodingAgents =
    dialog.type === 'dot' &&
    codingAgentsDirty &&
    (codingAgentsLoaded || !dialog.dot);
  useEffect(() => {
    if (dialog.type !== 'dot') return;
    let active = true;
    void Promise.all([
      api<{ connectors: ConnectorView[] }>('/connectors'),
      dialog.dot
        ? api<{ grants: DotConnectorGrant[] }>(
            `/dots/${dialog.dot.id}/connectors`,
          )
        : Promise.resolve({ grants: [] as DotConnectorGrant[] }),
    ])
      .then(([list, existing]) => {
        if (!active) return;
        setConnectors(list.connectors);
        setGrants(
          existing.grants.map((grant) => ({
            connectorId: grant.connectorId,
            tools: grant.tools,
            ...(Object.keys(grant.overrides ?? {}).length
              ? { overrides: grant.overrides }
              : {}),
            ...(grant.categories ? { categories: grant.categories } : {}),
          })),
        );
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [dialog.type]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [tab, setTab] = useState<SettingsTab>(() =>
    dialog.type === 'settings' && dialog.tab ? dialog.tab : readStoredTab(),
  );
  // The models and connectors tabs mount on first visit and then stay, so a sign-in in
  // progress (or a half-typed key) survives a tab switch.
  const [connectorsSeen, setConnectorsSeen] = useState(tab === 'connectors');
  const [channelsSeen, setChannelsSeen] = useState(tab === 'channels');
  const [modelsSeen, setModelsSeen] = useState(tab === 'models');
  const [promptsSeen, setPromptsSeen] = useState(tab === 'prompts');
  const [skillsSeen, setSkillsSeen] = useState(tab === 'skills');
  const [namesSeen, setNamesSeen] = useState(tab === 'names');
  const [computersSeen, setComputersSeen] = useState(tab === 'computers');
  const [importSeen, setImportSeen] = useState(tab === 'import');
  const selectTab = (next: SettingsTab) => {
    setTab(next);
    if (next === 'connectors') setConnectorsSeen(true);
    if (next === 'channels') setChannelsSeen(true);
    if (next === 'models') setModelsSeen(true);
    if (next === 'prompts') setPromptsSeen(true);
    if (next === 'skills') setSkillsSeen(true);
    if (next === 'names') setNamesSeen(true);
    if (next === 'computers') setComputersSeen(true);
    if (next === 'import') setImportSeen(true);
    storeTab(next);
  };
  const onTabKeyDown = (event: ReactKeyboardEvent) => {
    const step =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? -1
          : 0;
    const count = SETTINGS_TABS.length;
    const current = SETTINGS_TABS.findIndex((item) => item.id === tab);
    let index: number;
    if (step) index = (current + step + count) % count;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = count - 1;
    else return;
    event.preventDefault();
    const next = SETTINGS_TABS[index]!.id;
    selectTab(next);
    document.getElementById(`settings-tab-${next}`)?.focus();
  };
  const container = useRef<HTMLElement>(null);
  const modal = useModalDialog(container, { onClose });
  const title =
    dialog.type === 'space'
      ? 'A space for something.'
      : dialog.type === 'dot'
        ? dialog.dot
          ? 'Make this Dot yours.'
          : 'Meet your next specialist.'
        : dialog.type === 'settings'
          ? 'Settings'
          : dialog.type === 'memory'
            ? 'Something to remember.'
            : 'Let your Dot keep time.';
  const isDot = dialog.type === 'dot';
  const showFooter = dialog.type !== 'settings' || tab === 'general';
  const submitLabel = busy
    ? 'Saving…'
    : isDot
      ? dialog.dot
        ? 'Save changes'
        : 'Create Dot'
      : 'Save';
  return (
    <div className="modal-backdrop dlg-backdrop" onClick={onClose}>
      <section
        className={[
          'modal',
          dialog.type === 'settings' ? 'modal-settings' : '',
          'dlg',
          isDot ? 'dlg-dot' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        role="dialog"
        aria-modal="true"
        aria-labelledby="dialog-title"
        ref={container}
        tabIndex={-1}
        onKeyDown={modal.onKeyDown}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="dlg-header" data-scrolled={scrolled}>
          <div className="dlg-heading">
            <span className="eyebrow">FULLDOTS</span>
            <h2 id="dialog-title">{title}</h2>
          </div>
          <button
            type="button"
            className="dlg-close"
            aria-label="Close dialog"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <form
          className={
            dialog.type === 'settings' ? 'ss-form dlg-form' : 'dlg-form'
          }
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            let path = '',
              method = 'POST',
              body: unknown;
            if (dialog.type === 'space') {
              path = '/spaces';
              body = { name, description: text };
            }
            if (dialog.type === 'dot') {
              path = dialog.dot ? `/dots/${dialog.dot.id}` : '/dots';
              method = dialog.dot ? 'PUT' : 'POST';
              let connected: {
                composioAllowed: boolean;
                composioToolkits: string[];
              } | null = null;
              if (workspace.setup.composio) {
                try {
                  connected = {
                    composioAllowed: apps,
                    composioToolkits: parseToolkitField(toolkits),
                  };
                } catch (cause) {
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : 'Check the toolkit list.',
                  );
                  setBusy(false);
                  return;
                }
              }
              body = {
                spaceId: defaultSpace,
                spaceIds,
                name,
                instructions: text,
                researchAllowed: research,
                memoryAllowed: memory,
                historySearch: pastChats,
                showGuesses: guesses,
                ...modelFields(modelChoice),
                fallbackModel: fallbackChoice.model.trim() || null,
                fallbackProviderId: fallbackChoice.providerId,
                reasoningEffort: effort,
                approvalMode,
                agentEndpoint: agentEndpoint.trim() || null,
                ...(agentAuth
                  ? { agentAuth }
                  : clearAgentAuth
                    ? { agentAuth: null }
                    : {}),
                color,
                species,
                gear,
                ...(connected ?? {}),
              };
            }
            if (dialog.type === 'settings') {
              path = '/settings';
              method = 'PATCH';
              body = {
                researchAllowed: research,
                memoryAllowed: memory,
                tryFirst: readTopics(tryFirst),
                ...(workspace.setup.composio ? { composioAllowed: apps } : {}),
              };
            }
            if (dialog.type === 'memory') {
              path = dialog.memory
                ? `/memories/${dialog.memory.id}`
                : '/memories';
              method = dialog.memory ? 'PUT' : 'POST';
              body = { text };
            }
            if (dialog.type === 'schedule') {
              const repeats = schedulePayload(schedule);
              if (scheduleKind !== 'once' && 'error' in repeats) {
                setError(repeats.error);
                setBusy(false);
                return;
              }
              path = '/tasks';
              body = {
                prompt: text,
                threadId: dialog.threadId,
                kind: scheduleKind,
                holdOutgoing: holdOutgoing && scheduleKind !== 'check',
                ...(scheduleKind === 'once'
                  ? {}
                  : {
                      ...repeats,
                      maxRuns: maxRuns ? Number(maxRuns) : null,
                    }),
              };
            }
            let saved: boolean;
            if (
              dialog.type === 'dot' &&
              (savedDotId.current ||
                grantsDirty ||
                team.shouldSave ||
                rules.shouldSave ||
                shouldSaveCodingAgents)
            ) {
              try {
                // A new Dot needs its id before the grants can be saved. The
                // last step goes through mutate so the workspace refreshes.
                let dotId = dialog.dot?.id ?? savedDotId.current;
                if (dotId) saved = await mutate(`/dots/${dotId}`, 'PUT', body);
                else {
                  dotId = (await api<Dot>('/dots', 'POST', body)).id;
                  savedDotId.current = dotId;
                  saved = true;
                }
                if (saved && grantsDirty)
                  saved = await mutate(`/dots/${dotId}/connectors`, 'PUT', {
                    grants: grants.filter((grant) =>
                      connectors.some((item) => item.id === grant.connectorId),
                    ),
                  });
                if (saved && team.shouldSave)
                  saved = await mutate(`/dots/${dotId}/team`, 'PUT', {
                    delegateIds: team.value,
                  });
                if (saved && rules.shouldSave)
                  saved = await mutate(`/dots/${dotId}/rules`, 'PUT', {
                    rules: rules.value,
                  });
                if (saved && shouldSaveCodingAgents) {
                  saved = await mutate(`/dots/${dotId}/coding-agents`, 'PUT', {
                    enabled: codingAgents,
                    provider: codingProvider,
                  });
                  if (saved) setCodingAgentsDirty(false);
                }
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not save.');
                setBusy(false);
                return;
              }
            } else saved = await mutate(path, method, body);
            if (saved) onClose();
            else
              setError('Could not save. Review the workspace error and retry.');
            setBusy(false);
          }}
        >
          <div
            className="dlg-body"
            onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
          >
            {dialog.type === 'dot' && !dialog.dot && (
              <ImportDotPanel mutate={mutate} onImported={onClose} />
            )}
            {dialog.type === 'dot' && (
              <>
                <DotSection
                  id="identity"
                  icon={Sparkles}
                  title="Identity"
                  description="Name your specialist and tell it what it does."
                >
                  <div className="dlg-identity">
                    <span className="dlg-avatar">
                      <Mascot
                        identity={dialog.dot?.id}
                        color={color}
                        species={species}
                        gear={gear}
                        name={name || 'New Dot'}
                      />
                    </span>
                    <div className="dlg-identity-fields">
                      <label className="dlg-label" htmlFor="entity-name">
                        Name
                      </label>
                      <input
                        id="entity-name"
                        className="dlg-input dlg-input-lg"
                        value={name}
                        maxLength={40}
                        placeholder="Research partner"
                        autoComplete="off"
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                      <p className="dlg-hint">
                        Each Dot keeps its own penguin and colour.
                      </p>
                    </div>
                  </div>
                  <span className="dlg-label">Colour</span>
                  <DotColorPicker
                    value={color}
                    onChange={setColor}
                    identity={dialog.dot?.id}
                    name={name || 'New Dot'}
                    species={species}
                    gear={gear}
                  />
                  <DotLookPicker
                    identity={dialog.dot?.id}
                    color={color}
                    species={species}
                    gear={gear}
                    onSpecies={setSpecies}
                    onGear={setGear}
                  />
                  <label className="dlg-label" htmlFor="entity-text">
                    Role instructions
                  </label>
                  <textarea
                    id="entity-text"
                    className="dlg-input dlg-textarea"
                    rows={5}
                    maxLength={DOT_INSTRUCTIONS_MAX}
                    required
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    aria-describedby="dot-instructions-hint"
                    placeholder="You are a thoughtful research partner. Compare evidence and be clear about uncertainty."
                  />
                  <div className="dlg-hint-row" id="dot-instructions-hint">
                    <span className="dlg-hint">
                      Describe the role, tone and what to avoid.
                    </span>
                    <span className="dlg-hint dlg-count">
                      {text.length} / {DOT_INSTRUCTIONS_MAX}
                    </span>
                  </div>
                </DotSection>
                <DotSection
                  id="model"
                  icon={Cpu}
                  title="Model"
                  description="Which AI model this Dot runs on."
                >
                  <label className="dlg-vh" htmlFor="dot-model">
                    Model
                  </label>
                  <ModelPicker
                    id="dot-model"
                    value={modelChoice}
                    onChange={setModelChoice}
                    defaultLabel={workspace.setup.defaultModel ?? null}
                    describedBy="dot-model-help"
                  />
                  <p className="dlg-hint" id="dot-model-help">
                    Use the default, or pick any model from the providers you
                    added in Settings → Models. A stronger one suits research; a
                    faster one suits quick tasks.
                  </p>
                  <ReasoningEffortField
                    value={effort}
                    onChange={setEffort}
                    providerId={modelChoice.providerId}
                  />
                  <label className="dlg-label" htmlFor="dot-fallback-model">
                    When it does not answer, use
                  </label>
                  <ModelPicker
                    id="dot-fallback-model"
                    value={fallbackChoice}
                    onChange={setFallbackChoice}
                    none={{
                      title: 'No other model',
                      detail: 'The Dot reports the error and stops.',
                    }}
                    describedBy="dot-fallback-help"
                  />
                  <p className="dlg-hint" id="dot-fallback-help">
                    Only when its provider is down, busy or silent. The
                    conversation then goes to the other provider too, and a line
                    under the reply says so.
                  </p>
                </DotSection>
                <DotSection
                  id="connectors"
                  icon={Plug}
                  title="Connectors"
                  description="Tools from your connected services this Dot may use."
                >
                  <DotConnectorGrants
                    connectors={connectors}
                    value={grants}
                    onChange={(next) => {
                      setGrants(next);
                      setGrantsDirty(true);
                    }}
                  />
                </DotSection>
                <DotSection
                  id="team"
                  icon={Users}
                  title="Can hand work to"
                  description="Dots this one may hand work to. Each works in its own conversation and reports back."
                >
                  <DotSetStatus name="teammates" set={team} />
                  {/* A new key after Retry: the field loads its locked rows itself. */}
                  <DotDelegatesField
                    key={team.attempt}
                    dotId={dialog.dot?.id}
                    dotName={dialog.dot?.name ?? name}
                    dotColor={color}
                    dots={workspace.dots}
                    value={team.value}
                    onChange={team.change}
                    disabled={!team.loaded}
                  />
                </DotSection>
                <DotSection
                  id="approvals"
                  icon={ShieldCheck}
                  title="Approvals"
                  description="When this Dot should stop and ask you first."
                >
                  <ApprovalModeField
                    value={approvalMode}
                    onChange={setApprovalMode}
                  />
                </DotSection>
                <DotSection
                  id="rules"
                  icon={ListChecks}
                  title="Rules"
                  description="What this Dot may do on its own, must ask about first, or never does."
                >
                  <DotSetStatus name="rules" set={rules} />
                  <DotRulesEditor
                    value={rules.value}
                    mode={approvalMode}
                    onChange={rules.change}
                    disabled={!rules.loaded}
                  />
                  {dialog.dot && (
                    <OutsideTextField
                      dotId={dialog.dot.id}
                      mode={approvalMode}
                    />
                  )}
                </DotSection>
                {dialog.dot && (
                  <DotSection
                    id="notes"
                    icon={NotebookPen}
                    title="Notes"
                    description="What this Dot remembers about you. You write it, you clear it."
                  >
                    <DotNotes dot={dialog.dot} />
                  </DotSection>
                )}
                <DotSection
                  id="access"
                  icon={FolderLock}
                  title="Access"
                  description="Where this Dot can read and edit pages, and what it may use."
                >
                  <div
                    className="dlg-list"
                    role="group"
                    aria-label="Space access"
                  >
                    {workspace.spaces.length === 0 && (
                      <p className="dlg-hint">No Spaces yet.</p>
                    )}
                    {workspace.spaces.map((space) => (
                      <label className="dlg-check-row" key={space.id}>
                        <input
                          type="checkbox"
                          checked={spaceIds.includes(space.id)}
                          onChange={(event) => {
                            const next = event.target.checked
                              ? [...spaceIds, space.id]
                              : spaceIds.filter((id) => id !== space.id);
                            setSpaceIds(next);
                            if (!next.includes(defaultSpace))
                              setDefaultSpace(next[0] ?? '');
                          }}
                        />
                        <span>{space.name}</span>
                      </label>
                    ))}
                  </div>
                  <label className="dlg-label" htmlFor="default-space">
                    Default destination for saved pages
                  </label>
                  <select
                    id="default-space"
                    className="dlg-input dlg-select"
                    value={defaultSpace}
                    required
                    onChange={(event) => setDefaultSpace(event.target.value)}
                  >
                    <option value="" disabled>
                      Choose a Space
                    </option>
                    {workspace.spaces
                      .filter((space) => spaceIds.includes(space.id))
                      .map((space) => (
                        <option key={space.id} value={space.id}>
                          {space.name}
                        </option>
                      ))}
                  </select>
                  <div className="dlg-switches">
                    <DotSwitchRow
                      title="Public-page research"
                      description="Allow the server-side read-only browser tool. Global settings always take precedence."
                      checked={research}
                      onChange={setResearch}
                    />
                    <DotSwitchRow
                      title="Use saved memories"
                      description="Include your preferences in new turns. Changing permission stops active work."
                      checked={memory}
                      onChange={setMemory}
                    />
                    <DotSwitchRow
                      title="Show what it assumed"
                      description="Under finished work, list what this Dot had to guess, so you can confirm or change each guess."
                      checked={guesses}
                      onChange={setGuesses}
                    />
                    <DotSwitchRow
                      title="Search past chats"
                      description="Let this Dot look up its own earlier chats with you and the pages in its Spaces. What it finds goes to its model."
                      checked={pastChats}
                      onChange={setPastChats}
                    />
                    <CodingAgentsField
                      enabled={codingAgents}
                      onChange={onCodingAgentsChange}
                      provider={codingProvider}
                      onProviderChange={onCodingProviderChange}
                      loading={codingAgentsLoading}
                      error={codingAgentsError}
                      disabled={
                        codingAgentsLoading || Boolean(codingAgentsError)
                      }
                      onRetry={() => setCodingAgentsRetry((r) => r + 1)}
                    />
                  </div>
                  {workspace.setup.composio && (
                    <div className="dlg-switches">
                      <DotSwitchRow
                        title="Connected apps"
                        description="Let this Dot use the apps you connect through Composio. The workspace switch has to be on too."
                        checked={apps}
                        onChange={setApps}
                      />
                      <label className="dlg-label" htmlFor="composio-toolkits">
                        Toolkit allow-list
                      </label>
                      <input
                        id="composio-toolkits"
                        className="dlg-input"
                        value={toolkits}
                        placeholder="gmail, google_calendar"
                        onChange={(event) => setToolkits(event.target.value)}
                      />
                      <p className="dlg-hint">
                        A blank list allows every toolkit in the Composio
                        project. Separate slugs with commas, for example gmail,
                        google_calendar.
                      </p>
                    </div>
                  )}
                </DotSection>
                <DotSection
                  id="agent"
                  icon={Settings2}
                  title="Advanced"
                  description="Use an agent you run yourself."
                >
                  <label className="dlg-label" htmlFor="agent-endpoint">
                    Agent endpoint
                  </label>
                  <input
                    id="agent-endpoint"
                    className="dlg-input"
                    type="url"
                    inputMode="url"
                    autoComplete="off"
                    spellCheck={false}
                    maxLength={2000}
                    placeholder="https://agent.example/ag-ui"
                    value={agentEndpoint}
                    onChange={(event) => setAgentEndpoint(event.target.value)}
                  />
                  <label className="dlg-label" htmlFor="agent-authorization">
                    Authorization header
                  </label>
                  <input
                    id="agent-authorization"
                    className="dlg-input"
                    type="password"
                    autoComplete="new-password"
                    maxLength={4000}
                    placeholder={
                      dialog.dot?.agentAuthSet && !clearAgentAuth
                        ? 'A header is saved. Leave this blank to keep it.'
                        : 'Optional'
                    }
                    value={agentAuth}
                    onChange={(event) => {
                      setAgentAuth(event.target.value);
                      setClearAgentAuth(false);
                    }}
                  />
                  <p className="dlg-hint">
                    Optional. Sent only as the Authorization header. FullDots
                    encrypts it and does not show it again.
                  </p>
                  {dialog.dot?.agentAuthSet && !clearAgentAuth && (
                    <button
                      type="button"
                      className="dlg-hint"
                      onClick={() => {
                        setAgentAuth('');
                        setClearAgentAuth(true);
                      }}
                    >
                      Remove saved header
                    </button>
                  )}
                  <p className="dlg-hint">
                    When this is set, this Dot's turns go to that agent. A
                    remote agent uses its own tools. FullDots' approval gate
                    does not see them. Hand-offs, Spaces and the computer are
                    FullDots tools, and this Dot does not use them while an
                    agent endpoint is set.
                  </p>
                </DotSection>
              </>
            )}
            {dialog.type === 'space' && (
              <>
                <label className="field-label" htmlFor="entity-name">
                  Name
                </label>
                <input
                  id="entity-name"
                  className="dlg-input"
                  value={name}
                  maxLength={40}
                  onChange={(e) => setName(e.target.value)}
                  required
                />
              </>
            )}
            {dialog.type === 'schedule' && (
              <fieldset className="dlg-segments">
                <legend className="field-label">What kind of work</legend>
                {(
                  Object.entries(SCHEDULE_KINDS) as [
                    ScheduleKind,
                    (typeof SCHEDULE_KINDS)[ScheduleKind],
                  ][]
                ).map(([value, { label, hint }]) => (
                  <label
                    key={value}
                    className="dlg-segment"
                    data-checked={scheduleKind === value}
                  >
                    <input
                      type="radio"
                      name="schedule-kind"
                      value={value}
                      checked={scheduleKind === value}
                      onChange={() => setScheduleKind(value)}
                    />
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </label>
                ))}
              </fieldset>
            )}
            {(dialog.type === 'space' ||
              dialog.type === 'memory' ||
              dialog.type === 'schedule') && (
              <>
                <label className="field-label" htmlFor="entity-text">
                  {dialog.type === 'space'
                    ? 'What belongs here?'
                    : dialog.type === 'memory'
                      ? 'Preference or context'
                      : kind.ask}
                </label>
                <textarea
                  id="entity-text"
                  className="dlg-input dlg-textarea"
                  rows={4}
                  maxLength={dialog.type === 'schedule' ? 4000 : 2000}
                  required={dialog.type !== 'space'}
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder={
                    dialog.type === 'schedule' ? kind.example : undefined
                  }
                />
              </>
            )}
            {dialog.type === 'schedule' && scheduleKind !== 'once' && (
              <>
                <ScheduleFields
                  value={schedule}
                  onChange={setSchedule}
                  label={kind.repeat}
                />
                <label className="field-label" htmlFor="schedule-max-runs">
                  Stop after (runs, optional)
                </label>
                <input
                  id="schedule-max-runs"
                  className="dlg-input"
                  type="number"
                  min={1}
                  max={1000}
                  inputMode="numeric"
                  placeholder="No limit"
                  value={maxRuns}
                  onChange={(e) => setMaxRuns(e.target.value)}
                />
              </>
            )}
            {dialog.type === 'schedule' && scheduleKind !== 'check' && (
              <HoldOutgoing checked={holdOutgoing} onChange={setHoldOutgoing} />
            )}
            {dialog.type === 'schedule' && (
              <p className="dlg-hint">
                {kind.about && `${kind.about} `}
                Runs on the server in this same conversation, even with the tab
                closed.{' '}
                {scheduleKind === 'once'
                  ? 'A run that fails waits until you start it again.'
                  : 'After a failed run the schedule goes on; ten failures in a row switch it off.'}{' '}
                {scheduleKind !== 'check' &&
                  'If FullDots stops in the middle of a run, look at what was done before you start it again.'}
              </p>
            )}
            {dialog.type === 'settings' && (
              <div className="ss-shell">
                <div
                  className="ss-tabs"
                  role="tablist"
                  aria-label="Settings"
                  aria-orientation="vertical"
                  onKeyDown={onTabKeyDown}
                >
                  {SETTINGS_TABS.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      className="ss-tab"
                      id={`settings-tab-${item.id}`}
                      aria-selected={tab === item.id}
                      aria-controls={`settings-panel-${item.id}`}
                      tabIndex={tab === item.id ? 0 : -1}
                      onClick={() => selectTab(item.id)}
                    >
                      <item.icon size={17} aria-hidden="true" />
                      {item.label}
                    </button>
                  ))}
                </div>
                <div className="ss-panels">
                  <div
                    className="ss-panel"
                    role="tabpanel"
                    id="settings-panel-general"
                    aria-labelledby="settings-tab-general"
                    hidden={tab !== 'general'}
                  >
                    <ThemeField />
                    <PermissionRows
                      research={research}
                      memory={memory}
                      onResearch={setResearch}
                      onMemory={setMemory}
                    />
                    {workspace.setup.composio && (
                      <label className="permission-row">
                        <input
                          type="checkbox"
                          checked={apps}
                          onChange={(event) => setApps(event.target.checked)}
                        />
                        <span>
                          <strong>Connected apps</strong>
                          <small>
                            Let Dots use Gmail, Google Calendar, GitHub and
                            other apps you connect through Composio. Each Dot
                            also has its own switch. Turning this off stops
                            active work.
                          </small>
                        </span>
                      </label>
                    )}
                    {workspace.setup.composio &&
                      state.settings.composioAllowed && <ComposioAccounts />}
                    <TryFirstField value={tryFirst} onChange={setTryFirst} />
                    <div className="config-note">
                      <strong>Service setup</strong>
                      <p>
                        {workspace.setup.missing.includes('model provider') ? (
                          <>
                            Add a model provider in{' '}
                            <button
                              type="button"
                              className="mp-linkbtn"
                              onClick={() => selectTab('models')}
                            >
                              Settings → Models
                            </button>
                            , or set OPENAI_API_KEY and restart.
                          </>
                        ) : workspace.setup.missing.length ? (
                          `Add ${workspace.setup.missing.join(', ')} to the server environment, then restart.`
                        ) : (
                          'A model provider is ready. A successful conversation confirms connectivity.'
                        )}
                      </p>
                      <p>
                        Web search: {workspace.setup.search ? 'on' : 'off'}.
                        Page reader: {workspace.setup.browser ? 'on' : 'off'}.
                        Voice:{' '}
                        {workspace.setup.voice
                          ? 'configuration present'
                          : 'needs VOICE_API_KEY and VOICE_MODEL'}
                        .
                      </p>
                      <a
                        href="https://github.com/asasemahmed/FullDots/blob/main/docs/SETUP.md"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Template setup guide ↗
                      </a>
                    </div>
                  </div>
                  <div
                    className="ss-panel ss-panel-connectors"
                    role="tabpanel"
                    id="settings-panel-models"
                    aria-labelledby="settings-tab-models"
                    hidden={tab !== 'models'}
                  >
                    {modelsSeen && <ModelProvidersSettings />}
                  </div>
                  <div
                    className="ss-panel ss-panel-connectors"
                    role="tabpanel"
                    id="settings-panel-connectors"
                    aria-labelledby="settings-tab-connectors"
                    hidden={tab !== 'connectors'}
                  >
                    {connectorsSeen && <ConnectorsSettings />}
                  </div>
                  <div
                    className="ss-panel"
                    role="tabpanel"
                    id="settings-panel-computers"
                    aria-labelledby="settings-tab-computers"
                    hidden={tab !== 'computers'}
                  >
                    {computersSeen && <ComputersSettings />}
                  </div>
                  <div
                    className="ss-panel"
                    role="tabpanel"
                    id="settings-panel-channels"
                    aria-labelledby="settings-tab-channels"
                    hidden={tab !== 'channels'}
                  >
                    {channelsSeen && (
                      <>
                        <ChannelsSettings
                          dots={workspace.dots}
                          active={tab === 'channels'}
                        />
                        <SpeechSettings
                          value={state.settings.speechModel}
                          onSave={(speechModel) =>
                            mutate('/settings', 'PATCH', { speechModel })
                          }
                        />
                      </>
                    )}
                  </div>
                  <div
                    className="ss-panel"
                    role="tabpanel"
                    id="settings-panel-prompts"
                    aria-labelledby="settings-tab-prompts"
                    hidden={tab !== 'prompts'}
                  >
                    {promptsSeen && (
                      <PromptsSettings
                        dots={workspace.dots}
                        onTask={
                          onDialog &&
                          ((prompt, threadId) =>
                            onDialog({ type: 'schedule', threadId, prompt }))
                        }
                      />
                    )}
                  </div>
                  <div
                    className="ss-panel"
                    role="tabpanel"
                    id="settings-panel-skills"
                    aria-labelledby="settings-tab-skills"
                    hidden={tab !== 'skills'}
                  >
                    {skillsSeen && <SkillsSettings dots={workspace.dots} />}
                  </div>
                  <div
                    className="ss-panel"
                    role="tabpanel"
                    id="settings-panel-names"
                    aria-labelledby="settings-tab-names"
                    hidden={tab !== 'names'}
                  >
                    {namesSeen && <PrivateNamesSettings />}
                  </div>
                  <div
                    className="ss-panel"
                    role="tabpanel"
                    id="settings-panel-import"
                    aria-labelledby="settings-tab-import"
                    hidden={tab !== 'import'}
                  >
                    {importSeen && <ImportSettings dots={workspace.dots} />}
                  </div>
                  <div
                    className="ss-panel"
                    role="tabpanel"
                    id="settings-panel-about"
                    aria-labelledby="settings-tab-about"
                    hidden={tab !== 'about'}
                  >
                    <div className="config-note">
                      <strong>About</strong>
                      <p>
                        FullDots is an open source template <span>v0.1</span>.
                        Fork it and make it your own.
                      </p>
                      <a
                        href="https://github.com/asasemahmed/FullDots"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Make it your own ↗
                      </a>
                    </div>
                  </div>
                </div>
              </div>
            )}
            {dialog.type === 'memory' && (
              <p className="dlg-hint">
                Memories are explicit preferences, not automatic learning. Avoid
                secrets; enabled memories go to your model provider.
              </p>
            )}
          </div>
          {(showFooter || error) && (
            <footer className="dlg-footer">
              {error && (
                <p className="dlg-error" role="alert">
                  <CircleAlert size={16} aria-hidden="true" />
                  <span>{error}</span>
                </p>
              )}
              {showFooter && (
                <div className="dlg-actions">
                  {dialog.type === 'dot' && dialog.dot && (
                    <ExportDotButton dot={dialog.dot} />
                  )}
                  <button type="button" className="dlg-btn" onClick={onClose}>
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="dlg-btn dlg-primary"
                    disabled={busy}
                  >
                    {submitLabel}
                  </button>
                </div>
              )}
            </footer>
          )}
        </form>
      </section>
    </div>
  );
}
