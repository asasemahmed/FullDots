// Whose words a page can hold. A Dot can save what it read outside on a page, and another one reads it there.
import type { OutsideSource } from '../../shared/outside-text.js';
import { OWNER_AUTHOR } from '../../shared/page-versions.js';
import { readBefore } from '../managing/area.js';
import type { Page } from '../pages.js';
import type { WorkspaceStore } from '../workspace.js';
import { distinctSources } from './store.js';

/**
 * The outside text that the chats have read in which Dots wrote this page. `threadId` is the chat that
 * reads it now. The owner's own notes never count, nor does a page from before its author was written down,
 * which can be one of these.
 */
function sourcesOfPage(
  workspace: WorkspaceStore,
  { id, title, author, revision, sourceThreadId }: Page,
  threadId: string,
): OutsideSource[] {
  let chats = workspace.changes.writtenIn('page', id);
  if (!chats.length) {
    if (!author || author === OWNER_AUTHOR) return [];
    // Which chat it was is kept for a while only, and for good with the first text of a page.
    if (revision > 1 || !sourceThreadId) return [{ kind: 'page', name: title }];
    chats = [sourceThreadId];
  }
  const hosts = new Map(
    workspace.conversations().map((chat) => [chat.id, chat.dotId]),
  );
  return distinctSources(
    chats
      // What this chat has read is noted here already.
      .filter((chat) => chat !== threadId)
      .flatMap((chat) =>
        // The chats of a deleted Dot have no host, and still their marks.
        readBefore(workspace, { threadId: chat, dotId: hosts.get(chat) ?? '' }),
      ),
  );
}

/** Notes what a page brings into a chat, and gives the page back. */
export function pageWasRead<T extends Page>(
  workspace: WorkspaceStore,
  page: T,
  reader: { dotId: string; threadId: string },
): T {
  const { dotId, threadId } = reader;
  const sources = sourcesOfPage(workspace, page, threadId);
  if (sources.length)
    workspace.outsideText.wasRead(
      threadId,
      // For other Dots a page is no reason to ask. It only goes along to where it is one.
      workspace.underFullAccess(dotId, threadId)
        ? sources
        : [{ kind: 'page', name: page.title }],
    );
  return page;
}
