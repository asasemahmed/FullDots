// Wires the message actions of one open chat: pins (loaded per conversation), branch, edit and
// resend (a branch at the message before, with the text waiting in the branch's composer), retry
// (handed back to the chat, which owns the running turn) and copy.
import { reducedMotion } from '../look';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Message } from '@ag-ui/core';
import type { Conversation } from '../../shared/types';
import type { PinnedMessage } from '../../shared/message-actions';
import { api } from '../api';
import { turnSource } from '../chat-turns';
import { MessageActions } from './MessageActions';
import { useReadAloud } from './read-aloud';
import { PinnedBar, type PinnedItem } from './PinnedBar';
import { branchPointBefore, lastOwnerMessageId, ownerText } from './retries';
import { setBranchDraft, takeBranchFocus } from '../chat-drafts';
import { readableAttachments } from '../../shared/attachments';
import { replyAsMarkdown } from '../../shared/reply-parts/as-text';

/** What a transcript bubble tells its actions. */
export interface BubbleInfo {
  messageId: string;
  role: string;
  content: string;
}

const SNIPPET = 90;

function snippet(text: string): string {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > SNIPPET ? `${line.slice(0, SNIPPET - 1)}…` : line;
}

/** Scrolls the transcript to a message, opening a folded earlier attempt if it sits in one. */
export function jumpToMessage(messageId: string) {
  const element = document.querySelector<HTMLElement>(
    `[data-message-id="${CSS.escape(messageId)}"]`,
  );
  if (!element) return;
  const folded = element.closest('details');
  if (folded) folded.open = true;
  element.scrollIntoView({
    block: 'center',
    behavior: reducedMotion() ? 'auto' : 'smooth',
  });
  element.classList.remove('is-flash');
  // Restart the highlight when the same message is chosen twice.
  void element.offsetWidth;
  element.classList.add('is-flash');
  setTimeout(() => element.classList.remove('is-flash'), 1600);
  if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '-1');
  element.focus({ preventScroll: true });
}

export function useMessageActions({
  threadId,
  messages,
  visible,
  dotName,
  retryBlocked,
  onRetry,
  onOpenThread,
  onError,
}: {
  threadId: string;
  /** Every message of the conversation (branch points are found here). */
  messages: Message[];
  /** The messages the transcript shows (the Retry action goes on the owner's last one). */
  visible: Message[];
  dotName: string;
  /** Why Retry cannot run now; undefined when it can. */
  retryBlocked?: string;
  onRetry(message: Message): void;
  /** Opens another conversation (the new branch). */
  onOpenThread?(id: string): void;
  onError(text: string): void;
}) {
  const aloud = useReadAloud(onError);
  const [pins, setPins] = useState<PinnedMessage[]>([]);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  // An edit opened this chat with its text in the composer: focus it.
  useEffect(() => {
    if (takeBranchFocus(threadId)) composerRef.current?.focus();
  }, [threadId]);
  useEffect(() => {
    let active = true;
    setPins([]);
    api<{ pins: PinnedMessage[] }>(`/conversations/${threadId}/pins`)
      .then((data) => {
        if (active) setPins(data.pins);
      })
      .catch(() => {
        // The bar is a convenience: without it the chat still works.
      });
    return () => {
      active = false;
    };
  }, [threadId]);
  const pinned = new Set(pins.map((pin) => pin.messageId));
  const togglePin = async (messageId: string) => {
    try {
      const data = await api<{ pins: PinnedMessage[] }>(
        `/conversations/${threadId}/pins/${encodeURIComponent(messageId)}`,
        pinned.has(messageId) ? 'DELETE' : 'POST',
      );
      setPins(data.pins);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not change the pin.');
    }
  };
  const branch = async (atMessageId: string | null, draft?: string) => {
    try {
      const next = await api<Conversation>(
        `/conversations/${threadId}/branch`,
        'POST',
        { atMessageId },
      );
      if (draft !== undefined) setBranchDraft(next.id, draft);
      onOpenThread?.(next.id);
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not branch the chat.');
    }
  };
  const byId = new Map(messages.map((message) => [message.id, message]));
  const lastOwner = lastOwnerMessageId(visible);
  // Only a reply to the owner's own message can be asked for again from the reply.
  const asked = visible.findLast((message) => message.role === 'user');
  const lastReply =
    asked && !turnSource(asked)
      ? visible
          .slice(visible.indexOf(asked))
          .findLast(
            (message) =>
              message.role === 'assistant' &&
              typeof message.content === 'string' &&
              message.content.trim(),
          )?.id
      : undefined;
  const textOf = (bubble: BubbleInfo) =>
    bubble.role === 'user'
      ? ownerText(bubble.content)
      : replyAsMarkdown(bubble.content);
  const bubbleActions = (bubble: BubbleInfo): ReactNode => (
    <MessageActions
      role={bubble.role}
      pinned={pinned.has(bubble.messageId)}
      canRetry={[lastOwner, lastReply].includes(bubble.messageId)}
      retryBlocked={retryBlocked}
      onEdit={() =>
        void branch(
          branchPointBefore(messages, bubble.messageId),
          textOf(bubble),
        )
      }
      onRetry={() => {
        const message = lastOwner && byId.get(lastOwner);
        if (message) onRetry(message);
      }}
      onBranch={() => void branch(bubble.messageId)}
      onPin={() => void togglePin(bubble.messageId)}
      onRead={aloud && (() => aloud.toggle(bubble.messageId, textOf(bubble)))}
      reading={aloud?.reading === bubble.messageId}
      onCopy={() =>
        navigator.clipboard.writeText(readableAttachments(textOf(bubble)))
      }
    />
  );
  const items: PinnedItem[] = pins.flatMap((pin) => {
    const message = byId.get(pin.messageId);
    if (!message || typeof message.content !== 'string') return [];
    return [
      {
        messageId: pin.messageId,
        role: message.role,
        text: snippet(
          message.role === 'user'
            ? readableAttachments(ownerText(message.content))
            : replyAsMarkdown(message.content),
        ),
      },
    ];
  });
  const pinnedBar = (
    <PinnedBar
      pins={items}
      dotName={dotName}
      onJump={jumpToMessage}
      onUnpin={(messageId) => void togglePin(messageId)}
    />
  );
  return { bubbleActions, pinnedBar, composerRef };
}
