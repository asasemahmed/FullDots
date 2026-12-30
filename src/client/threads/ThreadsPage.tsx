// Every chat of every Dot on one page, what matters first, with a line to hand new work to any Dot.
import { useState } from 'react';
import {
  ArrowUp,
  CheckCheck,
  ChevronDown,
  FastForward,
  MailOpen,
  MessageSquareDot,
  Search,
} from 'lucide-react';
import type { ConversationSummary, Dot } from '../../shared/types';
import { isComposingKey } from '../composing';
import { Mascot, dotLook } from '../Mascot';
import { chatRecency, chatWhen, filterChats } from '../sidebar/chat-groups';
import { RowMenu } from '../sidebar/RowMenu';
import { threadGroups, threadState, type ThreadState } from './thread-model';
import './threads.css';

const STATE_TEXT: Record<Exclude<ThreadState, 'read'>, string> = {
  needs: 'Needs you',
  new: 'New reply',
  working: 'Working',
};
/** Chats that show before "Show more". */
const SHOWN = 40;

const Face = ({
  dot,
  state,
}: {
  dot: Dot;
  state?: 'working' | 'needs-input';
}) => (
  <Mascot
    identity={dot.id}
    {...dotLook(dot)}
    name={dot.name}
    small
    decorative
    {...(state ? { state } : {})}
  />
);

/** Hands a first message to any Dot; the chat opens with it. */
function StartLine({
  dots,
  first,
  onStart,
}: {
  dots: Dot[];
  first: Dot;
  onStart: (dot: Dot, text: string) => Promise<void>;
}) {
  const [chosen, setChosen] = useState(first.id);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const dot = dots.find((item) => item.id === chosen) ?? first;
  const send = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    await onStart(dot, text);
    setText('');
    setBusy(false);
  };
  return (
    <form
      className="threads-start"
      onSubmit={(event) => {
        event.preventDefault();
        void send();
      }}
    >
      <RowMenu
        label={`${dot.name} does it. Choose another Dot`}
        className="threads-who"
        icon={
          <>
            <Face dot={dot} />
            <span className="sb-text">{dot.name}</span>
            <ChevronDown size={14} aria-hidden />
          </>
        }
        items={dots.map((item) => ({
          id: item.id,
          label: item.name,
          icon: (
            <span className="sb-menu-face">
              <Face dot={item} />
            </span>
          ),
          current: item.id === dot.id,
          onSelect: () => setChosen(item.id),
        }))}
      />
      <input
        aria-label={`What should ${dot.name} do?`}
        placeholder="What do you want done?"
        value={text}
        onChange={(event) => setText(event.target.value)}
        // Enter that ends a word in an input method does not send.
        onKeyDown={(event) =>
          event.key === 'Enter' &&
          isComposingKey(event) &&
          event.preventDefault()
        }
      />
      <button
        type="submit"
        className="threads-send"
        aria-label="Start the chat"
        disabled={!text.trim() || busy}
      >
        <ArrowUp size={16} aria-hidden />
      </button>
    </form>
  );
}

export function ThreadsPage({
  dots,
  dot,
  chats,
  waiting,
  unread,
  configured,
  onOpen,
  onMark,
  onCatchUp,
  onStart,
}: {
  dots: Dot[];
  /** The Dot the owner is with, which new work goes to unless another is chosen. */
  dot: Dot;
  chats: ConversationSummary[];
  waiting: ReadonlySet<string>;
  unread: ReadonlySet<string>;
  configured: boolean;
  onOpen: (id: string) => void;
  onMark: (ids: Iterable<string>, read: boolean) => void;
  onCatchUp: () => void;
  onStart: (dot: Dot, text: string) => Promise<void>;
}) {
  const [query, setQuery] = useState('');
  const [all, setAll] = useState(false);
  const groups = threadGroups(filterChats(chats, query), waiting, unread);
  const total = groups.reduce((sum, group) => sum + group.chats.length, 0);
  let left = all ? Infinity : SHOWN;
  return (
    <main className="main-content threads-page">
      <header className="page-top">
        <div>
          <h1>Threads</h1>
          <p>Every chat with every Dot. What needs you comes first.</p>
        </div>
        {unread.size > 0 && (
          <div className="threads-tools">
            <button type="button" onClick={() => onMark(unread, true)}>
              <CheckCheck size={15} aria-hidden /> Mark all as read
            </button>
            <button
              type="button"
              className="primary"
              aria-keyshortcuts="Alt+U"
              title="Read the new replies one after another (Alt+U)"
              onClick={onCatchUp}
            >
              <FastForward size={15} aria-hidden /> Catch up on {unread.size}
            </button>
          </div>
        )}
      </header>
      {configured && <StartLine dots={dots} first={dot} onStart={onStart} />}
      <label className="search-box threads-search">
        <Search size={15} aria-hidden />
        <input
          type="search"
          aria-label="Find a chat by its title"
          placeholder="Find a chat"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {groups.map((group) => {
        const shown = group.chats.slice(0, Math.max(0, left));
        left -= shown.length;
        if (!shown.length) return null;
        return (
          <section key={group.id} aria-labelledby={`threads-${group.id}`}>
            <h2 id={`threads-${group.id}`} data-group={group.id}>
              {group.label} <small>{group.chats.length}</small>
            </h2>
            <ul>
              {shown.map((chat) => {
                const owner = dots.find((item) => item.id === chat.dotId);
                const state = threadState(chat, waiting, unread);
                const isNew = unread.has(chat.id);
                return (
                  <li key={chat.id} className="thread-row" data-state={state}>
                    <button
                      type="button"
                      className="thread-open"
                      onClick={() => onOpen(chat.id)}
                    >
                      <span className="thread-face">
                        {owner && (
                          <Face
                            dot={owner}
                            {...(state === 'working'
                              ? { state: 'working' as const }
                              : state === 'needs'
                                ? { state: 'needs-input' as const }
                                : {})}
                          />
                        )}
                      </span>
                      <span className="thread-text">
                        <strong>{chat.title}</strong>
                        <span>
                          {owner?.name}
                          {chat.preview && ` · ${chat.preview}`}
                        </span>
                      </span>
                      {state !== 'read' && (
                        <span className="thread-state">
                          {STATE_TEXT[state]}
                        </span>
                      )}
                      <time
                        dateTime={new Date(chatRecency(chat)).toISOString()}
                      >
                        {chatWhen(chatRecency(chat))}
                      </time>
                    </button>
                    {!!chat.updatedAt && (
                      <button
                        type="button"
                        className="icon-button thread-mark"
                        aria-label={`Mark ${chat.title} as ${isNew ? 'read' : 'unread'}`}
                        title={isNew ? 'Mark as read' : 'Mark as unread'}
                        onClick={() => onMark([chat.id], isNew)}
                      >
                        {isNew ? (
                          <MailOpen size={15} aria-hidden />
                        ) : (
                          <MessageSquareDot size={15} aria-hidden />
                        )}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
      {!all && total > SHOWN && (
        <button type="button" onClick={() => setAll(true)}>
          Show {total - SHOWN} more
        </button>
      )}
      {!total && (
        <p className="threads-none" role="status">
          {query
            ? 'No chat has these words in its title.'
            : 'No chats yet. Tell a Dot what you want done.'}
        </p>
      )}
    </main>
  );
}
