// Writing to a Dot while it works: the list above the message box, and sending it when the turn ends.
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import {
  holdQueue,
  nextQueued,
  queueMessage,
  sendNext,
  takeQueued,
  useQueued,
  QUEUE_MAX,
  type AnsweredReply,
  type QueuedMessage,
} from './queued-messages';
import './queue.css';

/** Long enough for the page to notice that another turn starts right after this one. */
const SETTLE_MS = 300;
/** After an approval the server resumes the Dot first; the queue goes after that turn. */
const RESUME_MS = 4000;

export function useQueue({
  threadId,
  dotName,
  working,
  free,
  paused,
  failed,
  waitingOnOwner,
  resuming,
  mentions,
  deliver,
  stop,
  onEdit,
  focusBox,
}: {
  threadId: string;
  dotName: string;
  /** A turn runs in this chat. */
  working: boolean;
  /** A message can be sent right now. */
  free: boolean;
  paused: boolean;
  /** The last turn ended with an error the owner has not dealt with. */
  failed: boolean;
  /** An approval in this chat waits for the owner. */
  waitingOnOwner: boolean;
  /** The owner just answered an approval, so the server is about to continue the turn. */
  resuming: boolean;
  /** The text is for other Dots. */
  mentions(text: string): boolean;
  deliver(text: string, reply?: AnsweredReply): Promise<void>;
  /** Ends the running turn. */
  stop(): Promise<void>;
  /** Puts a text back into the message box. */
  onEdit(text: string): void;
  focusBox(): void;
}) {
  const { items, held } = useQueued(threadId);
  const [delivering, setDelivering] = useState(false);
  const latest = useRef({ deliver });
  useLayoutEffect(() => {
    latest.current = { deliver };
  });
  const next = nextQueued(items, held || failed || waitingOnOwner, mentions);
  const nextIds = next.map((item) => item.id).join();
  const delay = resuming && !next[0]?.now ? RESUME_MS : SETTLE_MS;
  useEffect(() => {
    if (!free || delivering || !nextIds) return;
    const timer = setTimeout(() => {
      const taken = takeQueued(threadId, nextIds.split(','));
      if (!taken.length) return;
      setDelivering(true);
      void latest.current
        .deliver(taken.map((item) => item.text).join('\n\n'), taken[0]!.reply)
        .finally(() => setDelivering(false));
    }, delay);
    return () => clearTimeout(timer);
  }, [threadId, free, delivering, nextIds, delay]);

  const sendNow = (id: string) => {
    sendNext(threadId, id);
    if (working) void stop();
  };
  const when = paused
    ? 'Sent when work resumes.'
    : items[0]?.now
      ? working
        ? `Stopping ${dotName}, then sending.`
        : 'Sending…'
      : working
        ? `Sent when ${dotName} is done.`
        : waitingOnOwner
          ? 'Sent after you answer the approval.'
          : held || failed
            ? 'Not sent yet. Press Send now when you are ready.'
            : 'Sending…';
  return {
    items,
    full: items.length >= QUEUE_MAX,
    enqueue: (text: string, reply?: AnsweredReply) =>
      queueMessage(threadId, text, reply),
    /** The owner pressed Stop, or started something new. */
    hold: (hold: boolean) => holdQueue(threadId, hold),
    list: (
      <QueuedMessages
        items={items}
        when={when}
        canSend={!paused}
        onSendNow={sendNow}
        onEdit={(item) => {
          if (takeQueued(threadId, [item.id]).length) onEdit(item.text);
          focusBox();
        }}
        onRemove={(item) => {
          takeQueued(threadId, [item.id]);
          focusBox();
        }}
      />
    ),
  };
}

export function QueuedMessages({
  items,
  when,
  canSend,
  onSendNow,
  onEdit,
  onRemove,
}: {
  items: readonly QueuedMessage[];
  when: string;
  canSend: boolean;
  onSendNow(id: string): void;
  onEdit(item: QueuedMessage): void;
  onRemove(item: QueuedMessage): void;
}) {
  const uid = useId();
  return (
    <>
      {items.length > 0 && (
        <ul className="chat-queue" aria-label="Queued messages">
          {items.map((item) => {
            const text = `${uid}-${item.id}`;
            return (
              <li key={item.id}>
                <span className="chat-queue-tag" data-now={item.now}>
                  {item.now ? 'Up next' : 'Queued'}
                </span>
                <p id={text}>{item.text}</p>
                <span className="chat-queue-actions">
                  {!item.now && (
                    <button
                      type="button"
                      aria-describedby={text}
                      disabled={!canSend}
                      onClick={() => onSendNow(item.id)}
                    >
                      Send now
                    </button>
                  )}
                  <button
                    type="button"
                    aria-describedby={text}
                    onClick={() => onEdit(item)}
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    className="icon-button"
                    aria-label="Remove"
                    aria-describedby={text}
                    title="Remove"
                    onClick={() => onRemove(item)}
                  >
                    <X size={14} />
                  </button>
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {/* Always here, so a screen reader announces the first queued message too. */}
      <p className="chat-queue-when" role="status">
        {items.length > 0 &&
          `${items.length === 1 ? '1 message' : `${items.length} messages`} queued. ${when}`}
      </p>
    </>
  );
}
