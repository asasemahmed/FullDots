// A small ZIP writer for downloads: deflated entries with UTF-8 names, all in memory. It covers what
// FullDots needs (a few thousand text files) and refuses what the plain format cannot hold.
import { crc32, deflateRawSync } from 'node:zlib';

export interface ZipEntry {
  /** Path inside the archive, with forward slashes. */
  name: string;
  data: Buffer;
  modifiedAt: number;
}

const VERSION = 20;
/** Names are UTF-8. */
const UTF8_FLAG = 0x0800;
const DEFLATE = 8;
/** Without this, `unzip` reads the names in an old DOS alphabet and garbles anything but ASCII. */
const MADE_ON_UNIX = 3;
/** An ordinary file its owner can write and others can read, in the upper half as Unix has it. */
const FILE_MODE = 0o100644 * 0x10000;
const MAX_16 = 0xffff;
const MAX_32 = 0xffffffff;

/** The date and time as ZIP stores them: local time, in steps of two seconds, from 1980 on. */
function dosTime(ms: number): { time: number; date: number } {
  const at = new Date(ms);
  const year = at.getFullYear();
  if (!(year >= 1980 && year <= 2107)) return { time: 0, date: 0x21 };
  return {
    time:
      (at.getHours() << 11) |
      (at.getMinutes() << 5) |
      Math.floor(at.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((at.getMonth() + 1) << 5) | at.getDate(),
  };
}

export function zip(entries: readonly ZipEntry[]): Buffer {
  if (entries.length >= MAX_16) throw new Error('Too many files for one ZIP.');
  const local: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.name, 'utf8');
    if (name.length > MAX_16) throw new Error('A file name is too long.');
    const packed = deflateRawSync(entry.data);
    const { time, date } = dosTime(entry.modifiedAt);
    // The fields both headers share, from "version needed" to the length of the extra field.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(VERSION, 0);
    shared.writeUInt16LE(UTF8_FLAG, 2);
    shared.writeUInt16LE(DEFLATE, 4);
    shared.writeUInt16LE(time, 6);
    shared.writeUInt16LE(date, 8);
    shared.writeUInt32LE(crc32(entry.data), 10);
    shared.writeUInt32LE(packed.length, 14);
    shared.writeUInt32LE(entry.data.length, 18);
    shared.writeUInt16LE(name.length, 22);
    const head = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
    local.push(head, shared, name, packed);
    // "Made by" goes first; comment length, disk, attributes and the offset follow.
    const made = Buffer.from([0x50, 0x4b, 0x01, 0x02, VERSION, MADE_ON_UNIX]);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(FILE_MODE, 6);
    if (offset > MAX_32) throw new Error('The ZIP is too large.');
    rest.writeUInt32LE(offset, 10);
    central.push(made, shared, rest, name);
    offset += head.length + shared.length + name.length + packed.length;
  }
  const directory = Buffer.concat(central);
  if (offset + directory.length > MAX_32)
    throw new Error('The ZIP is too large.');
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
