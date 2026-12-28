// The last line of a chat, as the sidebar shows it under a Dot's name.
import type { Message } from '@ag-ui/client';
import { readableAttachments } from '../shared/attachments.js';
import { replyAsMarkdown } from '../shared/reply-parts/as-text.js';
import { TURN_SOURCES } from '../shared/types.js';
import { isVoiceReceiptPrompt } from '../shared/voice-receipt.js';

const PREVIEW_CHARS = 140;

/** Markdown as one plain line: the words stay, the marks go. */
function plainLine(text: string): string {
  return (
    readableAttachments(text)
      .replace(/```[^\n]*\n?/g, ' ')
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/^\s*(?:#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
      // The line under the names of a table.
      .replace(/^[ \t|:-]+$/gm, '')
      .replace(/\*\*|__|~~|`|\|/g, '')
      .replace(/\s+/g, ' ')
      .trim()
  );
}

/** FullDots wrote this prompt, for example of scheduled work. From Slack or Telegram it is the owner's. */
function ownPrompt(message: Message): boolean {
  if (message.role !== 'user') return false;
  const source = (message.metadata as { source?: unknown } | undefined)?.source;
  return (
    isVoiceReceiptPrompt(message) ||
    (source !== 'channel' && TURN_SOURCES.some((known) => known === source))
  );
}

/** What was said last, by the owner ("You: …") or a Dot; empty when nobody wrote anything yet. */
export function chatPreview(messages: readonly Message[]): string {
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index]!;
    const { role, content } = message;
    if (
      ownPrompt(message) ||
      (role !== 'user' && role !== 'assistant') ||
      typeof content !== 'string'
    )
      continue;
    // The start is enough: a long reply is not worth cleaning whole.
    const start = content.slice(0, 2000);
    const line = plainLine(
      role === 'assistant' ? replyAsMarkdown(start) : start,
    );
    if (line)
      return (role === 'user' ? `You: ${line}` : line).slice(0, PREVIEW_CHARS);
  }
  return '';
}
