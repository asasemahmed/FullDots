// Reading the chats out of an export from ChatGPT or Claude. Text only: files, pictures, hidden
// messages, reasoning and tool calls stay out. Everything here is somebody else's file, so nothing
// about its shape is taken for granted.

export const IMPORT_SOURCES = ['chatgpt', 'claude'] as const;
export type ImportSource = (typeof IMPORT_SOURCES)[number];
export const IMPORT_SOURCE_NAMES: Record<ImportSource, string> = {
  chatgpt: 'ChatGPT',
  claude: 'Claude',
};
/** The id of an imported message says where it came from, also in a branch of the chat. */
export const importedId = (source: ImportSource, id: string) =>
  `imported-${source}-${id}`;
export const importedFrom = (id: string): ImportSource | undefined =>
  IMPORT_SOURCES.find((source) => id.startsWith(importedId(source, '')));

export const IMPORT_TITLE_MAX = 120;
/** Characters of one chat. A longer one is not offered: no model could go on with it. */
export const IMPORT_CHAT_CHARS = 2_000_000;
export const IMPORT_MESSAGES_MAX = 10_000;
/** Chats in one request. */
export const IMPORT_BATCH_MAX = 20;

export interface ImportMessage {
  role: 'user' | 'assistant';
  text: string;
}
export interface ImportChat {
  /** The chat's id in the other assistant, so the same chat is never saved twice. */
  sourceId: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: ImportMessage[];
}
export interface ParsedExport {
  source: ImportSource;
  /** Newest first. */
  chats: ImportChat[];
  /** Chats without any text, or too long to keep. */
  leftOut: number;
}

export class ImportFileError extends Error {}

type Fields = Record<string, unknown>;
const fields = (value: unknown): Fields =>
  value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Fields)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** At most `max` characters, never half of an emoji. */
function cut(value: string, max: number): string {
  let result = '';
  for (const char of value) {
    if (result.length + char.length > max) break;
    result += char;
  }
  return result;
}

/** Seconds since 1970 (ChatGPT) or an ISO date (Claude), in ms. */
function time(value: unknown): number | undefined {
  const ms =
    typeof value === 'number'
      ? value * 1000
      : typeof value === 'string'
        ? Date.parse(value)
        : NaN;
  return ms > 0 && ms < 8.64e15 ? Math.round(ms) : undefined;
}

const fileNote = (names: string[]) =>
  names.map((name) => `[File not imported${name && `: ${name}`}]`).join('\n');

function chatGptMessage(value: unknown): ImportMessage | undefined {
  const message = fields(value);
  const role = fields(message.author).role;
  if (role !== 'user' && role !== 'assistant') return undefined;
  const metadata = fields(message.metadata);
  if (metadata.is_visually_hidden_from_conversation) return undefined;
  // What the assistant sent to one of its tools, not to the person.
  if (role === 'assistant' && (message.recipient ?? 'all') !== 'all')
    return undefined;
  const content = fields(message.content);
  if (
    content.content_type !== 'text' &&
    content.content_type !== 'multimodal_text'
  )
    return undefined;
  const parts = list(content.parts);
  const files = list(metadata.attachments).map((file) =>
    text(fields(file).name),
  );
  // A voice chat keeps the words beside the recording; only the words matter here.
  const words = parts.flatMap((part) =>
    typeof part === 'string'
      ? [part]
      : fields(part).content_type === 'audio_transcription'
        ? [text(fields(part).text)]
        : [],
  );
  const pictures = parts.filter(
    (part) =>
      typeof part !== 'string' &&
      !text(fields(part).content_type).includes('audio'),
  ).length;
  return {
    role,
    text: [
      words
        .join('\n')
        // Marks of its own web citations, which mean nothing outside ChatGPT.
        .replace(/\u{e200}[^\u{e201}]*\u{e201}/gu, ''),
      fileNote(files.length ? files : Array<string>(pictures).fill('')),
    ]
      .map((part) => part.trim())
      .filter(Boolean)
      .join('\n\n'),
  };
}

/** The branch that was open last: from `current_node` up through the parents. */
function chatGptMessages(chat: Fields): ImportMessage[] {
  const nodes = fields(chat.mapping);
  let id =
    text(chat.current_node) ||
    (Object.keys(nodes).findLast(
      (key) => !list(fields(nodes[key]).children).length,
    ) ??
      '');
  const seen = new Set<string>();
  const messages: ImportMessage[] = [];
  while (id && Object.hasOwn(nodes, id) && !seen.has(id)) {
    seen.add(id);
    const node = fields(nodes[id]);
    const message = chatGptMessage(node.message);
    if (message?.text) messages.push(message);
    id = text(node.parent);
  }
  return messages.reverse();
}

function claudeMessages(chat: Fields): ImportMessage[] {
  return list(chat.chat_messages).flatMap((value) => {
    const message = fields(value);
    const role =
      message.sender === 'human'
        ? ('user' as const)
        : message.sender === 'assistant'
          ? ('assistant' as const)
          : undefined;
    if (!role) return [];
    const blocks = list(message.content)
      .map(fields)
      .filter((block) => block.type === 'text')
      .map((block) => text(block.text).trim())
      .filter(Boolean);
    const files = [...list(message.attachments), ...list(message.files)].map(
      (file) => text(fields(file).file_name),
    );
    const said = [
      blocks.length ? blocks.join('\n\n') : text(message.text).trim(),
      fileNote(files),
    ]
      .filter(Boolean)
      .join('\n\n');
    return said ? [{ role, text: said }] : [];
  });
}

export function parseExport(value: unknown): ParsedExport {
  const chats = list(value).map(fields);
  const source = chats.some((chat) => 'mapping' in chat)
    ? 'chatgpt'
    : chats.some((chat) => 'chat_messages' in chat)
      ? 'claude'
      : undefined;
  if (!source)
    throw new ImportFileError(
      Array.isArray(value) && !value.length
        ? 'There are no chats in this file.'
        : 'This is not a chat export from ChatGPT or Claude. Choose the ZIP you got from them, or the conversations.json inside it.',
    );
  const found = new Map<string, ImportChat>();
  let leftOut = 0;
  for (const chat of chats) {
    const sourceId = text(chat.conversation_id ?? chat.id ?? chat.uuid);
    const messages =
      source === 'chatgpt' ? chatGptMessages(chat) : claudeMessages(chat);
    const chars = messages.reduce((sum, item) => sum + item.text.length, 0);
    if (
      !sourceId ||
      sourceId.length > 200 ||
      !messages.length ||
      messages.length > IMPORT_MESSAGES_MAX ||
      chars > IMPORT_CHAT_CHARS
    ) {
      leftOut += 1;
      continue;
    }
    const createdAt = time(chat.create_time ?? chat.created_at);
    const updatedAt = time(chat.update_time ?? chat.updated_at) ?? createdAt;
    const title =
      text(chat.title ?? chat.name)
        .replace(/\s+/g, ' ')
        .trim() || messages[0]!.text.replace(/\s+/g, ' ').trim();
    found.set(sourceId, {
      sourceId,
      title: cut(title, IMPORT_TITLE_MAX),
      createdAt: createdAt ?? updatedAt ?? Date.now(),
      updatedAt: updatedAt ?? Date.now(),
      messages,
    });
  }
  return {
    source,
    chats: [...found.values()].sort((a, b) => b.updatedAt - a.updatedAt),
    leftOut,
  };
}
