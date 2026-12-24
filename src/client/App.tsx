import { parseAppHash } from './app-hash';
import { openPageLink } from './page-navigation';
import { fileHash } from './space-files-api';
import type { PaneItem } from './chat-turns';
import { SpaceWorkspace } from './SpaceWorkspace';
import { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { CopilotKitProvider } from '@copilotkit/react-core/v2';
import {
  BookOpen,
  Clock3,
  Menu,
  Monitor,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Approval,
  Conversation,
  Detail,
  Dot,
  Handoff,
  Result,
  State,
  WorkspaceState,
} from '../shared/types';
import { api, ApiError, authHeaders, setToken } from './api';
import { ChatWelcome } from './ChatWelcome';
import { Mascot } from './Mascot';
import {
  applyCaptureResult,
  applyRefreshResult,
  dismissNotice,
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
import { ResultPane } from './ResultPane';
import { TaskRow, taskWaits } from './TaskPresentation';
import { TaskActions } from './TaskActions';
import { ByHeartCard } from './by-heart/ByHeartCard';
import { RunCostCard } from './costs/RunCostCard';
import { isScheduleKind } from './schedule/kinds';
import { ScheduleEditor } from './schedule/ScheduleEditor';
import {
  SchedulesContext,
  type ChatSchedules,
} from './schedule/ScheduleProposalCard';
import { HoldOutgoing } from './signing/HoldOutgoing';
import { WorkspaceDialog, type Dialog } from './WorkspaceDialog';
import { TriggerDialog } from './TriggerDialog';
import { AutomationsPanel } from './AutomationsPanel';
import { Composer } from './composer/Composer';
import { useLiveRefresh } from './live-refresh';
import { forgetChat, keepFiles } from './chat-drafts';
import { useAttachments } from './attachments/useAttachments';

const COMPUTER_OPEN_KEY = 'fulldots.computer.open';
/** Wide enough for the sidebar, the chat and the computer panel side by side. */
const WIDE_QUERY = '(min-width: 1280px)';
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

export function App() {
  const [state, setState] = useState<State>();
  const [savedWorkspace, setWorkspace] = useState<WorkspaceState>();
  const [selectedDot, setSelectedDot] = useState('');
  const [selectedThread, setSelectedThread] = useState<string>();
  const [view, rawSetView] = useState<
    'chat' | 'tasks' | 'memories' | 'space' | 'inbox' | 'mission' | 'team'
  >('chat');
  const [teamId, setTeamId] = useState<string>();
  const [inboxFocus, setInboxFocus] = useState<InboxSection>();
  const dirtyPage = useRef(false);
  const [spaceId, setSpaceId] = useState('');
  const [pageId, setPageId] = useState<string>();
  const [fileId, setFileId] = useState<string>();
  const setDirtyPage = useCallback((value: boolean) => {
    dirtyPage.current = value;
  }, []);
  const setView = (next: typeof view) => {
    if (dirtyPage.current && !window.confirm('Leave your unsaved page draft?'))
      return;
    dirtyPage.current = false;
    setInboxFocus(undefined);
    if (next !== 'space')
      history.replaceState(null, '', location.pathname + location.search);
    rawSetView(next);
  };
  useEffect(() => {
    let acceptedHash = location.hash;
    const navigate = () => {
      const target = parseAppHash(location.hash);
      if (!target) return;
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
      if (target.view === 'space') {
        setSpaceId(target.spaceId);
        setPageId(target.pageId);
        setFileId(target.fileId);
        rawSetView('space');
      } else if (target.view === 'team') {
        // Like a page, a team page keeps its hash so a reload stays there.
        setTeamId(target.teamId);
        rawSetView('team');
      } else {
        // Notification links: show the view, then drop the hash so a later reload does not repeat it.
        if (target.view === 'thread') {
          setSelectedDot(target.dotId);
          setSelectedThread(target.threadId);
          setPane(true);
          rawSetView('chat');
        } else if (target.view === 'mission') rawSetView('mission');
        else {
          setInboxFocus(target.section);
          rawSetView('inbox');
        }
        history.replaceState(null, '', location.pathname + location.search);
        acceptedHash = '';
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
  const [dialog, setDialog] = useState<Dialog>();
  const [triggerFor, setTriggerFor] = useState<{
    threadId: string;
    dotId: string;
  }>();
  // Bumped after a trigger is created, so the activity view reloads its list.
  const [automations, setAutomations] = useState(0);
  const [mobile, setMobile] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(() =>
    // The slim rail of Dots until the owner opens the full sidebar; the choice is remembered.
    readFlag('fulldots.sidebar.collapsed', true),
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
  // The computer panel on the right: closed until the owner opens it or a Dot starts using its
  // computer, and remembered from then on. On narrower screens it would cover the chat.
  const [pane, setPane] = useState(
    () =>
      readFlag(COMPUTER_OPEN_KEY, false) &&
      typeof matchMedia === 'function' &&
      matchMedia(WIDE_QUERY).matches,
  );
  const showComputer = (open: boolean) => {
    setPane(open);
    writeFlag(COMPUTER_OPEN_KEY, open);
  };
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
  const [search, setSearch] = useState('');
  const palette = useCommandPalette();
  const [taskDetail, setTaskDetail] = useState<Detail>();
  /** The task whose schedule is being edited. */
  const [scheduleFor, setScheduleFor] = useState<string>();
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
          setNotices((current) =>
            applyCaptureResult(
              current,
              describeFailure(e, 'Could not connect to the server.'),
            ),
          );
        });
    load();
    const timer = setInterval(load, 3000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [selectedThread]);
  const mutate = async (path: string, method: string, body?: unknown) => {
    setError('');
    try {
      await api(path, method, body);
      await refresh();
      if (taskDetail)
        setTaskDetail(await api<Detail>(`/tasks/${taskDetail.task.id}`));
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
  const chooseDot = (next: Dot) => {
    setSelectedDot(next.id);
    setSelectedThread(latestChat(workspace?.conversations ?? [], next.id)?.id);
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
  ) => {
    try {
      await api(`/approvals/${id}`, 'POST', {
        decision,
        ...(note ? { note } : {}),
      });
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
  const newConversation = async (text: string) => {
    if (!dot || !configured || busy) return;
    setBusy(true);
    setError('');
    try {
      const next = await api<Conversation>('/conversations', 'POST', {
        dotId: dot.id,
        ...(text.trim() ? { title: deriveTitle(text) } : {}),
      });
      // The files go to the new chat's message box, and are sent from there with the text.
      keepFiles(next.id, newChatFiles.files);
      await refresh();
      setSelectedThread(next.id);
      setPendingPrompts((current) => new Map(current).set(next.id, text));
      setPrompt('');
      newChatFiles.set([]);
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
        <p>
          Enter the owner access token configured on this template’s server.
        </p>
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
      <main className="unlock">
        <Mascot hero state="working" />
        <h1>Finding your dots…</h1>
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
        spaceId={spaceId}
        pageId={pageId}
        fileId={fileId}
        taskCount={state.tasks.length}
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
        onOpenPage={openPage}
        onOpenFile={openFile}
        onView={(next) => {
          setView(next);
          setMobile(false);
        }}
        onDialog={(next) => {
          setDialog(next);
          setMobile(false);
        }}
        onOpenPalette={palette.show}
        dotLive={dotLive}
        teams={teams.sidebar}
      />
      <div className="workspace" inert={mobile}>
        <header className="topbar">
          <div className="breadcrumbs">
            <span>
              {view === 'space'
                ? workspace.spaces.find((space) => space.id === spaceId)?.name
                : view === 'chat'
                  ? dot.name
                  : 'Dots'}
            </span>
            <span>/</span>
            <strong>
              {view === 'chat'
                ? (thread?.title ?? 'New chat')
                : view === 'tasks'
                  ? 'Activity'
                  : view === 'space'
                    ? 'Pages'
                    : view === 'inbox'
                      ? 'Inbox'
                      : view === 'mission'
                        ? 'Mission control'
                        : view === 'team'
                          ? 'Team'
                          : 'Memories'}
            </strong>
          </div>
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
            <button
              className={`pause-button computer-toggle ${pane ? 'on' : ''}`}
              aria-label="Computer"
              aria-expanded={pane}
              title={
                pane ? 'Hide the computer panel' : 'Show the computer panel'
              }
              onClick={() => showComputer(!pane)}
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
        {state.settings.paused && (
          <div className="notice">
            All Dots are paused. Active compute stops and scheduled tasks wait.
          </div>
        )}
        {view === 'space' ? (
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
            onSchedule={(threadId) => setDialog({ type: 'schedule', threadId })}
            onThread={(id) => {
              const target = workspace.conversations.find((t) => t.id === id);
              if (target) {
                setView('chat');
                setSelectedDot(target.dotId);
                setSelectedThread(id);
              }
            }}
          />
        ) : view === 'chat' ? (
          <div className={`chat-workspace ${pane ? 'split' : ''}`}>
            <div className="chat-column">
              {thread && configured ? (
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
                    onComputer={() => setPane(true)}
                    onOpenItem={(item) => {
                      setChatItem(item);
                      setPane(true);
                    }}
                    onOpenThread={(id) =>
                      void refresh().then(() => selectThread(id))
                    }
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
              ) : (
                <div className="new-conversation">
                  <ChatWelcome
                    dotName={dot.name}
                    configured={configured}
                    onSettings={() =>
                      setDialog({ type: 'settings', tab: 'models' })
                    }
                  />
                  <Composer
                    mode="new"
                    textareaRef={composer}
                    label="Start a conversation"
                    placeholder={
                      configured
                        ? `Message ${dot.name}…`
                        : 'Your first conversation starts after setup.'
                    }
                    value={prompt}
                    onChange={setPrompt}
                    onSubmit={(text) => void newConversation(text)}
                    attachments={newChatFiles}
                    canSubmit={configured && !busy}
                    disabled={!configured}
                    submitLabel="Start conversation"
                    note="Text and calls, one continuing conversation"
                  />
                </div>
              )}
            </div>
            {pane && (
              <ResultPane
                key={dot.id}
                dots={workspace.dots}
                defaultDotId={dot.id}
                threadId={thread?.id}
                item={chatItem}
                latest={capture}
                dotState="idle"
                onClose={() => showComputer(false)}
              />
            )}
          </div>
        ) : view === 'team' ? (
          teams.page
        ) : view === 'inbox' ? (
          <InboxPage
            inbox={inbox}
            focus={inboxFocus}
            dots={workspace.dots}
            conversations={workspace.conversations}
            onRefresh={refreshInbox}
            onDecide={decideApproval}
            onOpenThread={selectThread}
            onOpenComputer={(handoff) => {
              selectThread(handoff.threadId);
              setSelectedDot(handoff.dotId);
              setPane(true);
            }}
            onDismissHandoff={dismissHandoff}
          />
        ) : view === 'mission' ? (
          <MissionPage
            onOpenThread={selectThread}
            onNewChat={(id) => {
              const target = workspace.dots.find((item) => item.id === id);
              if (target) startNewChat(target);
            }}
            onOpenInbox={() => setView('inbox')}
          />
        ) : (
          <main className="main-content">
            <div className="page-heading">
              <div>
                <span className="eyebrow">YOUR WORKSPACE</span>
                <h1>
                  {view === 'memories'
                    ? 'Memories'
                    : 'A little follow-through.'}
                </h1>
                <p>
                  {view === 'memories'
                    ? 'Preferences you choose to share with your Dots.'
                    : 'Scheduled turns run on the server in their original conversation.'}
                </p>
              </div>
              {view === 'memories' && (
                <button
                  className="primary"
                  onClick={() => setDialog({ type: 'memory' })}
                >
                  <Plus size={15} />
                  Add memory
                </button>
              )}
            </div>
            {view === 'memories' ? (
              <>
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
                      Add a preference like “Keep my research briefs short.” You
                      can change or remove it anytime.
                    </p>
                  </div>
                )}
              </>
            ) : (
              <>
                <AutomationsPanel
                  dots={workspace.dots}
                  conversations={workspace.conversations}
                  version={automations}
                  onOpenThread={(id) => {
                    const target = workspace.conversations.find(
                      (t) => t.id === id,
                    );
                    if (target) {
                      setView('chat');
                      setSelectedDot(target.dotId);
                      setSelectedThread(id);
                    }
                  }}
                />
                <label className="search-box">
                  <Search size={16} />
                  <input
                    aria-label="Search tasks"
                    placeholder="Find a task…"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </label>
                <div className="task-list">
                  {state.tasks
                    .filter((task) =>
                      task.prompt.toLowerCase().includes(search.toLowerCase()),
                    )
                    .map((task) => (
                      <TaskRow
                        key={task.id}
                        task={task}
                        waits={taskWaits(
                          task,
                          pendingApprovals,
                          waitingHandoffs,
                        )}
                        onWaitingClick={() => setView('inbox')}
                        onClick={() =>
                          void api<Detail>(`/tasks/${task.id}`)
                            .then(setTaskDetail)
                            .catch((e) => setError(e.message))
                        }
                      />
                    ))}
                </div>
                {!state.tasks.length && (
                  <div className="large-empty">
                    <Clock3 size={32} />
                    <h2>Let a thought come back around.</h2>
                    <p>
                      Open a conversation and use the clock button to schedule a
                      server-side task.
                    </p>
                  </div>
                )}
                {taskDetail && (
                  <section className="task-detail-card">
                    <h2>{taskDetail.task.prompt}</h2>
                    <TaskActions
                      task={taskDetail.task}
                      busy={busy}
                      settings={state.settings}
                      onAction={(action) =>
                        void mutate(
                          `/tasks/${taskDetail.task.id}/actions`,
                          'POST',
                          { action },
                        )
                      }
                      onSchedule={() =>
                        setScheduleFor((current) =>
                          current === taskDetail.task.id
                            ? undefined
                            : taskDetail.task.id,
                        )
                      }
                    />
                    {scheduleFor === taskDetail.task.id && (
                      <ScheduleEditor
                        key={taskDetail.task.id}
                        task={taskDetail.task}
                        onSave={(schedule) =>
                          mutate(
                            `/tasks/${taskDetail.task.id}/schedule`,
                            'PUT',
                            schedule,
                          )
                        }
                        onClose={() => setScheduleFor(undefined)}
                      />
                    )}
                    {isScheduleKind(taskDetail.task.kind) &&
                      taskDetail.task.kind !== 'check' && (
                        <HoldOutgoing
                          checked={taskDetail.task.holdOutgoing}
                          disabled={busy}
                          onChange={(hold) =>
                            void mutate(
                              `/tasks/${taskDetail.task.id}/hold-outgoing`,
                              'PUT',
                              { hold },
                            )
                          }
                        />
                      )}
                    {taskDetail.task.error && (
                      <p className="chat-error">{taskDetail.task.error}</p>
                    )}
                    {isScheduleKind(taskDetail.task.kind) && (
                      <RunCostCard
                        key={`cost-${taskDetail.task.id}`}
                        taskId={taskDetail.task.id}
                        runCount={taskDetail.task.runCount}
                      />
                    )}
                    {['repeat', 'check'].includes(taskDetail.task.kind) && (
                      <ByHeartCard
                        key={taskDetail.task.id}
                        taskId={taskDetail.task.id}
                        runCount={taskDetail.task.runCount}
                      />
                    )}
                    {taskDetail.events.slice(-6).map((event) => (
                      <p className="muted" key={event.id}>
                        {event.text}
                      </p>
                    ))}
                    <small>{taskDetail.runs.length} saved runs</small>
                  </section>
                )}
              </>
            )}
          </main>
        )}
        {pane && view !== 'chat' && (
          <div className="computer-overlay">
            <ResultPane
              key={view === 'space' ? spaceId : dot.id}
              dots={workspace.dots}
              defaultDotId={
                view === 'space'
                  ? (workspace.dots.find((candidate) =>
                      candidate.spaceIds.includes(spaceId),
                    )?.id ?? dot.id)
                  : dot.id
              }
              dotState="idle"
              onClose={() => showComputer(false)}
            />
          </div>
        )}
      </div>
      {dialog && (
        <WorkspaceDialog
          key={dialog.type}
          dialog={dialog}
          onDialog={setDialog}
          state={state}
          workspace={workspace}
          onClose={() => setDialog(undefined)}
          mutate={mutate}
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
  return configured ? (
    <CopilotKitProvider
      runtimeUrl="/api/copilotkit"
      headers={authHeaders()}
      enableInspector={false}
    >
      {content}
    </CopilotKitProvider>
  ) : (
    content
  );
}
