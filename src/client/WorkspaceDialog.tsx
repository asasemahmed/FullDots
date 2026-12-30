import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
  type ReactNode,
  useCallback,
} from 'react';
import { flushSync } from 'react-dom';
import {
  ArrowLeft,
  Bookmark,
  ChevronDown,
  CircleAlert,
  Cpu,
  EyeOff,
  FileInput,
  GraduationCap,
  History,
  Info,
  AppWindow,
  Bell,
  Database,
  Keyboard,
  Mic,
  Palette,
  Plug,
  Radio,
  Users,
  Server,
  Settings2,
  Trash2,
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
import { AppearanceSettings } from './settings/AppearanceSettings';
import {
  AboutSettings,
  DataSettings,
  DesktopSettings,
} from './settings/AppSettings';
import { KeyboardSettings } from './settings/KeyboardSettings';
import { NotificationSettings } from './settings/NotificationSettings';
import { SettingRow, SettingsGroup, SwitchRow } from './settings/parts';
import { desktopBridge } from '../shared/desktop-bridge';
import { SpeechSettings } from './voice-notes/SpeechSettings';
import {
  ApprovalModeField,
  DotConnectorGrants,
  type GrantInput,
} from './DotConnectorGrants';
import { DotColorPicker } from './DotColorPicker';
import { DotLookPicker } from './DotLookPicker';
import { DotStart } from './DotStart';
import { DotNotes } from './DotNotes';
import { ExportDotButton, ImportDotPanel } from './DotPack';
import { DotRulesEditor } from './DotRulesEditor';
import { Mascot } from './Mascot';
import { ModelPicker, modelFields, type ModelChoice } from './ModelPicker';
import { ModelProvidersSettings } from './ModelProvidersSettings';
import { ReasoningEffortField } from './ReasoningEffortField';
import { PromptsSettings } from './palette/PromptsSettings';
import { PrivateNamesSettings } from './private-names/PrivateNamesSettings';
import { DeletedDots } from './dots/DeletedDots';
import { RoleAuthor } from './dots/RoleAuthor';
import { TemporaryNote } from './dots/TemporaryNote';
import { ManagedChanges } from './managing/ManagedChanges';
import { MANAGE_TEXT } from './managing/areas';
import { MANAGE_AREAS, type ManageArea } from '../shared/managing';
import { guide } from '../shared/links';
import { SkillsSettings, type SkillChat } from './skills/SkillsSettings';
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
import { TemplatePicker } from './teams/TemplatePicker';
import './teams/teams.css';
import { SideColumn } from './pages/Page';
import type { Team } from '../shared/teams';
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
import {
  DOT_INSTRUCTIONS_MAX,
  DOT_PAGES,
  DotChoiceRow,
  DotPage,
  DotPageRow,
  DotSwitchRow,
  useDotPages,
  type DotPageId,
} from './dot-form';
import {
  advancedSummary,
  asksSummary,
  dotsSummary,
  memorySummary,
  rulesSummary,
  toolsSummary,
  type LoadState,
} from './dot-form-summary';
import './dialog.css';
export type Dialog =
  | { type: 'space' }
  /** `section` is the part of the form to start at, by its DotSection id. */
  | { type: 'dot'; dot?: Dot; spaceId: string; section?: string }
  /** A page, not a dialog: Settings, or the Store when `store` is set or `tab` is one of its tabs. */
  | {
      type: 'settings';
      tab?: SettingsTab;
      store?: boolean;
      /** The connector to open, by its id. */
      connector?: string;
      /** The conversation to write a new skill from. */
      chat?: SkillChat;
    }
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
  | 'appearance'
  | 'notifications'
  | 'keyboard'
  | 'voice'
  | 'app'
  | 'data'
  | 'models'
  | 'connectors'
  | 'computers'
  | 'channels'
  | 'prompts'
  | 'skills'
  | 'teams'
  | 'names'
  | 'changes'
  | 'deleted'
  | 'import'
  | 'about';
const SETTINGS_TABS: {
  id: SettingsTab;
  label: string;
  icon: LucideIcon;
  /** The heading this one is under in the column. */
  group?: string;
  /** What a search finds it by, besides its label. */
  words?: string;
}[] = [
  {
    id: 'general',
    label: 'General',
    icon: Settings2,
    group: 'You',
    words: 'web research memory permissions apps composio try first setup',
  },
  {
    id: 'appearance',
    label: 'Appearance',
    icon: Palette,
    group: 'You',
    words:
      'theme dark light system accent colour color text size font width motion animation',
  },
  {
    id: 'notifications',
    label: 'Notifications',
    icon: Bell,
    group: 'You',
    words: 'desktop alerts approvals questions reminders brief mute',
  },
  {
    id: 'keyboard',
    label: 'Keyboard',
    icon: Keyboard,
    group: 'You',
    words: 'shortcuts keys enter send search',
  },
  {
    id: 'voice',
    label: 'Voice',
    icon: Mic,
    group: 'You',
    words: 'speech messages calls whisper recording telegram',
  },
  {
    id: 'models',
    label: 'Models',
    icon: Cpu,
    group: 'Your Dots',
    words:
      'provider api key openai anthropic ollama local default thinking effort',
  },
  {
    id: 'computers',
    label: 'Computers',
    icon: Server,
    group: 'Your Dots',
    words: 'docker remote desktop browser screen container',
  },
  {
    id: 'channels',
    label: 'Channels',
    icon: Radio,
    group: 'Your Dots',
    words: 'telegram slack messages',
  },
  {
    id: 'names',
    label: 'Private names',
    icon: EyeOff,
    group: 'Your Dots',
    words: 'privacy hide people words',
  },
  {
    id: 'changes',
    label: 'Changed by Dots',
    icon: History,
    group: 'Your Dots',
    words: 'undo routines managing history teams',
  },
  {
    id: 'deleted',
    label: 'Deleted Dots',
    icon: Trash2,
    group: 'Your Dots',
    words: 'restore bring back undelete trash bin remove',
  },
  {
    id: 'app',
    label: 'App and updates',
    icon: AppWindow,
    group: 'FullDots',
    words: 'version update start login background tray awake sleep',
  },
  {
    id: 'data',
    label: 'Data',
    icon: Database,
    group: 'FullDots',
    words: 'backup export folder storage reset privacy',
  },
  {
    id: 'import',
    label: 'Import',
    icon: FileInput,
    group: 'FullDots',
    words: 'chatgpt claude export chats history',
  },
  {
    id: 'about',
    label: 'About',
    icon: Info,
    group: 'FullDots',
    words: 'version github open source help guides problem',
  },
];
/** What a Dot can be given: apps, know-how, wording and teammates. */
const STORE_TABS: typeof SETTINGS_TABS = [
  { id: 'connectors', label: 'Connectors', icon: Plug },
  { id: 'skills', label: 'Skills', icon: GraduationCap },
  { id: 'prompts', label: 'Prompts', icon: Bookmark },
  { id: 'teams', label: 'Dots and teams', icon: Users },
];
/** Asks before a Dot is deleted, in a small dialog of its own: see dots/DeleteDot.tsx. */
export interface DeleteDialog {
  type: 'delete-dot';
  dot: Dot;
}
export const isStore = (dialog: { tab?: SettingsTab; store?: boolean }) =>
  !!dialog.store || STORE_TABS.some((item) => item.id === dialog.tab);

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

/** One tab's panel, on the page that has the tab. */
function SettingsPanel({
  id,
  at,
  tabs,
  className = '',
  children,
}: {
  id: SettingsTab;
  at: SettingsTab;
  tabs: typeof SETTINGS_TABS;
  className?: string;
  children: ReactNode;
}) {
  if (!tabs.some((item) => item.id === id)) return null;
  return (
    <div
      className={`ss-panel ${className}`}
      role="tabpanel"
      id={`settings-panel-${id}`}
      aria-labelledby={`settings-tab-${id}`}
      hidden={at !== id}
    >
      {children}
    </div>
  );
}

const INVALID = 'input:invalid, select:invalid, textarea:invalid';

/** One titled part of a page of the Dot form. */
function DotSection({
  id,
  title,
  description,
  unseen = false,
  children,
}: {
  id: string;
  title: string;
  /** Only what a person must know to choose rightly. */
  description?: string;
  /** The page or the field itself already says it; the title is then for screen readers. */
  unseen?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="dlg-section" role="group" aria-labelledby={`dot-sec-${id}`}>
      <h3 id={`dot-sec-${id}`} className={unseen ? 'dlg-vh' : undefined}>
        {title}
      </h3>
      {description && <p className="dlg-section-text">{description}</p>}
      {children}
    </div>
  );
}

const NO_SPACE = 'Choose at least one Space';
const NOT_SAVED = 'Could not save.';

function OwnSettingsNote({ name }: { name: string }) {
  return (
    <p className="dlg-page-text">
      Full access is on, so {name} may use all of this already. What you choose
      here counts again when you switch it off.
    </p>
  );
}

/** Appearance: follow the operating system, or pin one theme. Applies at once and is saved per browser. */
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

const sameAreas = (
  a: readonly ManageArea[],
  b: readonly ManageArea[] = [],
): boolean =>
  MANAGE_AREAS.every((area) => a.includes(area) === b.includes(area));

const loadState = (set: {
  loaded: boolean;
  error: string | null;
}): LoadState => (set.error ? 'failed' : set.loaded ? 'ready' : 'loading');

/** Says why a section of the Dot form is locked: still loading, or it could not load. */
function DotSetStatus({
  name,
  set,
  onRetry,
}: {
  name: string;
  set: { loaded: boolean; error: string | null; retry: () => void };
  /** Records that the Retry button for this section was activated, so focus can be restored if it later loads. */
  onRetry: () => void;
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
          onClick={() => {
            onRetry();
            set.retry();
          }}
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
  problem,
  teams = [],
  onTeam,
  onDot,
}: {
  dialog: Dialog;
  state: State;
  workspace: WorkspaceState;
  onClose: () => void;
  /** Opens another dialog in place of this one. */
  onDialog?: (dialog: Dialog | DeleteDialog) => void;
  mutate: (path: string, method: string, body?: unknown) => Promise<boolean>;
  /** Why mutate failed. The app says it too, but on the page behind this window. */
  problem?: string;
  /** The teams there are, and what happens with one made in the Store. */
  teams?: Team[];
  onTeam?: (team: Team) => void;
  /** Opens a Dot that was just made from a pack. */
  onDot?: (dot: Dot) => void;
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
  const [richReplies, setRichReplies] = useState(
    (dialog.type === 'dot' && dialog.dot?.richReplies) ?? null,
  );
  const [manages, setManages] = useState<readonly ManageArea[]>(
    dialog.type === 'dot' && dialog.dot
      ? (dialog.dot.manages ?? [])
      : MANAGE_AREAS,
  );
  const [fullAccess, setFullAccess] = useState(
    dialog.type === 'dot' && !!dialog.dot?.fullAccess,
  );
  // What the server has of these two. A save can end half way, and the form stays open after that. What is
  // not known is sent again: a permission that was taken back must not stay.
  const [stored, setStored] = useState<{
    manages?: readonly ManageArea[];
    fullAccess?: boolean;
  }>({
    fullAccess,
    ...(dialog.type === 'dot' && dialog.dot ? { manages } : {}),
  });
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
  // Without apps an empty list is not shown, but it does not go away while somebody empties it.
  const [toolkitsUsed, setToolkitsUsed] = useState(!!toolkits);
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
  const [connectorsState, setConnectorsState] = useState<LoadState>('loading');
  const [connectorsError, setConnectorsError] = useState<string | null>(null);
  const [connectorsAttempt, setConnectorsAttempt] = useState(0);
  const connectorSet = {
    loaded: connectorsState === 'ready',
    error: connectorsError,
    retry: () => setConnectorsAttempt((count) => count + 1),
  };
  const [looks, setLooks] = useState(false);
  // Teammates that a team gives this Dot, the Dots it works for, and how to save the note that is typed but
  // not saved.
  const [implied, setImplied] = useState<string[]>([]);
  const [worksFor, setWorksFor] = useState<string[]>([]);
  const [saveNote, setSaveNote] = useState<(() => Promise<boolean>) | null>(
    null,
  );
  const takeNote = useCallback(
    (save: (() => Promise<boolean>) | null) => setSaveNote(() => save),
    [],
  );
  const editedDot = dialog.type === 'dot' ? dialog.dot : undefined;
  const editedDotId = editedDot?.id;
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
  // When Retry is activated from the keyboard, remember which section and which button held
  // focus, so a successful reload can hand focus to the loaded controls. If the user has moved
  // on in the meantime, focus is left where it is.
  const retrySource = useRef<{ part: string; el: HTMLElement | null } | null>(null);
  const registerRetry = (part: string) => () => {
    retrySource.current = { part, el: document.activeElement as HTMLElement | null };
  };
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
          err instanceof Error ? err.message : 'The request failed.',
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
    setConnectorsState('loading');
    setConnectorsError(null);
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
        setConnectorsState('ready');
      })
      .catch((err) => {
        if (!active) return;
        setConnectorsState('failed');
        setConnectorsError(
          err instanceof Error ? err.message : 'The request failed.',
        );
      });
    return () => {
      active = false;
    };
  }, [dialog.type, connectorsAttempt]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [scrolled, setScrolled] = useState(false);
  const [tab, setTab] = useState<SettingsTab>(() =>
    dialog.type !== 'settings'
      ? 'general'
      : (dialog.tab ?? (isStore(dialog) ? 'connectors' : readStoredTab())),
  );
  const page = dialog.type === 'settings';
  const inStore = page && isStore(dialog);
  const shell = desktopBridge();
  // The desktop app has choices of its own; in a browser there is nothing to choose.
  const tabs = inStore
    ? STORE_TABS
    : SETTINGS_TABS.filter(({ id }) => id !== 'app' || shell);
  const [saved, setSaved] = useState(false);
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
    if (!inStore) storeTab(next);
  };
  // The page stays loaded: follow a link to one of its tabs, and what is saved elsewhere. Effects run
  // again each time it is shown, so each link and each saved change counts once.
  const linked = dialog.type === 'settings' ? dialog.tab : undefined;
  const followed = useRef<Dialog>(undefined);
  useEffect(() => {
    if (!linked || followed.current === dialog) return;
    followed.current = dialog;
    selectTab(linked);
  }, [dialog]);
  const { researchAllowed, memoryAllowed, composioAllowed } = state.settings;
  const taken = useRef('');
  useEffect(() => {
    const now = [researchAllowed, memoryAllowed, composioAllowed].join();
    if (!page || taken.current === now) return;
    taken.current = now;
    setResearch(researchAllowed);
    setMemory(memoryAllowed);
    setApps(!!composioAllowed);
  }, [page, researchAllowed, memoryAllowed, composioAllowed]);
  const [find, setFind] = useState('');
  const words = find.toLowerCase().split(/\s+/).filter(Boolean);
  const savedDot =
    dialog.type === 'dot'
      ? workspace.dots.find(({ id }) => id === dialog.dot?.id)
      : undefined;
  const foundTabs = tabs.filter((item) => {
    const text = `${item.label} ${item.words ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
  const onTabKeyDown = (event: ReactKeyboardEvent) => {
    const step =
      event.key === 'ArrowDown' || event.key === 'ArrowRight'
        ? 1
        : event.key === 'ArrowUp' || event.key === 'ArrowLeft'
          ? -1
          : 0;
    const count = foundTabs.length;
    const current = foundTabs.findIndex((item) => item.id === tab);
    let index: number;
    if (step) index = (current + step + count) % count;
    else if (event.key === 'Home') index = 0;
    else if (event.key === 'End') index = count - 1;
    else return;
    event.preventDefault();
    const next = foundTabs[index]!.id;
    selectTab(next);
    document.getElementById(`settings-tab-${next}`)?.focus();
  };
  const container = useRef<HTMLElement>(null);
  const section = dialog.type === 'dot' ? dialog.section : undefined;
  const pages = useDotPages(container, section, looks);
  const topic = pages.page === 'home' ? undefined : DOT_PAGES[pages.page];
  const modal = useModalDialog(container, {
    onClose: topic ? pages.back : onClose,
    modal: !page,
    ...(topic ? { initialFocus: pages.backButton } : {}),
  });
  const ownAgent = !!agentEndpoint.trim();
  // A Dot on the owner's own agent has none of FullDots' tools, so there is nothing to have access to.
  const hasFull = fullAccess && !ownAgent;
  const dotName = name.trim() || 'this Dot';
  const handsTo = new Set([...team.value, ...implied]).size;
  const roleNearlyFull = text.length >= DOT_INSTRUCTIONS_MAX * 0.8;
  const linkedSection = useRef(section);
  useEffect(() => {
    if (!linkedSection.current) return;
    document
      .getElementById(`dot-sec-${linkedSection.current}`)
      ?.scrollIntoView({ block: 'start' });
    // Once more when the connectors are there: they come in above the Spaces.
    if (connectorsState !== 'loading') linkedSection.current = undefined;
  }, [connectorsState]);
  // After a successful Retry, hand focus to the loaded section's first control — but only if
  // focus was still on the Retry button (or dropped to the body once it unmounted).
  useEffect(() => {
    const src = retrySource.current;
    if (!src) return;
    const loaded =
      src.part === 'rules'
        ? rules.loaded
        : src.part === 'connectors'
          ? connectorSet.loaded
          : team.loaded;
    if (!loaded) return;
    retrySource.current = null;
    const active = document.activeElement as HTMLElement | null;
    if (active && active !== document.body && active !== src.el) return;
    const section = document.getElementById?.(`dot-sec-${src.part}`);
    const target = section?.querySelector(
      'input, select, textarea, button, a[href]',
    ) as HTMLElement | null | undefined;
    target?.focus();
  }, [rules.loaded, connectorSet.loaded, team.loaded]);
  // Every Dot needs a Space. The browser says so when the form is saved without one.
  const firstSpace = useRef<HTMLInputElement>(null);
  useEffect(() => {
    firstSpace.current?.setCustomValidity(spaceIds.length ? '' : NO_SPACE);
  }, [spaceIds]);
  // Too short for the server, which could not say which field it means.
  const nameField = useRef<HTMLInputElement>(null);
  const roleField = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    nameField.current?.setCustomValidity(
      name && !name.trim() ? 'Write a name.' : '',
    );
    roleField.current?.setCustomValidity(
      text && text.trim().length < 3 ? 'Write at least 3 characters.' : '',
    );
  }, [name, text]);
  const imported = (dot: Dot) => {
    onClose();
    onDot?.(dot);
  };
  const title =
    dialog.type === 'space'
      ? 'A space for something.'
      : dialog.type === 'dot'
        ? dialog.dot
          ? `Edit ${dialog.dot.name}`
          : 'New Dot'
        : dialog.type === 'settings'
          ? inStore
            ? 'Store'
            : 'Settings'
          : dialog.type === 'memory'
            ? 'Something to remember.'
            : 'Let your Dot keep time.';
  const isDot = dialog.type === 'dot';
  // The Store and Settings are loaded side by side.
  const titleId = page
    ? `${inStore ? 'store' : 'settings'}-title`
    : 'dialog-title';
  const showFooter = dialog.type !== 'settings' || tab === 'general';
  const submitLabel = busy
    ? 'Saving…'
    : isDot
      ? dialog.dot
        ? 'Save changes'
        : 'Create Dot'
      : 'Save';
  return (
    <div
      className={page ? 'settings-page' : 'modal-backdrop dlg-backdrop'}
      onClick={page ? undefined : onClose}
    >
      <section
        className={[
          'modal',
          dialog.type === 'settings' ? 'modal-settings' : '',
          'dlg',
          isDot ? 'dlg-dot' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        aria-labelledby={titleId}
        ref={container}
        {...(isDot
          ? { 'data-at': pages.page, style: { height: pages.height } }
          : {})}
        {...(page
          ? {}
          : {
              role: 'dialog',
              'aria-modal': true,
              tabIndex: -1,
              onKeyDown: modal.onKeyDown,
              onClick: (e: MouseEvent) => e.stopPropagation(),
            })}
      >
        <header className="dlg-header" data-scrolled={scrolled}>
          {topic && (
            <button
              type="button"
              className="dlg-close dlg-back"
              ref={pages.backButton}
              aria-label={`Back to ${topic.from === 'home' ? (editedDot?.name ?? 'New Dot') : DOT_PAGES[topic.from].title}`}
              onClick={pages.back}
            >
              <ArrowLeft size={18} aria-hidden="true" />
            </button>
          )}
          <div className="dlg-heading">
            <h2 id={titleId}>
              {topic && <span className="dlg-vh">{title}: </span>}
              {page && dialog.type === 'settings'
                ? tabs.find((item) => item.id === tab)?.label
                : (topic?.title ?? title)}
            </h2>
          </div>
          {!page && (
            <button
              type="button"
              className="dlg-close"
              aria-label="Close dialog"
              onClick={onClose}
            >
              <X size={18} />
            </button>
          )}
        </header>
        <form
          className={
            dialog.type === 'settings' ? 'ss-form dlg-form' : 'dlg-form'
          }
          onChange={() => setSaved(false)}
          // A field that needs an answer may be on another page. The browser goes to the first such field
          // after this, and cannot go to one that is hidden.
          onInvalidCapture={(event) => {
            const field = event.target as HTMLElement;
            if (event.currentTarget.querySelector(INVALID) !== field) return;
            // What an earlier try ended with is not what is wrong now.
            setError('');
            const at = field.closest<HTMLElement>('[data-page]')?.dataset.page;
            if (at && at !== pages.page)
              flushSync(() => pages.open(at as DotPageId));
          }}
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError('');
            setSaved(false);
            let path = '',
              method = 'POST',
              body: unknown;
            if (dialog.type === 'space') {
              path = '/spaces';
              body = { name, description: text };
            }
            if (dialog.type === 'dot') {
              // Saving closes the form, and a note that is typed but not saved would be gone with it.
              if (saveNote && !(await saveNote())) {
                pages.open('memory');
                setError(
                  'The note could not be saved. Nothing else was saved.',
                );
                setBusy(false);
                return;
              }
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
                  pages.open('use', 'composio-toolkits');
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
                richReplies,
                ...(stored.manages && sameAreas(manages, stored.manages)
                  ? {}
                  : { manages }),
                ...(fullAccess === stored.fullAccess ? {} : { fullAccess }),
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
            let done: boolean;
            if (
              dialog.type === 'dot' &&
              (savedDotId.current ||
                grantsDirty ||
                team.shouldSave ||
                rules.shouldSave ||
                shouldSaveCodingAgents)
            ) {
              try {
                // A new Dot needs its id before the grants can be done. The
                // last step goes through mutate so the workspace refreshes.
                let dotId = dialog.dot?.id ?? savedDotId.current;
                if (dotId) done = await mutate(`/dots/${dotId}`, 'PUT', body);
                else {
                  dotId = (await api<Dot>('/dots', 'POST', body)).id;
                  savedDotId.current = dotId;
                  done = true;
                }
                setStored(done ? { manages, fullAccess } : {});
                if (done && grantsDirty)
                  done = await mutate(`/dots/${dotId}/connectors`, 'PUT', {
                    grants: grants.filter((grant) =>
                      connectors.some((item) => item.id === grant.connectorId),
                    ),
                  });
                if (done && team.shouldSave)
                  done = await mutate(`/dots/${dotId}/team`, 'PUT', {
                    delegateIds: team.value,
                  });
                if (done && rules.shouldSave)
                  done = await mutate(`/dots/${dotId}/rules`, 'PUT', {
                    rules: rules.value,
                  });
                if (done && shouldSaveCodingAgents) {
                  done = await mutate(`/dots/${dotId}/coding-agents`, 'PUT', {
                    enabled: codingAgents,
                    provider: codingProvider,
                  });
                  if (done) setCodingAgentsDirty(false);
                }
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Could not save.');
                setBusy(false);
                return;
              }
            } else {
              done = await mutate(path, method, body);
              if (!done) setStored({});
            }
            if (done && page) setSaved(true);
            else if (done) onClose();
            else setError(NOT_SAVED);
            setBusy(false);
          }}
        >
          <div
            className="dlg-body"
            ref={pages.body}
            data-move={pages.move}
            {...(isDot
              ? {
                  onMouseDownCapture: pages.onPress,
                  onClickCapture: pages.onPress,
                }
              : {})}
            onScroll={(e) => setScrolled(e.currentTarget.scrollTop > 0)}
          >
            {dialog.type === 'dot' && (
              <>
                <DotPage id="home" at={pages.page}>
                  {!dialog.dot && (
                    <DotStart
                      onChoose={(start) => {
                        setName(start.name);
                        setText(start.instructions);
                        if (start.color) setColor(start.color);
                        if (start.species) setSpecies(start.species);
                        if (start.gear) setGear(start.gear);
                      }}
                      onImported={imported}
                    />
                  )}
                  <div className="dlg-identity">
                    <button
                      type="button"
                      className="dlg-face"
                      aria-expanded={looks}
                      aria-controls="dot-looks"
                      onClick={() => {
                        pages.hold();
                        setLooks(!looks);
                      }}
                    >
                      <Mascot
                        identity={dialog.dot?.id}
                        color={color}
                        species={species}
                        gear={gear}
                        name={name || 'New Dot'}
                        decorative
                      />
                      <span className="dlg-face-text">
                        Change look
                        <ChevronDown
                          size={14}
                          strokeWidth={1.75}
                          aria-hidden="true"
                        />
                      </span>
                    </button>
                    <div className="dlg-name">
                      <label htmlFor="entity-name">Name</label>
                      <input
                        id="entity-name"
                        ref={nameField}
                        className="dlg-input"
                        value={name}
                        maxLength={40}
                        placeholder="Research partner"
                        autoComplete="off"
                        onChange={(e) => setName(e.target.value)}
                        required
                      />
                    </div>
                  </div>
                  <div className="dlg-looks" id="dot-looks" hidden={!looks}>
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
                  </div>
                  <div className="dlg-label-row">
                    <label className="dlg-label" htmlFor="entity-text">
                      What it does
                    </label>
                    {roleNearlyFull && (
                      <span className="dlg-hint" id="dot-role-count">
                        {text.length} / {DOT_INSTRUCTIONS_MAX}
                      </span>
                    )}
                  </div>
                  <textarea
                    id="entity-text"
                    ref={roleField}
                    className="dlg-input dlg-textarea"
                    rows={3}
                    maxLength={DOT_INSTRUCTIONS_MAX}
                    required
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    aria-describedby={
                      roleNearlyFull ? 'dot-role-count' : undefined
                    }
                    placeholder="You are a thoughtful research partner. Compare evidence and be clear about uncertainty."
                  />
                  {savedDot && text === savedDot.instructions && (
                    <RoleAuthor dot={savedDot} dots={workspace.dots} />
                  )}
                  {savedDot && <TemporaryNote dot={savedDot} />}
                  <div className="dlg-rows">
                    <div className="dlg-row dlg-model-row" id="dot-sec-model">
                      <label className="dlg-row-title" htmlFor="dot-model">
                        Model
                      </label>
                      <ModelPicker
                        id="dot-model"
                        value={modelChoice}
                        onChange={setModelChoice}
                        defaultLabel={workspace.setup.defaultModel ?? null}
                        row
                        footer={
                          <span className="dlg-model-more">
                            Add more in Settings → Models
                          </span>
                        }
                      />
                    </div>
                    <DotPageRow
                      page="asks"
                      value={asksSummary({
                        fullAccess: hasFull,
                        mode: approvalMode,
                        rules: rules.value,
                        rulesState: loadState(rules),
                      })}
                      onOpen={pages.open}
                    />
                    <DotPageRow
                      page="use"
                      value={toolsSummary({
                        fullAccess: hasFull,
                        connectors: {
                          state: connectorsState,
                          count: grants.length,
                        },
                        spaces: spaceIds.length,
                        research,
                        codingAgents: {
                          state: loadState({
                            loaded: codingAgentsLoaded,
                            error: codingAgentsError,
                          }),
                          on: codingAgents,
                        },
                        apps: !!workspace.setup.composio && apps,
                      })}
                      onOpen={pages.open}
                    />
                    <DotPageRow
                      page="memory"
                      value={memorySummary({
                        fullAccess: hasFull,
                        memory,
                        pastChats,
                        noteTyped: !!saveNote,
                      })}
                      onOpen={pages.open}
                    />
                    <DotPageRow
                      page="dots"
                      value={dotsSummary({
                        fullAccess: hasFull,
                        team: { state: loadState(team), count: handsTo },
                        manages,
                      })}
                      onOpen={pages.open}
                    />
                    <DotPageRow
                      page="advanced"
                      value={advancedSummary({
                        effort,
                        fallback: !!fallbackChoice.model.trim(),
                        replies: richReplies !== null || !guesses,
                        agent: ownAgent,
                      })}
                      onOpen={pages.open}
                    />
                  </div>
                </DotPage>
                <DotPage id="asks" at={pages.page}>
                  <div id="dot-sec-approvals">
                    <ApprovalModeField
                      value={approvalMode}
                      onChange={setApprovalMode}
                      full={{
                        on: fullAccess,
                        saved: stored.fullAccess ?? !!dialog.dot?.fullAccess,
                        onChange: setFullAccess,
                        dotName,
                        worksFor: workspace.dots
                          .filter(({ id }) => worksFor.includes(id))
                          .map((other) => other.name),
                        ...(ownAgent
                          ? {
                              blocked:
                                'Not for a Dot on your own agent, which has its own tools',
                            }
                          : {}),
                      }}
                    />
                  </div>
                  <div className="dlg-rows">
                    <DotPageRow
                      page="rules"
                      value={rulesSummary(rules.value, loadState(rules))}
                      onOpen={pages.open}
                    />
                  </div>
                </DotPage>
                <DotPage id="rules" at={pages.page}>
                  <DotSection id="rules" title={DOT_PAGES.rules.title} unseen>
                    <DotSetStatus
                      name="rules"
                      set={rules}
                      onRetry={registerRetry('rules')}
                    />
                    <DotRulesEditor
                      value={rules.value}
                      mode={hasFull ? 'off' : approvalMode}
                      fullAccess={hasFull}
                      onChange={rules.change}
                      disabled={!rules.loaded}
                    />
                    {dialog.dot && (
                      <OutsideTextField
                        dotId={dialog.dot.id}
                        mode={hasFull ? 'sensitive' : approvalMode}
                      />
                    )}
                  </DotSection>
                </DotPage>
                <DotPage id="use" at={pages.page}>
                  {hasFull && <OwnSettingsNote name={dotName} />}
                  <DotSection id="connectors" title="Connectors">
                    <DotSetStatus
                      name="connectors"
                      set={connectorSet}
                      onRetry={registerRetry('connectors')}
                    />
                    {connectorSet.loaded && (
                      <DotConnectorGrants
                        connectors={connectors}
                        value={grants}
                        onChange={(next) => {
                          setGrants(next);
                          setGrantsDirty(true);
                        }}
                      />
                    )}
                  </DotSection>
                  <DotSection id="access" title="Spaces">
                    <div
                      className="dlg-list"
                      role="group"
                      aria-labelledby="dot-sec-access"
                    >
                      {workspace.spaces.length === 0 && (
                        <p className="dlg-hint">No Spaces yet</p>
                      )}
                      {workspace.spaces.map((space, index) => (
                        <label className="dlg-check-row" key={space.id}>
                          <input
                            type="checkbox"
                            className="dot-check"
                            ref={index ? undefined : firstSpace}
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
                      {spaceIds.length > 1 && (
                        <DotChoiceRow
                          id="default-space"
                          title="Save new pages in"
                          value={defaultSpace}
                          required
                          onChange={setDefaultSpace}
                        >
                          {workspace.spaces
                            .filter((space) => spaceIds.includes(space.id))
                            .map((space) => (
                              <option key={space.id} value={space.id}>
                                {space.name}
                              </option>
                            ))}
                        </DotChoiceRow>
                      )}
                    </div>
                    {spaceIds.length === 0 && (
                      <p className="dlg-hint">{NO_SPACE}</p>
                    )}
                  </DotSection>
                  <DotSection id="tools" title="Other tools">
                    <div className="dlg-switches">
                      <DotSwitchRow
                        title="Read public web pages"
                        description="Settings can switch this off for all Dots"
                        checked={research}
                        onChange={setResearch}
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
                      {workspace.setup.composio && (
                        <>
                          <DotSwitchRow
                            title="Connected apps"
                            description="Through Composio, when it is on in Settings too"
                            checked={apps}
                            onChange={setApps}
                          />
                          <div
                            className="dlg-field-row"
                            hidden={!apps && !toolkitsUsed}
                          >
                            <label
                              className="dlg-label"
                              htmlFor="composio-toolkits"
                            >
                              Toolkit allow-list
                            </label>
                            <input
                              id="composio-toolkits"
                              className="dlg-input"
                              value={toolkits}
                              placeholder="gmail, google_calendar"
                              onChange={(event) => {
                                setToolkits(event.target.value);
                                setToolkitsUsed(true);
                              }}
                              aria-describedby="composio-toolkits-help"
                            />
                            <p className="dlg-hint" id="composio-toolkits-help">
                              Blank allows every toolkit in the Composio project
                            </p>
                          </div>
                        </>
                      )}
                    </div>
                  </DotSection>
                </DotPage>
                <DotPage id="memory" at={pages.page}>
                  {hasFull && <OwnSettingsNote name={dotName} />}
                  <DotSection id="memory" title="What it looks at" unseen>
                    <div className="dlg-switches">
                      <DotSwitchRow
                        title="Use saved memories"
                        description="What you asked it to remember. A change stops work that is running."
                        checked={memory}
                        onChange={setMemory}
                      />
                      <DotSwitchRow
                        title="Search past chats"
                        description="Its own chats and Space pages. What it finds goes to its model."
                        checked={pastChats}
                        onChange={setPastChats}
                      />
                    </div>
                  </DotSection>
                  {dialog.dot && (
                    <DotSection id="notes" title="Notes" unseen>
                      <DotNotes dot={dialog.dot} onTyped={takeNote} />
                    </DotSection>
                  )}
                </DotPage>
                <DotPage id="dots" at={pages.page}>
                  {hasFull && <OwnSettingsNote name={dotName} />}
                  <DotSection
                    id="team"
                    title="Can hand work to"
                    description="It may write to these Dots without asking you"
                  >
                    <DotSetStatus
                      name="teammates"
                      set={team}
                      onRetry={registerRetry('team')}
                    />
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
                      onImplied={setImplied}
                      onWorksFor={setWorksFor}
                    />
                  </DotSection>
                  <DotSection
                    id="managing"
                    title="Managing FullDots"
                    description="You approve every change first, unless it has full access"
                  >
                    <div className="dlg-switches">
                      {MANAGE_AREAS.map((area) => (
                        <DotSwitchRow
                          key={area}
                          {...MANAGE_TEXT[area]}
                          checked={manages.includes(area)}
                          onChange={(on) =>
                            setManages(
                              MANAGE_AREAS.filter((item) =>
                                item === area ? on : manages.includes(item),
                              ),
                            )
                          }
                        />
                      ))}
                    </div>
                  </DotSection>
                </DotPage>
                <DotPage id="advanced" at={pages.page}>
                  <div className="dlg-rows">
                    <DotSection
                      id="fallback"
                      title="Thinking and backup model"
                      unseen
                    >
                      <ReasoningEffortField
                        value={effort}
                        onChange={setEffort}
                        providerId={modelChoice.providerId}
                      />
                      <div className="dlg-row dlg-model-row">
                        <span className="dlg-row-text">
                          <label
                            className="dlg-row-title"
                            htmlFor="dot-fallback-model"
                          >
                            Backup model
                          </label>
                          <small id="dot-fallback-help">
                            Answers when the first is down. It then sees the
                            chat too.
                          </small>
                        </span>
                        <ModelPicker
                          id="dot-fallback-model"
                          value={fallbackChoice}
                          onChange={setFallbackChoice}
                          row
                          none={{
                            title: 'None',
                            detail: 'The Dot reports the error and stops',
                          }}
                          describedBy="dot-fallback-help"
                        />
                      </div>
                    </DotSection>
                    <DotSection id="replies" title="Replies" unseen>
                      <DotChoiceRow
                        id="dot-rich-replies"
                        title="Tables, charts and forms in replies"
                        description="Automatic is off for a model on your own computer"
                        value={richReplies === null ? '' : String(richReplies)}
                        onChange={(value) =>
                          setRichReplies(value ? value === 'true' : null)
                        }
                      >
                        <option value="">Automatic</option>
                        <option value="true">On</option>
                        <option value="false">Off</option>
                      </DotChoiceRow>
                      <DotSwitchRow
                        title="Show what it assumed"
                        description="Lists its guesses under finished work"
                        checked={guesses}
                        onChange={setGuesses}
                      />
                    </DotSection>
                    <DotPageRow
                      page="agent"
                      value={ownAgent ? 'On' : 'Off'}
                      onOpen={pages.open}
                    />
                  </div>
                  {dialog.dot && (
                    <div className="dlg-end">
                      <ExportDotButton
                        dot={dialog.dot}
                        label="Export this Dot"
                        className="dlg-quiet-btn"
                      />
                      {onDialog && workspace.dots.length > 1 && (
                        <button
                          type="button"
                          className="dlg-quiet-btn dlg-delete"
                          onClick={() =>
                            onDialog({ type: 'delete-dot', dot: dialog.dot! })
                          }
                        >
                          Delete this Dot
                        </button>
                      )}
                    </div>
                  )}
                </DotPage>
                <DotPage id="agent" at={pages.page}>
                  <DotSection id="agent" title="Your own agent" unseen>
                    <p className="dlg-page-text">
                      With an address here, this Dot's turns go to that agent.
                      It uses its own tools, and FullDots' approvals do not see
                      them. The Dot then has no hand-offs, Spaces or computer.
                    </p>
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
                      aria-describedby="agent-authorization-help"
                    />
                    <p className="dlg-hint" id="agent-authorization-help">
                      Saved encrypted, and not shown again
                    </p>
                    {dialog.dot?.agentAuthSet && !clearAgentAuth && (
                      <button
                        type="button"
                        className="dlg-quiet-btn"
                        onClick={() => {
                          setAgentAuth('');
                          setClearAgentAuth(true);
                        }}
                      >
                        Remove saved header
                      </button>
                    )}
                  </DotSection>
                </DotPage>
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
                {scheduleKind === 'once'
                  ? 'If FullDots stops in the middle of a run, look at what was done before you start it again.'
                  : scheduleKind !== 'check' &&
                    'If FullDots stops in the middle of a run, that run is not repeated: look at what was done. The next one comes at its time.'}
              </p>
            )}
            {dialog.type === 'settings' && (
              <div className="ss-shell">
                <SideColumn title={title}>
                  {!inStore && (
                    <input
                      type="search"
                      className="side-find"
                      aria-label="Find a setting"
                      placeholder="Find a setting"
                      value={find}
                      onChange={(event) => setFind(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter') return;
                        // Not the form's Save.
                        event.preventDefault();
                        if (foundTabs[0]) selectTab(foundTabs[0].id);
                      }}
                    />
                  )}
                  <div
                    className="ss-tabs"
                    role="tablist"
                    aria-label={title}
                    aria-orientation="vertical"
                    onKeyDown={onTabKeyDown}
                  >
                    {foundTabs.map((item, index) => (
                      <Fragment key={item.id}>
                        {item.group &&
                          item.group !== foundTabs[index - 1]?.group && (
                            <span className="side-group" role="presentation">
                              {item.group}
                            </span>
                          )}
                        <button
                          type="button"
                          role="tab"
                          className="side-item"
                          id={`settings-tab-${item.id}`}
                          aria-selected={tab === item.id}
                          aria-controls={`settings-panel-${item.id}`}
                          tabIndex={tab === item.id ? 0 : -1}
                          onClick={() => selectTab(item.id)}
                        >
                          <item.icon size={17} aria-hidden="true" />
                          {item.label}
                        </button>
                      </Fragment>
                    ))}
                  </div>
                  {!foundTabs.length && (
                    <p className="side-none">No setting has these words.</p>
                  )}
                </SideColumn>
                <div className="ss-panels">
                  <SettingsPanel id="general" at={tab} tabs={tabs}>
                    <SettingsGroup
                      title="What Dots may do"
                      note="Each Dot has its own switches too. Off here is off for all of them, and a change stops active work."
                    >
                      <SwitchRow
                        title="Public-page research"
                        note="Read public web pages with the server's read-only browser. Routines, and Dots that work together, need it too."
                        checked={research}
                        onChange={setResearch}
                      />
                      <SwitchRow
                        title="Use saved memories"
                        note="Include what you asked FullDots to remember in new turns."
                        checked={memory}
                        onChange={setMemory}
                      />
                      {workspace.setup.composio && (
                        <SwitchRow
                          title="Connected apps"
                          note="Use Gmail, Google Calendar, GitHub and other apps you connect through Composio."
                          checked={apps}
                          onChange={setApps}
                        />
                      )}
                    </SettingsGroup>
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
                      <a href={guide('setup')} target="_blank" rel="noreferrer">
                        Template setup guide ↗
                      </a>
                    </div>
                  </SettingsPanel>
                  <SettingsPanel id="appearance" at={tab} tabs={tabs}>
                    <AppearanceSettings dot={workspace.dots[0]} />
                  </SettingsPanel>
                  <SettingsPanel id="notifications" at={tab} tabs={tabs}>
                    <NotificationSettings />
                  </SettingsPanel>
                  <SettingsPanel id="keyboard" at={tab} tabs={tabs}>
                    <KeyboardSettings />
                  </SettingsPanel>
                  <SettingsPanel id="voice" at={tab} tabs={tabs}>
                    {tab === 'voice' && (
                      <>
                        <SettingsGroup title="Calls">
                          <SettingRow
                            title={
                              workspace.setup.voice
                                ? 'Calls are ready'
                                : 'Calls are off'
                            }
                            note={
                              workspace.setup.voice
                                ? 'Press the phone at the top of a chat to talk to its Dot.'
                                : 'To talk to a Dot, set VOICE_API_KEY and VOICE_MODEL where FullDots runs, then restart it.'
                            }
                          />
                        </SettingsGroup>
                        <SpeechSettings
                          value={state.settings.speechModel}
                          onSave={(speechModel) =>
                            mutate('/settings', 'PATCH', { speechModel })
                          }
                        />
                      </>
                    )}
                  </SettingsPanel>
                  <SettingsPanel id="app" at={tab} tabs={tabs}>
                    {shell && <DesktopSettings bridge={shell} />}
                  </SettingsPanel>
                  <SettingsPanel id="data" at={tab} tabs={tabs}>
                    {tab === 'data' && (
                      <DataSettings
                        counts={[
                          ['Dots', workspace.dots.length],
                          [
                            'Chats',
                            workspace.conversations.filter(
                              (chat) => !chat.empty,
                            ).length,
                          ],
                          ['Memories', state.memories.length],
                          ['Flows', state.tasks.length],
                        ]}
                        onImport={() => selectTab('import')}
                      />
                    )}
                  </SettingsPanel>
                  <SettingsPanel
                    id="models"
                    at={tab}
                    tabs={tabs}
                    className="ss-panel-connectors"
                  >
                    {modelsSeen && <ModelProvidersSettings />}
                  </SettingsPanel>
                  <SettingsPanel
                    id="connectors"
                    at={tab}
                    tabs={tabs}
                    className="ss-panel-connectors"
                  >
                    {connectorsSeen && (
                      <ConnectorsSettings
                        dots={workspace.dots}
                        {...(dialog.type === 'settings'
                          ? { link: dialog }
                          : {})}
                      />
                    )}
                  </SettingsPanel>
                  <SettingsPanel id="computers" at={tab} tabs={tabs}>
                    {computersSeen && <ComputersSettings />}
                  </SettingsPanel>
                  <SettingsPanel id="channels" at={tab} tabs={tabs}>
                    {channelsSeen && (
                      <>
                        <ChannelsSettings
                          dots={workspace.dots}
                          active={tab === 'channels'}
                        />
                      </>
                    )}
                  </SettingsPanel>
                  <SettingsPanel id="prompts" at={tab} tabs={tabs}>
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
                  </SettingsPanel>
                  <SettingsPanel id="skills" at={tab} tabs={tabs}>
                    {skillsSeen && (
                      <SkillsSettings
                        dots={workspace.dots}
                        {...(dialog.type === 'settings' && dialog.chat
                          ? { chat: dialog.chat }
                          : {})}
                      />
                    )}
                  </SettingsPanel>
                  <SettingsPanel id="teams" at={tab} tabs={tabs}>
                    <ImportDotPanel onImported={imported} />
                    <TemplatePicker
                      teams={teams}
                      onCreated={(team) => onTeam?.(team)}
                    />
                  </SettingsPanel>
                  <SettingsPanel id="names" at={tab} tabs={tabs}>
                    {namesSeen && <PrivateNamesSettings />}
                  </SettingsPanel>
                  <SettingsPanel id="changes" at={tab} tabs={tabs}>
                    {tab === 'changes' && <ManagedChanges />}
                  </SettingsPanel>
                  <SettingsPanel id="deleted" at={tab} tabs={tabs}>
                    {tab === 'deleted' && <DeletedDots />}
                  </SettingsPanel>
                  <SettingsPanel id="import" at={tab} tabs={tabs}>
                    {importSeen && <ImportSettings dots={workspace.dots} />}
                  </SettingsPanel>
                  <SettingsPanel id="about" at={tab} tabs={tabs}>
                    <AboutSettings />
                  </SettingsPanel>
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
                  <span>
                    {error === NOT_SAVED && problem
                      ? `${error} ${problem}`
                      : error}
                  </span>
                </p>
              )}
              {showFooter && (
                <div className="dlg-actions">
                  {page ? (
                    <span role="status">{saved ? 'Saved' : ''}</span>
                  ) : (
                    <button type="button" className="dlg-btn" onClick={onClose}>
                      Cancel
                    </button>
                  )}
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
