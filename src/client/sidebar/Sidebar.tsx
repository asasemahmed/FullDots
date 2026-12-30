import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import {
  Blocks,
  Bug,
  BookOpen,
  CalendarDays,
  ChartNoAxesColumn,
  CheckCheck,
  CircleHelp,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Eye,
  EyeOff,
  FastForward,
  Gift,
  Inbox,
  Info,
  LayoutGrid,
  LibraryBig,
  MailOpen,
  MessageCircle,
  MessagesSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Pencil,
  Pin,
  PinOff,
  Play,
  Plus,
  Search,
  Settings2,
  SquarePen,
  Trash2,
  UserPlus,
  Users,
  Workflow,
  X,
  type LucideIcon,
} from 'lucide-react';
import type {
  ConversationSummary,
  Dot,
  WorkspaceState,
} from '../../shared/types';
import { Mascot, dotLook } from '../Mascot';
import { ThreadList } from '../ThreadList';
import type { ExportAction } from '../conversation-export';
import type { DeleteDialog, Dialog } from '../WorkspaceDialog';
import {
  chatRecency,
  chatWhen,
  filterChats,
  latestChat,
  listableChats,
  newestFirst,
} from './chat-groups';
import {
  MOBILE_QUERY,
  useMediaQuery,
  useStoredFlag,
  useStoredIds,
  useWindowHeight,
} from './hooks';
import { RowMenu } from './RowMenu';
import type { DotLive } from './useDotLive';
import '../sidebar.css';
import { BrandMark } from '../DotCharacter';
import type { NavView, PageName } from '../app-hash';
import { ColumnSlot, columnOf, type ColumnView } from '../pages/Page';
import { COMPUTER_STEP_LABELS } from '../../shared/step-label';
import { shortcutLabel } from '../palette/palette-model';
import { guide, PROBLEMS, RELEASE_NOTES } from '../../shared/links';
import { roleLine } from '../room/mentions';
import { TeamRows, type SidebarTeams } from '../teams/TeamsSection';

const COLUMNS: ColumnView[] = [
  'tasks',
  'library',
  'usage',
  'store',
  'settings',
];

const NONE: ReadonlySet<string> = new Set();
/** Chats a search in the column lists. */
const FOUND_MAX = 20;
/** One place on the rail, and everything on it that is not one of the owner's places, in pixels. */
const PLACE_PX = 42;
const RAIL_PX = 336;
const openLink = (url: string) => window.open(url, '_blank', 'noopener');

/** One icon on the rail. */
interface Place {
  view: 'chat' | PageName;
  label: string;
  /** What a screen reader says, when it is more than the label. */
  name?: string;
  icon: LucideIcon;
  badge?: number;
  badgeLabel?: string;
  /** Amber waits for the owner, blue is new; without one it only counts. */
  badgeTone?: 'needs' | 'new';
}

export interface SidebarProps {
  workspace: WorkspaceState;
  dot: Dot;
  view: NavView;
  selectedThread?: string;
  taskCount: number;
  /** How many routines a chat has that go away with it. */
  routines?: ReadonlyMap<string, number>;
  memoryCount: number;
  /** What needs the owner: pending approvals, waiting handoffs and open questions. */
  approvalCount?: number;
  configured: boolean;
  /** Only the rail of places, no Dots. Ignored on phones, which use the drawer. */
  collapsed: boolean;
  onToggleCollapsed: () => void;
  /** Phone drawer. */
  mobileOpen: boolean;
  onDismissMobile: () => void;
  onHome: () => void;
  onNewChat: (dot?: Dot) => void;
  onChooseDot: (dot: Dot) => void;
  /** Pauses or resumes one Dot. */
  onTogglePause?: (dot: Dot) => void;
  onSelectThread: (id: string) => void;
  onRenameThread: (id: string, title: string) => Promise<boolean>;
  onDeleteThreads: (ids: string[]) => Promise<boolean>;
  /** Writes one conversation to a file the owner keeps, or copies it. Resolves to whether it worked. */
  onExportThread: (id: string, action: ExportAction) => Promise<boolean>;
  onView: (view: 'chat' | PageName) => void;
  /** Where the pages put their own column; nothing keeps the chats there. */
  onSlot?: (view: ColumnView, element: HTMLElement | null) => void;
  onDialog: (dialog: Dialog | DeleteDialog) => void;
  /** Opens the Ctrl+K palette. */
  onOpenPalette?: (query?: string) => void;
  /** Opens everything about the open Dot, beside its chat. */
  onDotInfo?: () => void;
  /** Chats with a reply the owner has not seen. */
  unread?: ReadonlySet<string>;
  /** Marks chats as read, or as unread. */
  onMark?: (ids: Iterable<string>, read: boolean) => void;
  /** Opens the new replies one after another. */
  onCatchUp?: () => void;
  /** What each Dot is doing right now (useDotLive) and what of it waits for the owner. */
  dotLive?: ReadonlyMap<string, DotLive>;
  /** Named teams, below the Dots. */
  teams?: SidebarTeams;
}

/** Dots whose name has every word. */
const filterNames = (dots: Dot[], query: string) =>
  filterChats(
    dots.map((dot) => ({ dot, title: dot.name })),
    query,
  ).map(({ dot }) => dot);

/** Mission control's "navigate · Pricing" in a few plain words: "Opening website". */
function stepText(step: string): string {
  return COMPUTER_STEP_LABELS[step.split(' · ')[0]!] ?? 'Using its computer';
}

/** The line under a Dot's name: what it is doing, or its role while it is idle. */
export function dotStatus(
  dot: Dot,
  live?: DotLive,
): { text: string; tone: 'paused' | 'needs' | 'busy' | 'idle' } {
  if (dot.paused)
    return {
      text: dot.temporary?.endedAt ? 'Its job is over' : 'Paused',
      tone: 'paused',
    };
  if (live?.state === 'needs-input')
    return { text: 'Needs you', tone: 'needs' };
  if (live?.state === 'working')
    return { text: live.step ? stepText(live.step) : 'Working', tone: 'busy' };
  return { text: roleLine(dot.instructions, 60), tone: 'idle' };
}

function DotRow({
  dot,
  active,
  live,
  configured,
  workspace,
  selectedThread,
  routines,
  unread,
  onlyUnread,
  hidden,
  onHide,
  onMark,
  onChoose,
  onInfo,
  onNewChat,
  onEdit,
  onDelete,
  onTogglePause,
  onSelectThread,
  onRenameThread,
  onDeleteThreads,
  onExportThread,
  onSkill,
}: {
  dot: Dot;
  active: boolean;
  live?: DotLive;
  configured: boolean;
  workspace: WorkspaceState;
  selectedThread?: string;
  routines?: ReadonlyMap<string, number>;
  unread: ReadonlySet<string>;
  /** Shows the Dot's unread chats and nothing else. */
  onlyUnread: boolean;
  /** The owner put it out of sight. */
  hidden: boolean;
  onHide: () => void;
  onMark?: SidebarProps['onMark'];
  onChoose: () => void;
  onInfo?: () => void;
  onNewChat: () => void;
  onEdit: () => void;
  /** Missing for the last Dot. */
  onDelete?: () => void;
  onTogglePause?: () => void;
  onSelectThread: (id: string) => void;
  onRenameThread: (id: string, title: string) => Promise<boolean>;
  onDeleteThreads: (ids: string[]) => Promise<boolean>;
  onExportThread: (id: string, action: ExportAction) => Promise<boolean>;
  onSkill: (chat: ConversationSummary) => void;
}) {
  // Every Dot's chats start hidden; the arrow shows them and the choice is remembered.
  const [opened, setOpen] = useStoredFlag(
    `fulldots.sidebar.dot.${dot.id}`,
    false,
  );
  const open = opened || onlyUnread;
  const latest = latestChat(workspace.conversations, dot.id);
  const news = workspace.conversations.filter(
    (chat) => chat.dotId === dot.id && unread.has(chat.id),
  );
  const status = dotStatus(dot, live);
  const waiting = live?.waiting ?? 0;
  const historyId = `sb-history-${dot.id}`;
  // An idle Dot shows what was said last; its role is one click away.
  const line =
    status.tone !== 'idle'
      ? status.text
      : news.length > 1
        ? `New replies in ${news.length} chats`
        : news[0] && news[0].id !== latest?.id
          ? `New reply in “${news[0].title}”`
          : latest?.preview || status.text;
  return (
    <li
      className={`sb-dot-item ${open ? 'open' : ''} ${news.length ? 'has-news' : ''}`}
    >
      <div className={`sb-row-wrap sb-dot-row ${active ? 'selected' : ''}`}>
        <button
          type="button"
          className={`sb-row sb-dot ${active ? 'active' : ''}`}
          aria-current={active ? 'page' : undefined}
          onClick={onChoose}
        >
          <span className="sb-avatar">
            <Mascot
              identity={dot.id}
              {...dotLook(dot)}
              name={dot.name}
              small
              decorative
              {...(dot.paused
                ? { state: 'paused' }
                : live?.state
                  ? { state: live.state }
                  : {})}
            />
            {news.length > 0 && (
              <span
                className="sb-unread"
                role="img"
                aria-label={
                  news.length > 1 ? `${news.length} new replies` : 'new reply'
                }
              >
                {news.length > 1 && (news.length > 9 ? '9+' : news.length)}
              </span>
            )}
          </span>
          <span className="sb-dot-text sb-text">
            <span className="sb-dot-line">
              <span className="sb-text sb-dot-name">{dot.name}</span>
              {latest && (
                <span className="sb-dot-when">
                  {chatWhen(chatRecency(latest))}
                </span>
              )}
            </span>
            {line && (
              <span className={`sb-text sb-dot-status ${status.tone}`}>
                {line}
              </span>
            )}
          </span>
          {waiting > 0 && (
            <span className="sb-count" aria-hidden>
              {waiting > 99 ? '99+' : waiting}
            </span>
          )}
          {waiting > 0 && (
            <span className="sb-sr">{`, ${waiting} waiting for you`}</span>
          )}
        </button>
        <button
          type="button"
          className="sb-icon sb-twisty"
          aria-expanded={open}
          // Only while the list exists: a reference to a missing id is an error for screen readers.
          aria-controls={open ? historyId : undefined}
          aria-label={`${open ? 'Hide' : 'Show'} ${dot.name}’s chats`}
          title={open ? 'Hide chats' : 'Show chats'}
          onClick={() => setOpen(!open)}
        >
          <ChevronRight
            size={14}
            aria-hidden
            className={open ? 'turned' : ''}
          />
        </button>
        <RowMenu
          label={`${dot.name} options`}
          className="sb-row-more"
          items={[
            {
              id: 'chat',
              label: 'New chat',
              icon: <SquarePen size={14} aria-hidden />,
              onSelect: onNewChat,
            },
            ...(onMark && news.length
              ? [
                  {
                    id: 'read',
                    label: 'Mark as read',
                    icon: <MailOpen size={14} aria-hidden />,
                    onSelect: () =>
                      onMark(
                        news.map((chat) => chat.id),
                        true,
                      ),
                  },
                ]
              : []),
            ...(onInfo
              ? [
                  {
                    id: 'info',
                    label: `About ${dot.name}`,
                    icon: <Info size={14} aria-hidden />,
                    onSelect: onInfo,
                  },
                ]
              : []),
            {
              id: 'edit',
              label: 'Edit Dot',
              icon: <Pencil size={14} aria-hidden />,
              onSelect: onEdit,
            },
            {
              id: 'pause',
              label: dot.paused ? 'Resume Dot' : 'Pause Dot',
              icon: dot.paused ? (
                <Play size={14} aria-hidden />
              ) : (
                <Pause size={14} aria-hidden />
              ),
              onSelect: () => onTogglePause?.(),
            },
            {
              id: 'hide',
              label: hidden ? 'Show in the list' : 'Hide from the list',
              icon: hidden ? (
                <Eye size={14} aria-hidden />
              ) : (
                <EyeOff size={14} aria-hidden />
              ),
              onSelect: onHide,
            },
            ...(onDelete
              ? [
                  {
                    id: 'delete',
                    label: 'Delete Dot…',
                    icon: <Trash2 size={14} aria-hidden />,
                    onSelect: onDelete,
                  },
                ]
              : []),
          ]}
        />
      </div>
      {open && (
        <ThreadList
          id={historyId}
          dotId={dot.id}
          chats={onlyUnread ? news : workspace.conversations}
          unread={unread}
          dots={workspace.dots}
          selectedId={selectedThread}
          routines={routines}
          newChatLabel={`New chat with ${dot.name}`}
          {...(configured && !onlyUnread ? { onNewChat } : {})}
          onSelect={onSelectThread}
          onRename={onRenameThread}
          onDelete={onDeleteThreads}
          onExport={onExportThread}
          onSkill={onSkill}
          {...(onMark ? { onMark } : {})}
        />
      )}
    </li>
  );
}

export function Sidebar({
  workspace,
  dot,
  view,
  selectedThread,
  taskCount,
  routines,
  memoryCount,
  approvalCount = 0,
  configured,
  collapsed: collapsedPreference,
  onToggleCollapsed,
  mobileOpen,
  onDismissMobile,
  onHome,
  onNewChat,
  onChooseDot,
  onTogglePause,
  onSelectThread,
  onRenameThread,
  onDeleteThreads,
  onExportThread,
  onSlot,
  onView,
  onDialog,
  onOpenPalette,
  onDotInfo,
  unread = NONE,
  onMark,
  onCatchUp,
  dotLive,
  teams,
}: SidebarProps) {
  const phone = useMediaQuery(MOBILE_QUERY);
  const collapsed = collapsedPreference && !phone;
  const aside = useRef<HTMLElement>(null);
  const [unreadOnly, setUnreadOnly] = useState(false);
  // The last one read ends the filter, also for what comes later: an empty list would say nothing.
  if (unreadOnly && !unread.size) setUnreadOnly(false);
  const filtered = unreadOnly && unread.size > 0;
  const [query, setQuery] = useState('');
  const [hiddenDots, hideDot] = useStoredIds('fulldots.sidebar.hidden-dots');
  const [hiddenOpen, setHiddenOpen] = useState(false);
  const withNews = new Set(
    workspace.conversations.flatMap((chat) =>
      unread.has(chat.id) ? [chat.dotId] : [],
    ),
  );
  // A Dot with something new is at the top, also one that is hidden.
  const news = workspace.dots.filter((item) => withNews.has(item.id));
  const others = workspace.dots.filter((item) => !withNews.has(item.id));
  const listed = others.filter((item) => !hiddenDots.has(item.id));
  const away = others.filter((item) => hiddenDots.has(item.id));
  const [offRail, setOffRail] = useStoredIds('fulldots.rail.unpinned');
  const height = useWindowHeight();
  const live = dotLive ?? new Map<string, DotLive>();

  // Phone drawer: take focus when it opens, close on Escape.
  useEffect(() => {
    if (!mobileOpen) return;
    aside.current?.querySelector<HTMLElement>('.sb-close')?.focus();
    const key = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) onDismissMobile();
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [mobileOpen, onDismissMobile]);

  // Up and Down move between the Dot rows.
  const dotKeys = (event: KeyboardEvent<HTMLUListElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const target = event.target as HTMLElement;
    if (!target.classList.contains('sb-dot')) return;
    const rows = [
      ...(aside.current?.querySelectorAll<HTMLElement>('.sb-dots .sb-dot') ??
        []),
    ];
    const index = rows.indexOf(target);
    event.preventDefault();
    rows[index + (event.key === 'ArrowDown' ? 1 : -1)]?.focus();
  };

  const places: Place[] = [
    {
      view: 'chat',
      label: 'Chats',
      icon: MessageCircle,
      badge: unread.size,
      badgeLabel: `${unread.size} unread`,
      badgeTone: 'new',
    },
    { view: 'threads', label: 'Threads', icon: MessagesSquare },
    {
      view: 'inbox',
      label: 'Inbox',
      icon: Inbox,
      badge: approvalCount,
      badgeLabel: `${approvalCount} waiting for you`,
      badgeTone: 'needs',
    },
    { view: 'mission', label: 'Mission control', icon: LayoutGrid },
    {
      view: 'tasks',
      label: 'Flows',
      icon: Workflow,
      badge: taskCount,
      badgeLabel: `${taskCount} tasks`,
    },
    { view: 'schedule', label: 'Schedule', icon: CalendarDays },
    { view: 'library', label: 'Library', icon: LibraryBig },
    { view: 'usage', label: 'Usage', icon: ChartNoAxesColumn },
    {
      view: 'memories',
      label: 'Memories',
      name: `Memories (${memoryCount})`,
      icon: BookOpen,
    },
  ];
  const ends: Place[] = [
    { view: 'store', label: 'Store', icon: Blocks },
    {
      view: 'settings',
      label: 'Settings',
      name: 'Settings and setup',
      icon: Settings2,
    },
  ];
  // A Space is a part of the Library, and a team is found next to the Dots.
  const at = view === 'space' ? 'library' : view === 'team' ? 'chat' : view;
  // Places the owner took off the rail, and those a low window has no room for, are in More.
  const room = Math.max(1, Math.floor((height - RAIL_PX) / PLACE_PX));
  const pinned = phone
    ? places
    : places
        .filter(({ view: id }) => id === 'chat' || !offRail.has(id))
        .slice(0, room);
  const inMore = !pinned.some((place) => place.view === at);
  const railNav = (label: string, list: Place[]) => {
    const index = list.findIndex((place) => place.view === at);
    return (
      <nav
        className="sb-places"
        aria-label={label}
        data-here={index >= 0}
        style={{ '--at': Math.max(0, index) } as CSSProperties}
      >
        {list.map((place) => (
          <button
            key={place.view}
            type="button"
            className="sb-place"
            aria-label={
              place.badgeTone && place.badge
                ? `${place.label} (${place.badge})`
                : (place.name ?? place.label)
            }
            aria-current={at === place.view ? 'page' : undefined}
            onClick={() => onView(place.view)}
          >
            <place.icon size={19} strokeWidth={1.8} aria-hidden />
            <span className="sb-place-name" aria-hidden>
              {place.label}
            </span>
            {!!place.badge && (
              <span
                className={['sb-badge', place.badgeTone]
                  .filter(Boolean)
                  .join(' ')}
                aria-label={place.badgeLabel}
              >
                {place.badge > 99 ? '99+' : place.badge}
              </span>
            )}
          </button>
        ))}
      </nav>
    );
  };
  // Phones show the column's choices on the page itself, so their drawer always has the chats.
  const column = phone ? undefined : columnOf(view);

  const createDot = () =>
    onDialog({ type: 'dot', spaceId: workspace.spaces[0].id });
  const dotRow = (item: Dot) => (
    <DotRow
      key={item.id}
      dot={item}
      active={dot.id === item.id && view === 'chat'}
      live={item.paused ? undefined : live.get(item.id)}
      configured={configured}
      workspace={workspace}
      selectedThread={view === 'chat' ? selectedThread : undefined}
      routines={routines}
      unread={unread}
      onlyUnread={filtered}
      hidden={hiddenDots.has(item.id)}
      onHide={() => hideDot(item.id, !hiddenDots.has(item.id))}
      {...(onMark ? { onMark } : {})}
      // The open Dot is already here: a click on it opens everything about it.
      onChoose={() =>
        onDotInfo && view === 'chat' && dot.id === item.id && selectedThread
          ? onDotInfo()
          : onChooseDot(item)
      }
      onInfo={
        onDotInfo &&
        (() => {
          if (dot.id !== item.id || view !== 'chat') onChooseDot(item);
          onDotInfo();
        })
      }
      onNewChat={() => onNewChat(item)}
      onEdit={() => onDialog({ type: 'dot', dot: item, spaceId: item.spaceId })}
      {...(workspace.dots.length > 1
        ? { onDelete: () => onDialog({ type: 'delete-dot', dot: item }) }
        : {})}
      onTogglePause={() => onTogglePause?.(item)}
      onSelectThread={onSelectThread}
      onRenameThread={onRenameThread}
      onDeleteThreads={onDeleteThreads}
      onExportThread={onExportThread}
      onSkill={({ id, title }) =>
        onDialog({ type: 'settings', tab: 'skills', chat: { id, title } })
      }
    />
  );
  const searching = !!query.trim();
  const foundDots = searching ? filterNames(workspace.dots, query) : [];
  const foundChats: ConversationSummary[] = searching
    ? newestFirst(
        filterChats(listableChats(workspace.conversations), query),
      ).slice(0, FOUND_MAX)
    : [];
  const found = (
    <div className="sb-body">
      {foundDots.length > 0 && (
        <ul className="sb-dots" onKeyDown={dotKeys}>
          {foundDots.map(dotRow)}
        </ul>
      )}
      {foundChats.length > 0 && (
        <>
          <h2 className="sb-label">Chats</h2>
          <ul className="sb-dots">
            {foundChats.map((chat) => {
              const owner = workspace.dots.find(
                (item) => item.id === chat.dotId,
              );
              return (
                <li key={chat.id}>
                  <button
                    type="button"
                    className="sb-row sb-found"
                    title={chat.title}
                    onClick={() => onSelectThread(chat.id)}
                  >
                    <span className="sb-avatar">
                      {owner && (
                        <Mascot
                          identity={owner.id}
                          {...dotLook(owner)}
                          name={owner.name}
                          small
                          decorative
                        />
                      )}
                    </span>
                    <span className="sb-text sb-dot-name">{chat.title}</span>
                    <span className="sb-dot-when">
                      {chatWhen(chatRecency(chat))}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </>
      )}
      {!foundDots.length && !foundChats.length && (
        <p className="sb-note" role="status">
          No Dot or chat title has these words.
        </p>
      )}
      {onOpenPalette && (
        <button
          type="button"
          className="sb-row sb-found"
          onClick={() => onOpenPalette(query.trim())}
        >
          <Search size={14} aria-hidden />
          <span className="sb-text">Look inside messages and pages</span>
        </button>
      )}
    </div>
  );
  const chats = (
    <>
      <div className="sb-actions">
        <button
          type="button"
          className="sb-new"
          disabled={!configured}
          title={`New chat with ${dot.name}`}
          onClick={() => onNewChat()}
        >
          <SquarePen size={16} aria-hidden />
          <span className="sb-text">New chat</span>
        </button>
        <RowMenu
          label="More ways to start"
          className="sb-new-more"
          icon={<ChevronDown size={16} aria-hidden />}
          items={[
            ...(configured
              ? workspace.dots.map((item) => ({
                  id: item.id,
                  label: `Chat with ${item.name}`,
                  icon: (
                    <span className="sb-menu-face">
                      <Mascot
                        identity={item.id}
                        {...dotLook(item)}
                        name={item.name}
                        small
                        decorative
                      />
                    </span>
                  ),
                  onSelect: () => onNewChat(item),
                }))
              : []),
            {
              id: 'dot',
              label: 'New Dot',
              icon: <UserPlus size={14} aria-hidden />,
              divider: true,
              onSelect: createDot,
            },
            ...(teams
              ? [
                  {
                    id: 'team',
                    label: 'New team',
                    icon: <Users size={14} aria-hidden />,
                    onSelect: teams.onCreate,
                  },
                ]
              : []),
          ]}
        />
      </div>

      <label className="sb-find">
        <Search size={14} aria-hidden />
        <input
          type="search"
          aria-label="Find a Dot or a chat"
          placeholder="Find a Dot or a chat"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !query) return;
            event.preventDefault();
            setQuery('');
          }}
        />
      </label>
      {!searching && (
        <div className="sb-tabs">
          <button
            type="button"
            aria-pressed={!filtered}
            onClick={() => setUnreadOnly(false)}
          >
            All
          </button>
          <button
            type="button"
            aria-pressed={filtered}
            disabled={!unread.size}
            onClick={() => setUnreadOnly(true)}
          >
            Unread
            {unread.size > 0 && <span>{unread.size}</span>}
          </button>
          {unread.size > 0 && onMark && (
            <button
              type="button"
              className="sb-icon"
              aria-label="Mark all as read"
              title="Mark all as read"
              onClick={() => onMark(unread, true)}
            >
              <CheckCheck size={15} aria-hidden />
            </button>
          )}
          {unread.size > 0 && onCatchUp && (
            <button
              type="button"
              className="sb-icon"
              aria-label="Catch up: read the new replies one after another"
              title="Catch up (Alt+U)"
              onClick={onCatchUp}
            >
              <FastForward size={15} aria-hidden />
            </button>
          )}
        </div>
      )}

      {searching ? (
        found
      ) : (
        <div className="sb-body">
          {news.length > 0 && (
            <>
              {!filtered && <h2 className="sb-label">New</h2>}
              <nav aria-label="Dots with new replies">
                <ul className="sb-dots" onKeyDown={dotKeys}>
                  {news.map(dotRow)}
                </ul>
              </nav>
            </>
          )}
          {!filtered && (
            <>
              <div className="sb-label-row">
                <h2 className="sb-label" id="sb-dots-label">
                  Dots
                </h2>
                <button
                  type="button"
                  className="sb-icon"
                  aria-label="Create Dot"
                  title="Create Dot"
                  onClick={createDot}
                >
                  <Plus size={14} aria-hidden />
                </button>
              </div>
              <nav aria-labelledby="sb-dots-label">
                <ul className="sb-dots" onKeyDown={dotKeys}>
                  {listed.map(dotRow)}
                </ul>
              </nav>
              {away.length > 0 && (
                <>
                  <button
                    type="button"
                    className="sb-away"
                    aria-expanded={hiddenOpen}
                    onClick={() => setHiddenOpen(!hiddenOpen)}
                  >
                    <ChevronRight
                      size={13}
                      aria-hidden
                      className={hiddenOpen ? 'turned' : ''}
                    />
                    Hidden <span>{away.length}</span>
                  </button>
                  {hiddenOpen && (
                    <ul className="sb-dots is-away" onKeyDown={dotKeys}>
                      {away.map(dotRow)}
                    </ul>
                  )}
                </>
              )}
              {teams && (
                <>
                  <div className="sb-label-row">
                    <h2 className="sb-label">Teams</h2>
                    <button
                      type="button"
                      className="sb-icon"
                      aria-label="Create team"
                      title="Create team"
                      onClick={teams.onCreate}
                    >
                      <Plus size={14} aria-hidden />
                    </button>
                  </div>
                  <TeamRows {...teams} dots={workspace.dots} />
                </>
              )}
            </>
          )}
          {!configured && (
            <p className="sb-note sb-setup-note">
              Set up text chat to begin a persistent conversation.
            </p>
          )}
        </div>
      )}
    </>
  );

  return (
    <aside
      id="workspace-sidebar"
      ref={aside}
      className={`sb ${collapsed ? 'collapsed' : ''} ${mobileOpen ? 'open' : ''}`}
      aria-label="Workspace sidebar"
    >
      <div className="sb-rail">
        <button
          type="button"
          className="sb-brand"
          aria-label="FullDots home"
          title="FullDots home"
          onClick={onHome}
        >
          <BrandMark size={26} />
        </button>
        {onOpenPalette && (
          <button
            type="button"
            className="sb-place sb-search"
            aria-label="Search everywhere"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() => onOpenPalette()}
          >
            <Search size={19} strokeWidth={1.8} aria-hidden />
            <span className="sb-place-name" aria-hidden>
              Search <kbd>{shortcutLabel()}</kbd>
            </span>
          </button>
        )}
        {railNav('Workspace', pinned)}
        {!phone && (
          <RowMenu
            label="More places"
            beside
            className={`sb-place sb-rail-menu ${inMore && places.some((place) => place.view === at) ? 'here' : ''}`}
            icon={
              <>
                <Ellipsis size={19} strokeWidth={1.8} aria-hidden />
                <span className="sb-place-name" aria-hidden>
                  More
                </span>
              </>
            }
            items={places.map((place) => ({
              id: place.view,
              label: place.label,
              icon: <place.icon size={15} aria-hidden />,
              current: at === place.view,
              ...(place.badge && place.badgeTone
                ? { hint: String(place.badge) }
                : {}),
              ...(place.view === 'chat'
                ? {}
                : {
                    toggle: {
                      on: !offRail.has(place.view),
                      label: offRail.has(place.view)
                        ? `Keep ${place.label} on the rail`
                        : `Take ${place.label} off the rail`,
                      icon: offRail.has(place.view) ? (
                        <PinOff size={14} aria-hidden />
                      ) : (
                        <Pin size={14} aria-hidden />
                      ),
                      onToggle: () =>
                        setOffRail(place.view, !offRail.has(place.view)),
                    },
                  }),
              onSelect: () => onView(place.view),
            }))}
          />
        )}
        <div className="sb-rail-space" />
        <RowMenu
          label="Help"
          beside
          className="sb-place sb-rail-menu"
          icon={
            <>
              <CircleHelp size={19} strokeWidth={1.8} aria-hidden />
              <span className="sb-place-name" aria-hidden>
                Help
              </span>
            </>
          }
          items={[
            ...(onOpenPalette
              ? [
                  {
                    id: 'search',
                    label: 'Search everywhere',
                    hint: shortcutLabel(),
                    icon: <Search size={14} aria-hidden />,
                    onSelect: () => onOpenPalette(),
                  },
                ]
              : []),
            ...(configured
              ? [
                  {
                    id: 'new',
                    label: 'New chat',
                    hint: 'Alt+N',
                    icon: <SquarePen size={14} aria-hidden />,
                    onSelect: () => onNewChat(),
                  },
                ]
              : []),
            ...(onCatchUp && unread.size
              ? [
                  {
                    id: 'next',
                    label: 'Next new reply',
                    hint: 'Alt+U',
                    icon: <FastForward size={14} aria-hidden />,
                    onSelect: onCatchUp,
                  },
                ]
              : []),
            {
              id: 'changes',
              label: 'What’s new',
              icon: <Gift size={14} aria-hidden />,
              divider: true,
              onSelect: () => openLink(RELEASE_NOTES),
            },
            {
              id: 'guides',
              label: 'Guides',
              icon: <BookOpen size={14} aria-hidden />,
              onSelect: () => openLink(guide()),
            },
            {
              id: 'problem',
              label: 'Problems and fixes',
              icon: <Bug size={14} aria-hidden />,
              onSelect: () => openLink(PROBLEMS),
            },
          ]}
        />
        {railNav('Setup', ends)}
        <button
          type="button"
          className="sb-place sb-collapse"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!collapsed}
          aria-controls="workspace-sidebar"
          onClick={onToggleCollapsed}
        >
          {collapsed ? (
            <PanelLeftOpen size={19} strokeWidth={1.8} aria-hidden />
          ) : (
            <PanelLeftClose size={19} strokeWidth={1.8} aria-hidden />
          )}
          <span className="sb-place-name" aria-hidden>
            {collapsed ? 'Open the column' : 'Close the column'}
          </span>
        </button>
        <button
          type="button"
          className="sb-icon sb-close"
          aria-label="Close navigation"
          onClick={onDismissMobile}
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      {!collapsed && (
        <div className="sb-column">
          <div className="sb-chats" hidden={!!column}>
            {chats}
          </div>
          {onSlot &&
            !phone &&
            COLUMNS.map((id) => (
              <ColumnSlot
                key={id}
                view={id}
                shown={column === id}
                onSlot={onSlot}
              />
            ))}
        </div>
      )}
    </aside>
  );
}
