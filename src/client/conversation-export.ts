// Downloads one conversation as Markdown or JSON, or copies its Markdown. Downloads all pages of a
// Space as a ZIP.
//
// The export routes sit behind the owner check, so this cannot be a plain <a href>: the request
// needs the session token in an Authorization header. The response is therefore fetched and
// handed to the browser as a Blob, the same way the page editor downloads a page.
import { ApiError, authHeaders } from './api';

/** What a chat's menu can do with its export. */
export type ExportAction = 'markdown' | 'json' | 'copy';

/**
 * The file name out of a Content-Disposition header. The UTF-8 form is preferred, because the
 * bare `filename` is an ASCII approximation of it.
 */
export function filenameFrom(header: string | null): string | undefined {
  if (!header) return undefined;
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (encoded)
    try {
      return decodeURIComponent(encoded[1]);
    } catch {
      // A malformed escape: fall back to the ASCII form below.
    }
  return /filename="([^"]+)"/i.exec(header)?.[1];
}

const conversationPath = (id: string, extension: 'md' | 'json') =>
  `/api/conversations/${encodeURIComponent(id)}/export.${extension}`;

async function fetchExport(path: string): Promise<Response> {
  const response = await fetch(path, { headers: authHeaders() });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      error?: string;
    };
    throw new ApiError(
      body.error ?? `Export failed (${response.status}).`,
      response.status,
    );
  }
  return response;
}

async function download(path: string, fallbackName: string): Promise<void> {
  const response = await fetchExport(path);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download =
    filenameFrom(response.headers.get('Content-Disposition')) ?? fallbackName;
  link.click();
  URL.revokeObjectURL(url);
}

/** Every page of a Space as Markdown files in one ZIP. */
export function downloadSpacePages(spaceId: string): Promise<void> {
  return download(
    `/api/spaces/${encodeURIComponent(spaceId)}/export.zip`,
    'Space.zip',
  );
}

/** The job times of a Space as a table. */
export function downloadWorkTimes(spaceId: string): Promise<void> {
  return download(
    `/api/spaces/${encodeURIComponent(spaceId)}/work-times.csv`,
    'Job times.csv',
  );
}

/** Puts the Markdown the download would hold on the clipboard. */
async function copyMarkdown(id: string): Promise<void> {
  // Browsers offer the clipboard only over HTTPS and on localhost.
  if (!navigator.clipboard)
    throw new Error(
      'This browser does not allow copying here. Use Export as Markdown instead.',
    );
  const text = await (await fetchExport(conversationPath(id, 'md'))).text();
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    throw new Error(
      'The browser refused to copy the chat. Use Export as Markdown instead.',
    );
  }
}

/** Runs one export action from a chat's menu. */
export function exportConversation(
  id: string,
  action: ExportAction,
): Promise<void> {
  if (action === 'copy') return copyMarkdown(id);
  const extension = action === 'json' ? 'json' : 'md';
  return download(conversationPath(id, extension), `conversation.${extension}`);
}
