// Opens an export in the browser: the ZIP as it was downloaded, or the conversations.json inside it.
// Only that part of the ZIP is read, however many pictures it holds, and nothing is uploaded.
import {
  ImportFileError,
  parseExport,
  type ParsedExport,
} from '../../shared/chat-import';

const MB = 1024 * 1024;
/** Text of all chats together. A browser cannot hold much more than this in one piece. */
export const EXPORT_MAX_BYTES = 400 * MB;
const DIRECTORY_MAX_BYTES = 64 * MB;
const END_SIGNATURE = 0x06054b50;
const ENTRY_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
/** The end record, with the longest comment a ZIP can have. */
const END_MAX_BYTES = 22 + 0xffff;
/** ChatGPT splits a large export into conversations-000.json, conversations-001.json, … */
const CHATS_FILE = /(?:^|\/)conversations(?:-\d+)?\.json$/i;

const damaged = () =>
  new ImportFileError(
    'This ZIP is damaged or not complete. Download the export again.',
  );
const tooLarge = () =>
  new ImportFileError(
    `The chats in this file are larger than ${EXPORT_MAX_BYTES / MB} MB, which is more than FullDots can read. Nothing was imported.`,
  );

const view = async (blob: Blob) => new DataView(await blob.arrayBuffer());

interface Entry {
  name: string;
  method: number;
  packed: number;
  size: number;
  offset: number;
}

async function entries(file: Blob): Promise<Entry[]> {
  const tail = await view(file.slice(Math.max(0, file.size - END_MAX_BYTES)));
  let end = tail.byteLength - 22;
  while (end >= 0 && tail.getUint32(end, true) !== END_SIGNATURE) end -= 1;
  if (end < 0) throw damaged();
  const size = tail.getUint32(end + 12, true);
  const start = tail.getUint32(end + 16, true);
  if (start === 0xffffffff || size > DIRECTORY_MAX_BYTES)
    throw new ImportFileError(
      'This ZIP is too large to read here. Unpack it and choose the conversations.json inside it.',
    );
  if (start + size > file.size) throw damaged();
  const directory = await view(file.slice(start, start + size));
  const found: Entry[] = [];
  let at = 0;
  while (at + 46 <= directory.byteLength) {
    if (directory.getUint32(at, true) !== ENTRY_SIGNATURE) throw damaged();
    const nameLength = directory.getUint16(at + 28, true);
    const next =
      at +
      46 +
      nameLength +
      directory.getUint16(at + 30, true) +
      directory.getUint16(at + 32, true);
    if (next > directory.byteLength) throw damaged();
    found.push({
      name: new TextDecoder().decode(
        new Uint8Array(directory.buffer, at + 46, nameLength),
      ),
      method: directory.getUint16(at + 10, true),
      packed: directory.getUint32(at + 20, true),
      size: directory.getUint32(at + 24, true),
      offset: directory.getUint32(at + 42, true),
    });
    at = next;
  }
  return found;
}

async function unpack(file: Blob, entry: Entry, left: number): Promise<Blob> {
  const header = await view(file.slice(entry.offset, entry.offset + 30));
  if (
    header.byteLength < 30 ||
    header.getUint32(0, true) !== LOCAL_SIGNATURE ||
    (entry.method !== 0 && entry.method !== 8)
  )
    throw damaged();
  const start =
    entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const data = file.slice(start, start + entry.packed);
  if (entry.method === 0) return data;
  const reader = data
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read().catch(() => {
      throw damaged();
    });
    if (done) return new Blob(chunks);
    // What the ZIP says about its size is not to be trusted.
    total += value.byteLength;
    if (total > left) {
      await reader.cancel().catch(() => {});
      throw tooLarge();
    }
    chunks.push(value);
  }
}

async function chatFiles(file: Blob): Promise<Blob[]> {
  const signature = await view(file.slice(0, 4));
  const zipped =
    signature.byteLength === 4 &&
    signature.getUint32(0, true) === LOCAL_SIGNATURE;
  if (!zipped) {
    if (file.size > EXPORT_MAX_BYTES) throw tooLarge();
    return [file];
  }
  const found = (await entries(file)).filter(({ name }) =>
    CHATS_FILE.test(name),
  );
  if (!found.length)
    throw new ImportFileError(
      'There is no conversations.json in this ZIP, so it is not a chat export from ChatGPT or Claude.',
    );
  let left = EXPORT_MAX_BYTES;
  const files: Blob[] = [];
  for (const entry of found) {
    if (entry.size > left) throw tooLarge();
    const data = await unpack(file, entry, left);
    left -= data.size;
    files.push(data);
  }
  return files;
}

export async function readExport(file: Blob): Promise<ParsedExport> {
  if (!file.size) throw new ImportFileError('This file is empty.');
  const chats: unknown[] = [];
  for (const part of await chatFiles(file)) {
    let value: unknown;
    try {
      value = JSON.parse(await part.text());
    } catch {
      throw new ImportFileError(
        'This file is damaged or not a chat export. Choose the ZIP you got from ChatGPT or Claude, or the conversations.json inside it.',
      );
    }
    // Anything but a list is not an export; parseExport says so.
    if (!Array.isArray(value)) return parseExport(value);
    for (const chat of value as unknown[]) chats.push(chat);
  }
  return parseExport(chats);
}
