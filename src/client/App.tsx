import { PAGE_HASHES, parseAppHash, type NavView } from './app-hash';
import { ChatTabs } from './chat-tabs/ChatTabs';
import { useOpenTabs } from './chat-tabs/useOpenTabs';
import { DotModel, type SaveDot } from './dot-panel/DotModel';
import { DotPanel } from './dot-panel/DotPanel';
import { useUnread } from './sidebar/useUnread';
import { CatchUp } from './threads/CatchUp';
import { ThreadsPage } from './threads/ThreadsPage';
import { nextUnread, waitingThreads } from './threads/thread-model';
import { SchedulePage } from './schedule/SchedulePage';
import { PageView, type ColumnView } from './pages/Page';
import { HistoryButtons } from './pages/HistoryButtons';
import { ShownContext } from './pages/shown';
import { altShortcut } from './shortcuts';
import { liveRoutines } from './flows/flow-model';
import { FlowsPage } from './flows/FlowsPage';
import { LibraryColumn, LibraryPage } from './library/LibraryPage';
import { UsagePage } from './usage/UsagePage';
import { openPageLink } from './page-navigation';
import { fileHash } from './space-files-api';
import type { PaneItem } from './chat-turns';
import { SpaceWorkspace } from './SpaceWorkspace';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { CopilotKitProvider } from '@copilotkit/react-core/v2';
import {
  BookOpen,
  Menu,
  Monitor,
  MoreHorizontal,
  PanelLeftOpen,
  Pause,
  Play,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Approval,
  Conversation,
  Dot,
  Handoff,
  Result,
  State,
  WorkspaceState,
} from '../shared/types';
import { api, ApiError, authHeaders, setToken } from './api';
import { ConnectStart } from './start/ConnectStart';
import { ChatWelcome } from './ChatWelcome';
import { Loader } from './loader/Loader';
import { Mascot } from './Mascot';
import {
  applyCaptureResult,
  applyRefreshResult,
  dismissNotice,
  isGone,
  visibleNotice,
  type Notices,
} from './poll-notice';
import { deriveTitle } from '../shared/conversation-title';
import { Chat } from './Chat';
import { InboxPage } from './inbox/InboxView';
import { useInbox, useNeedsYouTitle } from './inbox/useInbox';
import { useDesktopNotifications } from './inbox/notifications';
import { useTimeZone } from './time-zone';
import { MissionPage } from './mission/MissionView';
import type { InboxSection } from '../shared/inbox';
import { Sidebar } from './sidebar/Sidebar';
import { exportConversation, type ExportAction } from './conversation-export';
import { useDotLive } from './sidebar/useDotLive';
import { readFlag, writeFlag } from './sidebar/hooks';
import { latestChat } from './sidebar/chat-groups';
import { ComputerPanel } from './ComputerPanel';
import { ResultPane } from './ResultPane';
import { ConnectorsContext } from './managing/ConnectCard';
import { ConnectingContext, useConnecting } from './managing/connecting';
import {
  SchedulesContext,
  type ChatSchedules,
} from './schedule/ScheduleProposalCard';
import {
  WorkspaceDialog,
  isStore,
  type DeleteDialog,
  type Dialog,
} from './WorkspaceDialog';
import { DeleteDot } from './dots/DeleteDot';
import { JustDeleted } from './dots/JustDeleted';
import { answerBody } from './ApprovalCard';
import { TriggerDialog } from './TriggerDialog';
import { Composer } from './composer/Composer';
import { useLiveRefresh } from './live-refresh';
import { forgetChat, keepFiles } from './chat-drafts';
import { useAttachments } from './attachments/useAttachments';

import { PaletteHost } from './palette/PaletteHost';
import { useCommandPalette } from './palette/useCommandPalette';
import { useTeamsHost } from './teams/TeamsHost';

function describeFailure(error: unknown, fallback: string) {
  return {
    ok: false as const,
    status: error instanceof ApiError ? error.status : undefined,
    message: error instanceof Error ? error.message : fallback,
  };
}

const VIEW_TITLES: Record<Exclude<NavView, 'chat'>, string> = {
  threads: 'Threads',
  inbox: 'Inbox',
  mission: 'Mission control',
  tasks: 'Flows',
  schedule: 'Schedule',
  library: 'Library',
  space: 'Pages',
  usage: 'Usage',
  memories: 'Memories',
  store: 'Store',
  settings: 'Settings',
  computer: 'Computer',
  team: 'Team',
};

export function App() {
  const connecting = useConnecting();
  const [state, setState] = useState<State>();
  const [savedWorkspace, setWorkspace] = useState<WorkspaceState>();
  const [selectedDot, setSelectedDot] = useState('');
  const [selectedThread, setSelectedThread] = useState<string>();
  const [view, rawSetView] = useState<NavView>('chat');
  const [teamId, setTeamId] = useState<string>();
  const [inboxFocus, setInboxFocus] = useState<InboxSection>();
  /** The task that a link opens in Flows. */
  const [flowFocus, setFlowFocus] = useState<{ taskId: string }>();
  const dirtyPage = useRef(false);
  const [spaceId, setSpaceId] = useState('');
  const [pageId, setPageId] = useState<string>();
  const [fileId, setFileId] = useState<string>();
  const setDirtyPage = useCallback((value: boolean) => {
    dirtyPage.current = value;
  }, []);
  const setView = (next: Exclude<NavView, 'space' | 'team'>) => {
    if (dirtyPage.current && !window.confirm('Leave your unsaved page draft?'))
      return;
    dirtyPage.current = false;
    setInboxFocus(undefined);
    setFlowFocus(undefined);
    // Every page has a link, so Back and Forward go through them; a chat is the plain address.
    const hash = next === 'chat' ? '' : PAGE_HASHES[next];
    if (location.hash !== hash)
      history.pushState(null, '', location.pathname + location.search + hash);
    rawSetView(next);
  };
  // The page scrolls with the window on a phone: a new one starts at its top.
  useEffect(() => {
    // In braces: newer browsers return a promise, which React would take for the clean-up.
    window.scrollTo?.(0, 0);
  }, [view]);
  useEffect(() => {
    let acceptedHash = location.hash;
    const navigate = () => {
      const target = parseAppHash(location.hash);
      if (!target && location.hash) return;
      if (dirtyPage.current && location.hash === acceptedHash) return;
      if (
        dirtyPage.current &&
        !window.confirm('Leave your unsaved page draft?')
      ) {
        history.replaceState(null, '', acceptedHash || location.pathname);
        return;
      }
      acceptedHash = location.hash;
      dirtyPage.current = false;
      setFlowFocus(
        target?.view === 'tasks' && target.taskId
          ? { taskId: target.taskId }
          : undefined,
      );
      if (!target) rawSetView('chat');
      else if (target.view === 'space') {
        setSpaceId(target.spaceId);
        setPageId(target.pageId);
        setFileId(target.fileId);
        rawSetView('space');
      } else if (target.view === 'team') {
        // Like a page, a team page keeps its hash so a reload stays there.
        setTeamId(target.teamId);
        rawSetView('team');
      } else {
        // A chat and a section are shown once: a later reload does not repeat the link.
        if (target.view === 'thread') {
          setSelectedDot(target.dotId);
          setSelectedThread(target.threadId);
          rawSetView('chat');
        } else {
          if (target.view === 'inbox') setInboxFocus(target.section);
          if (target.view === 'store' && target.connectorId)
            setStore({
              type: 'settings',
              tab: 'connectors',
              store: true,
              connector: target.connectorId,
            });
          rawSetView(target.view);
        }
        acceptedHash = target.view === 'thread' ? '' : PAGE_HASHES[target.view];
        history.replaceState(
          null,
          '',
          location.pathname + location.search + acceptedHash,
        );
      }
      setMobile(false);
    };
    navigate();
    window.addEventListener('hashchange', navigate);
    return () => window.removeEventListener('hashchange', navigate);
  }, []);
  const openPage = (space: string, page?: string) => {
    openPageLink(`#/spaces/${space}${page ? `/pages/${page}` : ''}`);
  };
  const openFile = (space: string, file: string) =>
    openPageLink(fileHash(space, file));

  // Poll failures clear themselves once polling recovers; action errors wait for a dismiss.
  const [notices, setNotices] = useState<Notices>({
    refresh: '',
    capture: '',
    action: '',
  });
  const error = visibleNotice(notices);
  const setError = (action: string) =>
    setNotices((current) =>
      current.action === action ? current : { ...current, action },
    );
  const [auth, setAuth] = useState('');
  const [needsAuth, setNeedsAuth] = useState(false);
  const [dialog, showDialog] = useState<Dialog | DeleteDialog>();
  const [justDeleted, setJustDeleted] = useState<{ dot: Dot; at: number }>();
  // Settings and the Store are pages; everything that opened them as a dialog still can.
  const [settings, setSettings] = useState<Dialog>({ type: 'settings' });
  const [store, setStore] = useState<Dialog>({ type: 'settings', store: true });
  /** The workspace the server sent last, also before it is on screen. */
  const latest = useRef<WorkspaceState>(undefined);
  const setDialog = (next?: Dialog | DeleteDialog) => {
    // The form keeps what it opened with: it starts from the Dot as it was saved a moment ago.
    if (next?.type === 'dot' && next.dot) {
      const { id } = next.dot;
      const saved = latest.current?.dots.find((item) => item.id === id);
      return showDialog({ ...next, dot: saved ?? next.dot });
    }
    if (next?.type !== 'settings') return showDialog(next);
    showDialog(undefined);
    const toStore = isStore(next);
    (toStore ? setStore : setSettings)(
      toStore ? { ...next, store: true } : next,
    );
    setView(toStore ? 'store' : 'settings');
  };
  // Where the pages draw their own navigation, in the sidebar's column.
  const [slots, setSlots] = useState<
    Partial<Record<ColumnView, HTMLElement | null>>
  >({});
  const onSlot = useCallback(
    (id: ColumnView, element: HTMLElement | null) =>
      setSlots((current) => ({ ...current, [id]: element })),
    [],
  );
  const [triggerFor, setTriggerFor] = useState<{
    threadId: string;
    dotId: string;
  }>();
  // Bumped after a trigger is created, so the activity view reloads its list.
  const [automations, setAutomations] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(() =>
    // The column next to the rail is open until the owner closes it; the choice is remembered.
    readFlag('fulldots.sidebar.collapsed', false),
  );
  const toggleCollapsed = () => {
    const next = !navCollapsed;
    setNavCollapsed(next);
    writeFlag('fulldots.sidebar.collapsed', next);
  };
  const menuButton = useRef<HTMLButtonElement>(null);
  const composer = useRef<HTMLTextAreaElement>(null);
  const dismissMobile = useCallback(() => {
    setMobile(false);
    menuButton.current?.focus();
  }, []);
  // Beside the chat: a file or page opened from it, or everything about the Dot. The computer is a
  // page of its own.
  const [side, setSide] = useState<'item' | 'dot'>();
  /** The Dot whose computer the owner just opened: it starts by itself, once. */
  const [startComputer, setStartComputer] = useState<string>();
  useEffect(() => {
    if (view !== 'computer') setStartComputer(undefined);
    // The provider and default model may be others now.
    if (view === 'settings') return () => void refresh();
  }, [view]);
  /** A file or page opened from the chat, shown in the side pane. */
  const [chatItem, setChatItem] = useState<PaneItem>();
  const [capture, setCapture] = useState<Result>();
  const [prompt, setPrompt] = useState('');
  // First messages their chat could not send yet (its Dot is paused, or it is still connecting), by
  // conversation id: each waits for its own chat, whatever the owner opens in the meantime.
  const [pendingPrompts, setPendingPrompts] = useState<
    ReadonlyMap<string, string>
  >(new Map());
  const forgetPrompt = (id: string) =>
    setPendingPrompts((current) => {
      const next = new Map(current);
      next.delete(id);
      return next;
    });
  // The server knows nothing of a waiting message and calls its chat empty; the sidebar would hide
  // that chat and offer to delete it.
  const workspace = useMemo(
    () =>
      savedWorkspace && {
        ...savedWorkspace,
        conversations: savedWorkspace.conversations.map((item) =>
          pendingPrompts.has(item.id) ? { ...item, empty: false } : item,
        ),
      },
    [savedWorkspace, pendingPrompts],
  );
  const [busy, setBusy] = useState(false);
  const palette = useCommandPalette();
  const [pendingApprovals, setPendingApprovals] = useState<Approval[]>([]);
  const [waitingHandoffs, setWaitingHandoffs] = useState<Handoff[]>([]);
  const refresh = useCallback(async () => {
    try {
      // The approval lists fail soft: an older server may not have the routes.
      const [s, w, approvals, handoffs] = await Promise.all([
        api<State>('/state'),
        api<WorkspaceState>('/workspace'),
        api<{ approvals: Approval[] }>('/approvals?status=pending').catch(
          () => ({ approvals: [] as Approval[] }),
        ),
        api<{ handoffs: Handoff[] }>('/handoffs?status=waiting').catch(() => ({
          handoffs: [] as Handoff[],
        })),
      ]);
      latest.current = w;
      setState(s);
      setWorkspace(w);
      setPendingApprovals(approvals.approvals ?? []);
      setWaitingHandoffs(handoffs.handoffs ?? []);
      setNeedsAuth(false);
      setSelectedDot((previous) => previous || w.dots[0]?.id || '');
      setNotices((current) => applyRefreshResult(current, { ok: true }));
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setNeedsAuth(true);
      setNotices((current) =>
        applyRefreshResult(
          current,
          describeFailure(e, 'Could not connect to the server.'),
        ),
      );
    }
  }, []);
  // Live events refetch at once; polling stays as a fallback (15 s, or 3 s while the feed is down).
  useLiveRefresh(refresh);
  const dotLive = useDotLive();
  const { inbox, refresh: refreshInbox } = useInbox();
  const needsYou =
    inbox?.counts.needsYou ?? pendingApprovals.length + waitingHandoffs.length;
  useNeedsYouTitle(needsYou);
  useTimeZone(state?.settings);
  useDesktopNotifications(inbox, {
    openThreadId: view === 'chat' ? selectedThread : undefined,
    inboxOpen: view === 'inbox',
    dotName: (id) => workspace?.dots.find((item) => item.id === id)?.name,
  });
  useEffect(() => {
    setCapture(undefined);
    // A file belongs to the chat it was opened from.
    setChatItem(undefined);
    setSide((current) => (current === 'item' ? undefined : current));
    if (!selectedThread) return;
    let active = true;
    const load = () =>
      void api<Result | null>(`/conversations/${selectedThread}/capture`)
        .then((result) => {
          if (!active) return;
          setCapture(result ?? undefined);
          setNotices((current) => applyCaptureResult(current, { ok: true }));
        })
        .catch((e) => {
          if (!active) return;
          const failure = describeFailure(
            e,
            'Could not connect to the server.',
          );
          // The chat was deleted in another window, or with its Dot.
          if (isGone(failure))
            return setSelectedThread((id) =>
              id === selectedThread ? undefined : id,
            );
          setNotices((current) => applyCaptureResult(current, failure));
        });
    load();
    const timer = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selectedThread]);
  const mutate = async (path: string, method: string, body?: unknown) => {
    try {
      await api(path, method, body);
      // Not before: without its bar the page moves up, away from under a click that is on its way.
      setError('');
      await refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save.');
      return false;
    }
  };
  const dot =
    workspace?.dots.find((item) => item.id === selectedDot) ??
    workspace?.dots[0];
  const newChatFiles = useAttachments({ dotId: dot?.id });
  const thread = workspace?.conversations.find(
    (item) => item.id === selectedThread && item.dotId === dot?.id,
  );
  const configured = !!workspace && workspace.setup.missing.length === 0;
  const { unread, mark } = useUnread(
    savedWorkspace?.conversations,
    view === 'chat' ? selectedThread : undefined,
  );
  // Going through the new replies, until there are none or the owner stops.
  const [catching, setCatching] = useState(false);
  const upNext = nextUnread(
    workspace?.conversations ?? [],
    unread,
    selectedThread,
  );
  const [openTabs, closeTab] = useOpenTabs(thread?.id);
  const saveDot: SaveDot = (patch) => mutate(`/dots/${dot!.id}`, 'PUT', patch);
  const chooseDot = (next: Dot) => {
    setSelectedDot(next.id);
    const own = (workspace?.conversations ?? []).filter(
      (chat) => chat.dotId === next.id,
    );
    // A new reply first, wherever it is; then the chat used last.
    setSelectedThread(
      (nextUnread(own, unread, selectedThread) ?? latestChat(own, next.id))?.id,
    );
    setView('chat');
    setMobile(false);
  };
  // A new chat is only a fresh composer: the conversation is created, already
  // titled, when the first message is sent, so abandoned chats leave nothing behind.
  const startNewChat = (target: Dot = dot!, text = '') => {
    if (!configured) return;
    setSelectedDot(target.id);
    setSelectedThread(undefined);
    // Text typed for a new chat and not sent yet is still there; a prompt replaces it.
    if (text) setPrompt(text);
    setView('chat');
    setMobile(false);
    requestAnimationFrame(() => composer.current?.focus());
  };
  // Goes on with a chat in a new one that starts with everything said so far.
  const copyChat = async (id: string) => {
    setError('');
    try {
      const next = await api<Conversation>(
        `/conversations/${id}/branch`,
        'POST',
        { whole: true },
      );
      await refresh();
      setSelectedThread(next.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not copy the chat.');
    }
  };
  /** With Alt, by the key's place on the keyboard. */
  const shortcuts = useRef<Record<string, (() => void) | undefined>>({});
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const run = shortcuts.current[altShortcut(event) ?? ''];
      if (!run) return;
      event.preventDefault();
      run();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, []);
  const togglePause = (target: Dot) =>
    void mutate(`/dots/${target.id}/pause`, 'POST', {
      paused: !target.paused,
    });
  const selectThread = (id: string) => {
    const conversation = workspace?.conversations.find(
      (item) => item.id === id,
    );
    if (conversation) setSelectedDot(conversation.dotId);
    setSelectedThread(id);
    setView('chat');
    setMobile(false);
  };
  const catchUp = () => {
    if (!upNext) return;
    setCatching(true);
    selectThread(upNext.id);
  };
  shortcuts.current = {
    KeyN: () => {
      if (dot && !dialog) startNewChat();
    },
    KeyU: () => {
      if (!dialog) catchUp();
    },
  };
  const openComputer = (dotId = dot!.id, threadId = thread?.id) => {
    setSelectedDot(dotId);
    setSelectedThread(threadId);
    setStartComputer(dotId);
    setView('computer');
    // A teammate's chat made a moment ago is not in this render's workspace yet.
    if (!workspace?.conversations.some((item) => item.id === threadId))
      void refresh();
  };
  const teams = useTeamsHost({
    dots: workspace?.dots ?? [],
    view,
    teamId,
    onOpenThread: (id, dotId) => {
      // A team chat made a moment ago is not in this render's workspace yet: name its host.
      if (dotId) setSelectedDot(dotId);
      selectThread(id);
    },
    onRefresh: refresh,
    onError: setError,
  });
  const renameThread = async (id: string, title: string) => {
    setError('');
    try {
      await api(`/conversations/${id}`, 'PATCH', { title });
      await refresh();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename the chat.');
      return false;
    }
  };
  const deleteThreads = async (ids: string[]) => {
    setError('');
    let ok = true;
    for (const id of ids) {
      try {
        await api(`/conversations/${id}`, 'DELETE');
        forgetPrompt(id);
        forgetChat(id);
        if (id === selectedThread) setSelectedThread(undefined);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not delete the chat.');
        ok = false;
        break;
      }
    }
    await refresh();
    return ok;
  };
  const exportThread = async (id: string, action: ExportAction) => {
    setError('');
    try {
      await exportConversation(id, action);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export the chat.');
      return false;
    }
  };
  const decideApproval = async (
    id: string,
    decision: 'approve' | 'deny',
    note?: string,
    leaveOut?: readonly string[],
  ) => {
    try {
      await api(
        `/approvals/${id}`,
        'POST',
        answerBody(decision, note, leaveOut),
      );
    } finally {
      await refresh();
    }
  };
  const dismissHandoff = async (id: string) => {
    setError('');
    try {
      await api(`/handoffs/${id}/dismiss`, 'POST', {});
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not dismiss.');
    }
    await refresh();
  };
  const newConversation = async (
    text: string,
    target = dot,
    files = newChatFiles.files,
  ) => {
    if (!target || !dot || !configured || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await api<Conversation>('/conversations', 'POST', {
        dotId: target.id,
        ...(text.trim() ? { title: deriveTitle(text) } : {}),
      });
      // The files go to the new chat's message box, and are sent from there with the text.
      keepFiles(next.id, files);
      await refresh();
      setSelectedDot(target.id);
      setSelectedThread(next.id);
      setPendingPrompts((current) => new Map(current).set(next.id, text));
      // What waits in the other message box is not part of a chat started elsewhere.
      if (files === newChatFiles.files) {
        setPrompt('');
        newChatFiles.set([]);
      }
      setView('chat');
      setMobile(false);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not create the conversation.',
      );
    } finally {
      setBusy(false);
    }
  };
  if (needsAuth)
    return (
      <main className="unlock">
        <Mascot hero />
        <h1>Your own little corner.</h1>
        <p>Enter the owner access token of this server.</p>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setToken(auth);
            try {
              await api('/state');
              setError('');
              await refresh();
            } catch (err) {
              setError(
                err instanceof Error
                  ? err.message
                  : 'Access token was not accepted.',
              );
            }
          }}
        >
          <input
            type="password"
            aria-label="Owner access token"
            autoComplete="current-password"
            value={auth}
            onChange={(e) => setAuth(e.target.value)}
            required
          />
          <button className="primary">Unlock FullDots</button>
        </form>
        {error && (
          <p className="chat-error" role="alert">
            {error}
          </p>
        )}
        <p className="muted">The token stays in this tab’s session storage.</p>
      </main>
    );
  if (!state || !workspace || !dot)
    return (
      <main className="unlock is-loading">
        <Loader />
        {error && (
          <>
            <p className="chat-error">{error}</p>
            <button onClick={() => void refresh()}>Retry</button>
          </>
        )}
      </main>
    );
  const schedulesOf = (threadId: string): ChatSchedules => ({
    tasks: state.tasks.filter((task) => task.threadId === threadId),
    turnOn: async ({ kind, prompt, clock, intervalSeconds }) => {
      await api('/tasks', 'POST', {
        kind,
        prompt,
        threadId,
        ...(clock ? { clock } : { intervalSeconds }),
      });
      await refresh();
    },
    change: (proposal) => setDialog({ type: 'schedule', threadId, proposal }),
  });
  const content = (
    <div className={`app template-app ${navCollapsed ? 'nav-collapsed' : ''}`}>
      <button
        className="mobile-menu icon-button"
        aria-label="Open navigation"
        aria-expanded={mobile}
        aria-controls="workspace-sidebar"
        ref={menuButton}
        onClick={() => setMobile(true)}
      >
        <Menu size={21} />
      </button>
      {mobile && (
        <button
          className="nav-scrim"
          aria-label="Close navigation"
          tabIndex={-1}
          onClick={dismissMobile}
        />
      )}
      <Sidebar
        workspace={workspace}
        dot={dot}
        view={view}
        selectedThread={selectedThread}
        taskCount={state.tasks.length}
        routines={liveRoutines(state.tasks)}
        memoryCount={state.memories.length}
        approvalCount={needsYou}
        configured={configured}
        collapsed={navCollapsed}
        onToggleCollapsed={toggleCollapsed}
        mobileOpen={mobile}
        onDismissMobile={dismissMobile}
        onHome={() => {
          setView('chat');
          setSelectedThread(undefined);
          setMobile(false);
        }}
        onNewChat={startNewChat}
        onChooseDot={chooseDot}
        onTogglePause={togglePause}
        onSelectThread={selectThread}
        onRenameThread={renameThread}
        onDeleteThreads={deleteThreads}
        onExportThread={exportThread}
        onSlot={onSlot}
        onView={(next) => {
          setView(next);
          setMobile(false);
        }}
        onDialog={(next) => {
          setDialog(next);
          setMobile(false);
        }}
        onOpenPalette={palette.show}
        unread={unread}
        onMark={mark}
        onCatchUp={catchUp}
        onDotInfo={() => {
          setSide('dot');
          setMobile(false);
        }}
        dotLive={dotLive}
        teams={teams.sidebar}
      />
      <div className="workspace" inert={mobile}>
        <header className="topbar">
          <div className="top-history">
            <HistoryButtons />
            {navCollapsed && (
              <button
                type="button"
                className="icon-button top-expand"
                aria-label="Show the sidebar"
                title="Show the sidebar"
                onClick={toggleCollapsed}
              >
                <PanelLeftOpen size={16} aria-hidden />
              </button>
            )}
          </div>
          {view === 'chat' ? (
            <ChatTabs
              dot={dot}
              live={dotLive.get(dot.id)}
              chats={workspace.conversations}
              selectedId={thread?.id}
              openIds={openTabs}
              unread={unread}
              infoOpen={side === 'dot'}
              configured={configured}
              onInfo={() => setSide(side === 'dot' ? undefined : 'dot')}
              onSelect={selectThread}
              onClose={(id, next) => {
                closeTab(id);
                if (id === thread?.id) setSelectedThread(next);
              }}
              onSources={
                capture &&
                (() => {
                  setChatItem(undefined);
                  setSide('item');
                })
              }
              onNewChat={() => startNewChat()}
              onCopy={(id) => void copyChat(id)}
              onSearch={() => palette.show()}
            />
          ) : (
            <div className="breadcrumbs">
              <span>
                {view === 'space'
                  ? workspace.spaces.find((space) => space.id === spaceId)?.name
                  : view === 'computer'
                    ? dot.name
                    : 'FullDots'}
              </span>
              <span>/</span>
              <strong>{VIEW_TITLES[view]}</strong>
            </div>
          )}
          <div className="top-actions">
            <span className="mode-badge">
              {configured ? 'SELF-HOSTED' : 'SETUP REQUIRED'}
            </span>
            <button
              className="pause-button"
              aria-label={
                state.settings.paused ? 'Resume all Dots' : 'Pause all Dots'
              }
              title={
                state.settings.paused ? 'Resume all Dots' : 'Pause all Dots'
              }
              onClick={() =>
                void mutate('/settings', 'PATCH', {
                  paused: !state.settings.paused,
                })
              }
            >
              {state.settings.paused ? <Play size={14} /> : <Pause size={14} />}
              <span>{state.settings.paused ? 'Resume' : 'Pause'}</span>
            </button>
            {view === 'chat' && configured && !dot.agentEndpoint && (
              <div className="top-model">
                <DotModel
                  key={dot.id}
                  dot={dot}
                  defaultLabel={workspace.setup.defaultModel ?? null}
                  short
                  onSave={saveDot}
                />
              </div>
            )}
            <button
              className={`pause-button computer-toggle ${view === 'computer' ? 'on' : ''}`}
              aria-label="Computer"
              aria-pressed={view === 'computer'}
              title={
                view === 'computer'
                  ? 'Back to the chat'
                  : `Open ${dot.name}’s computer`
              }
              onClick={() =>
                view === 'computer' ? setView('chat') : openComputer()
              }
            >
              <Monitor size={15} aria-hidden />
              <span>Computer</span>
            </button>
          </div>
        </header>
        {error && (
          <div className="error-banner" role="alert">
            <span>{error}</span>
            <button
              className="icon-button"
              aria-label="Dismiss error"
              onClick={() => setNotices((current) => dismissNotice(current))}
            >
              <X size={16} />
            </button>
          </div>
        )}
        {justDeleted && (
          <JustDeleted
            key={justDeleted.at}
            dot={justDeleted.dot}
            there={workspace.dots.some(({ id }) => id === justDeleted.dot.id)}
            onRestored={() => void refresh()}
            onClose={() =>
              setJustDeleted((now) => (now === justDeleted ? undefined : now))
            }
          />
        )}
        {state.settings.paused && (
          <div className="notice">
            All Dots are paused. Active compute stops and scheduled tasks wait.
          </div>
        )}
        {/* A chat stays connected behind the other pages: its reply goes on being written. */}
        <div
          className={`chat-workspace ${side ? 'split' : ''}`}
          hidden={view !== 'chat'}
        >
          <ShownContext.Provider value={view === 'chat'}>
            <div className="chat-column">
              {catching && (
                <CatchUp
                  {...(upNext ? { next: upNext } : {})}
                  left={unread.size}
                  dot={
                    workspace.dots.find((item) => item.id === upNext?.dotId) ??
                    dot
                  }
                  onNext={catchUp}
                  onEnd={() => setCatching(false)}
                />
              )}
              {thread && configured ? (
                <ConnectorsContext.Provider
                  value={{
                    dotId: dot.id,
                    threadId: thread.id,
                    chooseTools: () =>
                      setDialog({
                        type: 'dot',
                        dot,
                        spaceId: dot.spaceId,
                        section: 'connectors',
                      }),
                  }}
                >
                  <SchedulesContext.Provider value={schedulesOf(thread.id)}>
                    <Chat
                      key={thread.id}
                      thread={thread}
                      dot={dot}
                      dots={workspace.dots}
                      initialPrompt={pendingPrompts.get(thread.id)}
                      onConsumed={() => forgetPrompt(thread.id)}
                      voiceReady={workspace.setup.voice}
                      calls={workspace.calls.filter(
                        (call) => call.threadId === thread.id,
                      )}
                      paused={state.settings.paused || !!dot.paused}
                      onSaved={refresh}
                      onComputer={openComputer}
                      onOpenItem={(item) => {
                        setChatItem(item);
                        setSide('item');
                      }}
                      openerOf={({ is, id }) => {
                        if (is === 'team')
                          return teams.teams.some((team) => team.id === id)
                            ? () => teams.open(id)
                            : undefined;
                        const made = workspace.dots.find(
                          (item) => item.id === id,
                        );
                        return made && (() => chooseDot(made));
                      }}
                      onOpenThread={(id) =>
                        void refresh().then(() => selectThread(id))
                      }
                      onShow={() => setView('chat')}
                      onDeleteDot={() => setDialog({ type: 'delete-dot', dot })}
                      onSchedule={() =>
                        setDialog({ type: 'schedule', threadId: thread.id })
                      }
                      onTrigger={() =>
                        setTriggerFor({
                          threadId: thread.id,
                          dotId: thread.dotId,
                        })
                      }
                    />
                  </SchedulesContext.Provider>
                </ConnectorsContext.Provider>
              ) : !configured ? (
                <div className="new-conversation">
                  {view === 'chat' && (
                    <ConnectStart
                      dot={dot}
                      onReady={refresh}
                      onSettings={() =>
                        setDialog({ type: 'settings', tab: 'models' })
                      }
                    />
                  )}
                </div>
              ) : (
                <div className="new-conversation">
                  <ChatWelcome dotName={dot.name} />
                  <Composer
                    mode="new"
                    textareaRef={composer}
                    label="Start a conversation"
                    placeholder={`Message ${dot.name}…`}
                    value={prompt}
                    onChange={setPrompt}
                    onSubmit={(text) => void newConversation(text)}
                    attachments={newChatFiles}
                    canSubmit={!busy}
                    submitLabel="Start conversation"
                    note="Text and calls, one continuing conversation"
                  />
                </div>
              )}
            </div>
            {side === 'item' && view === 'chat' && (
              <ResultPane
                item={chatItem}
                latest={capture}
                onClose={() => setSide(undefined)}
              />
            )}
            {side === 'dot' && view === 'chat' && (
              <DotPanel
                key={dot.id}
                dot={dot}
                dots={workspace.dots}
                live={dotLive.get(dot.id)}
                tasks={state.tasks.filter((task) =>
                  workspace.conversations.some(
                    (chat) =>
                      chat.id === task.threadId && chat.dotId === dot.id,
                  ),
                )}
                defaultModel={workspace.setup.defaultModel ?? null}
                onSave={saveDot}
                onClose={() => setSide(undefined)}
                onNewChat={() => startNewChat()}
                onTogglePause={() => togglePause(dot)}
                onComputer={() => openComputer()}
                onEdit={(section) =>
                  setDialog({
                    type: 'dot',
                    dot,
                    spaceId: dot.spaceId,
                    ...(section ? { section } : {}),
                  })
                }
                onFlows={() => setView('tasks')}
                onUsage={() => setView('usage')}
              />
            )}
          </ShownContext.Provider>
        </div>
        <PageView shown={view === 'threads'}>
          <ThreadsPage
            dots={workspace.dots}
            dot={dot}
            chats={workspace.conversations}
            waiting={waitingThreads(inbox)}
            unread={unread}
            configured={configured}
            onOpen={selectThread}
            onMark={mark}
            onCatchUp={catchUp}
            onStart={(target, text) => newConversation(text, target, [])}
          />
        </PageView>
        <PageView shown={view === 'schedule'}>
          <SchedulePage
            state={state}
            workspace={workspace}
            {...(inbox ? { reminders: inbox.reminders } : {})}
            mutate={mutate}
            onOpenThread={selectThread}
            onOpenInbox={() => setView('inbox')}
            onFlows={() => setView('tasks')}
          />
        </PageView>
        <PageView shown={view === 'inbox'}>
          <InboxPage
            inbox={inbox}
            focus={inboxFocus}
            dots={workspace.dots}
            conversations={workspace.conversations}
            onRefresh={refreshInbox}
            onDecide={decideApproval}
            onOpenThread={selectThread}
            onOpenComputer={(handoff) => {
              openComputer(handoff.dotId, handoff.threadId);
            }}
            onDismissHandoff={dismissHandoff}
          />
        </PageView>
        <PageView shown={view === 'mission'}>
          <MissionPage
            onOpenThread={selectThread}
            onNewChat={(id) => {
              const target = workspace.dots.find((item) => item.id === id);
              if (target) startNewChat(target);
            }}
            onOpenInbox={() => setView('inbox')}
          />
        </PageView>
        <PageView shown={view === 'tasks'} slot={slots.tasks}>
          <FlowsPage
            focus={flowFocus}
            state={state}
            workspace={workspace}
            approvals={pendingApprovals}
            handoffs={waitingHandoffs}
            version={automations}
            mutate={mutate}
            onRefresh={refresh}
            onOpenThread={selectThread}
            onOpenInbox={() => setView('inbox')}
            onSchedule={(threadId) => setDialog({ type: 'schedule', threadId })}
            onTrigger={(threadId, dotId) => setTriggerFor({ threadId, dotId })}
          />
        </PageView>
        {slots.library && (view === 'library' || view === 'space') && (
          <PageView shown slot={slots.library}>
            <LibraryColumn
              workspace={workspace}
              {...(view === 'space' ? { spaceId, pageId, fileId } : {})}
              onAll={() => setView('library')}
              onOpenPage={openPage}
              onOpenFile={openFile}
              onNewSpace={() => setDialog({ type: 'space' })}
            />
          </PageView>
        )}
        <PageView shown={view === 'library'}>
          <LibraryPage
            workspace={workspace}
            onOpenPage={openPage}
            onOpenFile={openFile}
            onNewSpace={() => setDialog({ type: 'space' })}
          />
        </PageView>
        {view === 'space' && (
          <PageView shown>
            <SpaceWorkspace
              key={spaceId}
              space={
                workspace.spaces.find((s) => s.id === spaceId) ??
                workspace.spaces[0]
              }
              pageId={pageId}
              fileId={fileId}
              workspace={workspace}
              paused={state.settings.paused}
              onPage={(id) => openPage(spaceId, id)}
              onFile={(id) => openFile(spaceId, id)}
              onSettings={() => setDialog({ type: 'settings' })}
              onCreateDot={() => setDialog({ type: 'dot', spaceId })}
              onDirty={setDirtyPage}
              onRefresh={refresh}
              onSchedule={(threadId) =>
                setDialog({ type: 'schedule', threadId })
              }
              onThread={(id) => {
                const target = workspace.conversations.find((t) => t.id === id);
                if (target) {
                  setView('chat');
                  setSelectedDot(target.dotId);
                  setSelectedThread(id);
                }
              }}
            />
          </PageView>
        )}
        <PageView shown={view === 'usage'} slot={slots.usage}>
          <UsagePage dots={workspace.dots} />
        </PageView>
        {(['store', 'settings'] as const).map((id) => (
          <PageView key={id} shown={view === id} slot={slots[id]}>
            <WorkspaceDialog
              dialog={id === 'store' ? store : settings}
              onDialog={setDialog}
              state={state}
              workspace={workspace}
              onClose={() => setView('chat')}
              mutate={mutate}
              problem={notices.action}
              teams={teams.teams}
              onTeam={(team) => void refresh().then(() => teams.open(team.id))}
              onDot={(made) => void refresh().then(() => chooseDot(made))}
            />
          </PageView>
        ))}
        {view === 'team' && <PageView shown>{teams.page}</PageView>}
        <PageView shown={view === 'memories'}>
          <main className="main-content">
            <header className="page-top">
              <div>
                <h1>Memories</h1>
                <p>Preferences you choose to share with your Dots.</p>
              </div>
              <button
                className="primary"
                onClick={() => setDialog({ type: 'memory' })}
              >
                <Plus size={15} />
                Add memory
              </button>
            </header>
            <div className="memory-grid">
              {state.memories.map((memory) => (
                <article className="memory-card" key={memory.id}>
                  <BookOpen size={18} />
                  <p>{memory.text}</p>
                  <div>
                    <small>
                      {state.settings.memoryAllowed
                        ? 'Available to permitted Dots'
                        : 'Memory use disabled'}
                    </small>
                    <button
                      className="icon-button"
                      aria-label="Edit memory"
                      onClick={() => setDialog({ type: 'memory', memory })}
                    >
                      <MoreHorizontal size={17} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label="Delete memory"
                      onClick={() =>
                        void mutate(`/memories/${memory.id}`, 'DELETE', {})
                      }
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
            {!state.memories.length && (
              <div className="large-empty">
                <Mascot hero />
                <h2>A little context goes a long way.</h2>
                <p>
                  Add a preference like “Keep my research briefs short.” You can
                  change or remove it anytime.
                </p>
              </div>
            )}
          </main>
        </PageView>
        {/* Not a PageView: the live screen stops as soon as the page is left. */}
        {view === 'computer' && (
          <main className="page-view computer-page">
            <ComputerPanel
              key={dot.id}
              dot={dot}
              dots={workspace.dots}
              onSelectDot={(id) => {
                setSelectedDot(id);
                setSelectedThread(latestChat(workspace.conversations, id)?.id);
              }}
              threadId={thread?.id}
              autoStart={startComputer === dot.id}
            />
          </main>
        )}
      </div>
      {dialog?.type === 'delete-dot' && (
        <DeleteDot
          dot={dialog.dot}
          onDeleted={() => {
            // Its chat would be looked for once more before the list is new.
            if (dialog.dot.id === dot.id) setSelectedThread(undefined);
            setJustDeleted({ dot: dialog.dot, at: Date.now() });
            void refresh();
          }}
          onClose={() => setDialog(undefined)}
        />
      )}
      {dialog && dialog.type !== 'delete-dot' && (
        <WorkspaceDialog
          key={dialog.type}
          dialog={dialog}
          onDialog={setDialog}
          state={state}
          workspace={workspace}
          onClose={() => setDialog(undefined)}
          mutate={mutate}
          problem={notices.action}
          onDot={(made) => void refresh().then(() => chooseDot(made))}
        />
      )}
      {teams.dialog}
      {triggerFor && (
        <TriggerDialog
          threadId={triggerFor.threadId}
          dotId={triggerFor.dotId}
          onClose={() => setTriggerFor(undefined)}
          onCreated={() => setAutomations((value) => value + 1)}
        />
      )}
      <PaletteHost
        palette={palette}
        workspace={workspace}
        dot={dot}
        configured={configured}
        view={view}
        selectedThread={selectedThread}
        spaceId={spaceId}
        pageId={pageId}
        onSelectThread={selectThread}
        onOpenPage={openPage}
        onChooseDot={chooseDot}
        onNewChat={startNewChat}
        onTogglePause={togglePause}
        onView={(next) => {
          setView(next);
          setMobile(false);
        }}
        onDialog={setDialog}
        onError={setError}
        teams={teams.teams}
        onOpenTeam={teams.open}
        onTeamChat={(id) => void teams.startChat({ id })}
        onCreateTeam={() => teams.create()}
      />
    </div>
  );
  return (
    <ConnectingContext.Provider value={connecting}>
      {configured ? (
        <CopilotKitProvider
          runtimeUrl="/api/copilotkit"
          headers={authHeaders()}
          enableInspector={false}
        >
          {content}
        </CopilotKitProvider>
      ) : (
        content
      )}
    </ConnectingContext.Provider>
  );
}
