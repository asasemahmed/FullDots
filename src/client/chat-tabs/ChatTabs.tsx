// The open Dot and its chats, along the top of the window. The first tab is the Dot itself: it opens
// everything about it on the right. The others are the chats the owner opened, each until it is closed,
// with every way to start one after them.
import { useEffect, useRef } from 'react';
import {
  BookOpen,
  ChevronDown,
  CopyPlus,
  GitBranch,
  MessageCircle,
  Plus,
  Search,
  SquarePen,
  X,
} from 'lucide-react';
import type { ConversationSummary, Dot } from '../../shared/types';
import { Mascot, dotLook } from '../Mascot';
import {
  chatRecency,
  chatWhen,
  listableChats,
  newestFirst,
} from '../sidebar/chat-groups';
import { RowMenu } from '../sidebar/RowMenu';
import type { DotLive } from '../sidebar/useDotLive';
import './chat-tabs.css';

const MENU_LIMIT = 15;

/** A Dot's own chats, newest first; a teammate's chat is listed while it is the open one. */
export function chatsOf(
  chats: ConversationSummary[],
  dotId: string,
  selectedId?: string,
): ConversationSummary[] {
  return newestFirst(
    listableChats(
      chats.filter(
        (chat) =>
          chat.dotId === dotId && (!chat.handedBy || chat.id === selectedId),
      ),
      selectedId,
    ),
  );
}

/** The Dot's opened chats, in the order they were opened; the one on screen always has a tab. */
export function tabChats(
  chats: ConversationSummary[],
  dotId: string,
  openIds: readonly string[],
  selectedId?: string,
): ConversationSummary[] {
  const ids =
    selectedId && !openIds.includes(selectedId)
      ? [...openIds, selectedId]
      : openIds;
  return ids.flatMap(
    (id) => chats.find((chat) => chat.id === id && chat.dotId === dotId) ?? [],
  );
}

export function ChatTabs({
  dot,
  live,
  chats,
  selectedId,
  openIds,
  unread,
  infoOpen,
  configured,
  onInfo,
  onSelect,
  onClose,
  onSources,
  onNewChat,
  onCopy,
  onSearch,
}: {
  dot: Dot;
  live?: DotLive;
  chats: ConversationSummary[];
  selectedId?: string;
  /** The chats that were opened and not closed, of every Dot. */
  openIds: readonly string[];
  unread: ReadonlySet<string>;
  infoOpen: boolean;
  configured: boolean;
  onInfo: () => void;
  onSelect: (id: string) => void;
  /** Closes a tab; `next` is the one beside it. The chat itself stays. */
  onClose: (id: string, next?: string) => void;
  /** Shows what the Dot last read for this chat, when it kept something. */
  onSources?: () => void;
  onNewChat: () => void;
  /** Goes on with a chat in a new one that starts with everything said so far. */
  onCopy: (id: string) => void;
  onSearch: () => void;
}) {
  const mine = chatsOf(chats, dot.id, selectedId);
  const open = mine.find((chat) => chat.id === selectedId);
  const tabs = tabChats(chats, dot.id, openIds, selectedId);
  const close = (id: string) => {
    const at = tabs.findIndex((chat) => chat.id === id);
    onClose(id, (tabs[at + 1] ?? tabs[at - 1])?.id);
  };
  const openTab = useRef<HTMLDivElement>(null);
  useEffect(() => {
    openTab.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [selectedId, tabs.length]);
  return (
    <nav className="chat-tabs" aria-label={`${dot.name} and its chats`}>
      <button
        type="button"
        className="chat-tab chat-tab-dot"
        aria-expanded={infoOpen}
        aria-label={`About ${dot.name}`}
        title={infoOpen ? `Close ${dot.name}’s panel` : `About ${dot.name}`}
        onClick={onInfo}
      >
        <Mascot
          identity={dot.id}
          {...dotLook(dot)}
          name={dot.name}
          small
          decorative
          state={dot.paused ? 'paused' : (live?.state ?? 'idle')}
        />
        <span className="chat-tab-text">{dot.name}</span>
      </button>
      <div className="chat-tab-list">
        {tabs.map((chat) => {
          const state = chat.running
            ? 'working'
            : unread.has(chat.id)
              ? 'new reply'
              : '';
          return (
            <div
              key={chat.id}
              ref={chat.id === selectedId ? openTab : undefined}
              className="chat-tab"
              data-current={chat.id === selectedId || undefined}
              onAuxClick={(event) => event.button === 1 && close(chat.id)}
            >
              <button
                type="button"
                className="chat-tab-name"
                aria-current={chat.id === selectedId ? 'page' : undefined}
                title={chat.title}
                onClick={() => onSelect(chat.id)}
              >
                {chat.branchedFrom ? (
                  <GitBranch size={13} aria-hidden />
                ) : (
                  <MessageCircle size={13} aria-hidden />
                )}
                <span className="chat-tab-text">{chat.title}</span>
                {state && (
                  <span
                    className={`chat-tab-mark ${chat.running ? 'is-running' : ''}`}
                    role="img"
                    aria-label={state}
                  />
                )}
              </button>
              <button
                type="button"
                className="chat-tab-close"
                aria-label={`Close the tab ${chat.title}`}
                title="Close the tab. The chat stays in the list."
                onClick={() => close(chat.id)}
              >
                <X size={13} aria-hidden />
              </button>
            </div>
          );
        })}
        {!open && (
          <div className="chat-tab" ref={openTab} data-current>
            <button type="button" className="chat-tab-name" aria-current="page">
              <SquarePen size={13} aria-hidden />
              <span className="chat-tab-text">New chat</span>
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        className="chat-tab-button"
        aria-label={`New chat with ${dot.name}`}
        aria-keyshortcuts="Alt+N"
        title={`New chat with ${dot.name} (Alt+N)`}
        disabled={!configured}
        onClick={onNewChat}
      >
        <Plus size={16} aria-hidden />
      </button>
      <RowMenu
        label={`All chats with ${dot.name}`}
        className="chat-tab-button"
        icon={<ChevronDown size={16} aria-hidden />}
        items={[
          ...(configured
            ? [
                {
                  id: 'new',
                  label: 'New chat',
                  hint: 'Alt+N',
                  icon: <SquarePen size={14} aria-hidden />,
                  onSelect: onNewChat,
                },
              ]
            : []),
          ...(configured && open && !open.empty
            ? [
                {
                  id: 'copy',
                  label: 'Continue in a copy of this chat',
                  icon: <CopyPlus size={14} aria-hidden />,
                  onSelect: () => onCopy(open.id),
                },
              ]
            : []),
          ...(onSources
            ? [
                {
                  id: 'sources',
                  label: 'What the Dot last read',
                  icon: <BookOpen size={14} aria-hidden />,
                  onSelect: onSources,
                },
              ]
            : []),
          {
            id: 'search',
            label: 'Search all chats',
            icon: <Search size={14} aria-hidden />,
            onSelect: onSearch,
          },
          ...mine.slice(0, MENU_LIMIT).map((chat, index) => ({
            id: chat.id,
            label: chat.title,
            hint: chatWhen(chatRecency(chat)),
            current: chat.id === selectedId,
            unread: unread.has(chat.id),
            divider: index === 0,
            onSelect: () => onSelect(chat.id),
          })),
        ]}
      />
    </nav>
  );
}
