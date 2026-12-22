// One conversation as a downloadable Markdown or JSON file, for the owner's own records.
//
// It is built from the stored message list rather than from what the browser happens to be
// showing, so any conversation in the sidebar can be exported, open or not, and a tool result
// body is never copied.
import { Hono } from 'hono';
import type { Platform } from './platform.js';
import {
  exportConversationJson,
  exportConversationMarkdown,
  type ExportInput,
} from './conversation-export.js';

/** A header value is a byte string, so only the ASCII form may sit in `filename`. */
function contentDisposition(filename: string): string {
  const ascii = filename.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '');
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(filename)}`;
}

/** What both formats are written from, or undefined for a conversation that does not exist. */
function exportInput(platform: Platform, id: string): ExportInput | undefined {
  let thread;
  try {
    thread = platform.workspace.requireThread(id);
  } catch {
    return undefined;
  }
  const names = new Map(
    platform.workspace.dots().map((dot) => [dot.id, dot.name]),
  );
  // A reply that is still streaming is not stored yet, so this is the last stored change.
  const activity = platform.runner
    .listThreads()
    .find((entry) => entry.id === id)?.updatedAt;
  return {
    conversation: {
      id: thread.id,
      title: thread.title,
      dotId: thread.dotId,
      createdAt: thread.createdAt,
      updatedAt: activity ? Date.parse(activity) : null,
    },
    members: platform.workspace.threadMembers(id).map((dotId) => ({
      id: dotId,
      name: names.get(dotId) ?? 'Dot',
    })),
    authors: platform.runner.authors(id),
    messages: platform.runner.getThreadMessages(id),
  };
}

/** Mounted under /api, behind the owner and origin checks like every other route. */
export function exportRoutes(platform: Platform) {
  const app = new Hono();
  const missing = { error: 'Conversation not found.' };
  app.get('/conversations/:id/export.md', (c) => {
    const input = exportInput(platform, c.req.param('id'));
    if (!input) return c.json(missing, 404);
    const { markdown, filename } = exportConversationMarkdown(input);
    return new Response(markdown, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': contentDisposition(filename),
      },
    });
  });
  app.get('/conversations/:id/export.json', (c) => {
    const input = exportInput(platform, c.req.param('id'));
    if (!input) return c.json(missing, 404);
    const { json, filename } = exportConversationJson(input);
    return new Response(`${JSON.stringify(json, null, 2)}\n`, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Disposition': contentDisposition(filename),
      },
    });
  });
  return app;
}
