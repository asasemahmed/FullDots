// Files the owner attaches to a chat message: images and UTF-8 text files. The files are stored with
// the conversation; the message keeps one marker line per file, so its text stays a plain string that
// history, search, retry, branching and exports already understand. Shared by the page (which checks a
// file as it is picked) and the server (which checks it again and decides).

export const MAX_ATTACHMENTS = 5;
/** Model providers refuse images above 5 MB once they are base64, a third larger than the file. */
export const MAX_ATTACHED_IMAGE_BYTES = 3.5 * 1024 * 1024;
export const MAX_ATTACHED_TEXT_BYTES = 100 * 1024;
/** All text files of one message together. */
export const MAX_MESSAGE_TEXT_BYTES = 200 * 1024;

export type AttachmentKind = 'image' | 'text';

export interface ChatAttachment {
  id: string;
  name: string;
  kind: AttachmentKind;
  mediaType: string;
  size: number;
}

/** What a message says about one of its files. */
export interface AttachmentMarker {
  id: string;
  name: string;
  kind: AttachmentKind;
}

const IMAGE_EXTENSIONS: Record<string, readonly string[]> = {
  'image/png': ['png'],
  'image/jpeg': ['jpg', 'jpeg'],
  'image/gif': ['gif'],
  'image/webp': ['webp'],
};
const NAME_MAX = 120;

const extension = (name: string) => {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

/** Stored names always tell the kind: `checkAttachment` gives images a matching extension. */
export function attachmentKind(name: string): AttachmentKind {
  return Object.values(IMAGE_EXTENSIONS).some((known) =>
    known.includes(extension(name)),
  )
    ? 'image'
    : 'text';
}

/** The image type the bytes say they are; a file's name and claimed type are not trusted. */
function imageType(bytes: Uint8Array): string | undefined {
  const at = (offset: number, text: string) =>
    [...text].every(
      (char, index) => bytes[offset + index] === char.charCodeAt(0),
    );
  if (bytes[0] === 0x89 && at(1, 'PNG')) return 'image/png';
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg';
  if (at(0, 'GIF87a') || at(0, 'GIF89a')) return 'image/gif';
  if (at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
  return undefined;
}

/** Characters that would break the marker line or hide in a file name become spaces. */
function cleanName(raw: string): string {
  const name = Array.from(raw, (char) => {
    const code = char.codePointAt(0)!;
    const hidden =
      code < 32 ||
      (code >= 127 && code < 160) ||
      (code >= 0x200b && code <= 0x200f) ||
      (code >= 0x2028 && code <= 0x202e) ||
      (code >= 0x2066 && code <= 0x2069);
    return hidden || '[]\\/'.includes(char) ? ' ' : char;
  })
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
  if (Array.from(name).length <= NAME_MAX) return name || 'file';
  // Keep the extension: it says what the file is.
  const end = extension(name);
  const tail = end && end.length <= 10 ? `.${end}` : '';
  return `${Array.from(name)
    .slice(0, NAME_MAX - tail.length - 1)
    .join('')
    .trim()}…${tail}`;
}

export class AttachmentError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 413 = 400,
  ) {
    super(message);
  }
}

const mb = (bytes: number) => `${bytes / 1024 / 1024} MB`;
const kb = (bytes: number) => `${bytes / 1024} KB`;

/** What a file is, from its bytes. Throws an AttachmentError the owner can act on. */
export function checkAttachment(
  rawName: string,
  bytes: Uint8Array,
): Pick<ChatAttachment, 'name' | 'kind' | 'mediaType'> {
  const name = cleanName(rawName);
  if (!bytes.length) throw new AttachmentError(`${name} is empty.`);
  const mediaType = imageType(bytes);
  if (mediaType) {
    if (bytes.length > MAX_ATTACHED_IMAGE_BYTES)
      throw new AttachmentError(
        `${name} is too large. Images can be at most ${mb(MAX_ATTACHED_IMAGE_BYTES)}.`,
        413,
      );
    const extensions = IMAGE_EXTENSIONS[mediaType]!;
    return {
      name: extensions.includes(extension(name))
        ? name
        : `${name}.${extensions[0]}`,
      kind: 'image',
      mediaType,
    };
  }
  let text: string | undefined;
  try {
    // The page reads only the start of a large file, which may cut its last character in two.
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes, {
      stream: bytes.length > MAX_ATTACHED_TEXT_BYTES,
    });
  } catch {
    // Not UTF-8.
  }
  if (
    text === undefined ||
    text.includes('\0') ||
    attachmentKind(name) === 'image'
  )
    throw new AttachmentError(
      `${name} cannot be attached. Attach PNG, JPEG, GIF or WebP images, or text files saved as UTF-8.`,
    );
  if (bytes.length > MAX_ATTACHED_TEXT_BYTES)
    throw new AttachmentError(
      `${name} is too large. Text files can be at most ${kb(MAX_ATTACHED_TEXT_BYTES)}. Put larger files in a Space, where a Dot reads them in parts.`,
      413,
    );
  return { name, kind: 'text', mediaType: 'text/plain' };
}

const MARKER =
  /^\[([^\]\n]*)\]\(attachment:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\)$/;

function marker(line: string): AttachmentMarker | undefined {
  const match = MARKER.exec(line);
  return match
    ? { id: match[2]!, name: match[1]!, kind: attachmentKind(match[1]!) }
    : undefined;
}

/** The message as stored: the text, then one line per file. */
export function attachToMessage(
  text: string,
  files: readonly { id: string; name: string }[],
): string {
  if (!files.length) return text;
  const lines = files.map((file) => `[${file.name}](attachment:${file.id})`);
  return [...(text.trim() ? [text, ''] : []), ...lines].join('\n');
}

/** The other way round: the text without its marker lines, and the files they name. */
export function splitAttachments(content: string): {
  text: string;
  files: AttachmentMarker[];
} {
  if (!content.includes('](attachment:')) return { text: content, files: [] };
  const files: AttachmentMarker[] = [];
  const kept = content.split('\n').filter((line) => {
    const file = marker(line);
    if (file) files.push(file);
    return !file;
  });
  return files.length
    ? { text: kept.join('\n').trimEnd(), files }
    : { text: content, files };
}

/** The message as people read it outside the chat: in exports, search results and copies. */
export function readableAttachments(content: string): string {
  if (!content.includes('](attachment:')) return content;
  return content
    .split('\n')
    .map((line) => {
      const file = marker(line);
      return file ? `Attached file: ${file.name}` : line;
    })
    .join('\n');
}
