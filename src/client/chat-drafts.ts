// What the owner typed but the server does not have yet, by conversation id. A chat is removed from
// the page when another one is opened, so the text waits here until its chat is back. It lives in
// this page only: a reload starts empty.

import { splitAttachments } from '../shared/attachments';
import { storedFiles, type ComposerFile } from './attachments/useAttachments';
import { queued, takeQueued } from './queue/queued-messages';

/** Text in the message box that was not sent. */
const drafts = new Map<string, string>();
/** Files in the message box that were not sent. */
const draftFiles = new Map<string, readonly ComposerFile[]>();
/** Chats whose message box should get the focus when they open: an edit put its text there. */
const toFocus = new Set<string>();
/** The last message of a chat whose turn failed, so the server may not have it. */
const unsent = new Map<string, UnsentMessage>();

export interface UnsentMessage {
  id: string;
  text: string;
}

export function chatDraft(threadId: string): string {
  return drafts.get(threadId) ?? '';
}

export function keepDraft(threadId: string, text: string) {
  if (text) drafts.set(threadId, text);
  else drafts.delete(threadId);
}

export function chatFiles(threadId: string): readonly ComposerFile[] {
  return draftFiles.get(threadId) ?? [];
}

export function keepFiles(threadId: string, files: readonly ComposerFile[]) {
  if (files.length) draftFiles.set(threadId, files);
  else draftFiles.delete(threadId);
}

/** Edit and resend opens a branch with the edited message already in its message box. */
export function setBranchDraft(threadId: string, message: string) {
  const { text, files } = splitAttachments(message);
  keepDraft(threadId, text);
  keepFiles(threadId, storedFiles(files));
  toFocus.add(threadId);
}

/** Whether this chat was opened by an edit; true once. */
export function takeBranchFocus(threadId: string): boolean {
  return toFocus.delete(threadId);
}

export function keepUnsent(threadId: string, message: UnsentMessage) {
  unsent.set(threadId, message);
}

export function forgetUnsent(threadId: string) {
  unsent.delete(threadId);
}

/**
 * Called with the server's copy of a conversation. A failed message that is not in it goes back
 * into the message box with its files, before anything typed since. Returns the new draft, or
 * undefined when there is nothing to give back.
 */
export function returnUnsent(
  threadId: string,
  stored: readonly { id: string }[],
): string | undefined {
  const message = unsent.get(threadId);
  if (!message) return undefined;
  unsent.delete(threadId);
  if (stored.some((item) => item.id === message.id)) return undefined;
  const { text, files } = splitAttachments(message.text);
  keepFiles(threadId, [...storedFiles(files), ...chatFiles(threadId)]);
  return returnDraft(threadId, text);
}

/** Puts a message that was not sent back in its box, before anything typed since. */
export function returnDraft(threadId: string, text: string): string {
  const parts = [text, chatDraft(threadId)].filter((part) => part.trim());
  const draft = parts.join('\n\n');
  keepDraft(threadId, draft);
  return draft;
}

/** The conversation was deleted. */
export function forgetChat(threadId: string) {
  drafts.delete(threadId);
  draftFiles.delete(threadId);
  takeQueued(
    threadId,
    queued(threadId).map((item) => item.id),
  );
  toFocus.delete(threadId);
  unsent.delete(threadId);
}
