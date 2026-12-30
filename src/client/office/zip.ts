// Word and Excel files are ZIP archives of XML. The browser unpacks the pieces itself.

/** One unpacked piece at most, so a small file cannot blow up the tab's memory. */
const PIECE_LIMIT = 60 * 1024 * 1024;

export type ReadPiece = (name: string) => Promise<Uint8Array | undefined>;

async function inflate(bytes: Uint8Array<ArrayBuffer>, limit: number) {
  const reader = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'))
    .getReader();
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new Error('The file is too large to show. Download it to open it.');
    }
    chunks.push(value);
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

/** Reads the archive's list of pieces; each piece is unpacked when it is asked for. */
export function openZip(
  bytes: Uint8Array<ArrayBuffer>,
  limit = PIECE_LIMIT,
): ReadPiece {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const broken = () => new Error('This file is damaged or locked.');
  // The list is found from a record at the end, which a comment of up to 64 KB may follow.
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw broken();
  const pieces = new Map<
    string,
    { method: number; size: number; at: number }
  >();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left--) {
    if (at + 46 > bytes.length || view.getUint32(at, true) !== 0x02014b50)
      throw broken();
    const nameLength = view.getUint16(at + 28, true);
    const name = new TextDecoder().decode(
      bytes.subarray(at + 46, at + 46 + nameLength),
    );
    pieces.set(name, {
      method: view.getUint16(at + 10, true),
      size: view.getUint32(at + 20, true),
      at: view.getUint32(at + 42, true),
    });
    at +=
      46 +
      nameLength +
      view.getUint16(at + 30, true) +
      view.getUint16(at + 32, true);
  }
  return async (name) => {
    const piece = pieces.get(name);
    if (!piece) return undefined;
    if (piece.at + 30 > bytes.length) throw broken();
    const start =
      piece.at +
      30 +
      view.getUint16(piece.at + 26, true) +
      view.getUint16(piece.at + 28, true);
    const data = bytes.slice(start, start + piece.size);
    if (piece.method === 0) return data;
    if (piece.method !== 8) throw broken();
    return inflate(data, limit);
  };
}
