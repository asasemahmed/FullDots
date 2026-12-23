// All pages of a Space as Markdown files in one ZIP. Each file holds exactly the text of its page, as
// the download of a single page does. Subpages sit in a folder named after their page.
import { zip, type ZipEntry } from './zip.js';
import type { Page } from './pages.js';

type ExportPage = Pick<
  Page,
  'id' | 'parentId' | 'title' | 'content' | 'updatedAt'
>;

/** Deeper subpages go into the last folder, so a path stays short enough to unpack anywhere. */
const MAX_FOLDERS = 8;
const NAME_CHARS = 60;
/** Names Windows keeps for devices, with any extension. */
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)$/i;

/** A file name every platform accepts, built the same way as for the download of one page. */
export function safeName(title: string, fallback: string): string {
  const readable = title.replace(/[^\p{L}\p{M}\p{N} _-]/gu, '').trim();
  // By whole characters, so no name ends in half of one.
  const name = Array.from(readable).slice(0, NAME_CHARS).join('').trim();
  if (!name) return fallback;
  return RESERVED.test(name) ? `${name} page` : name;
}

/** The pages with their paths in the archive, parents before their subpages. */
export function spaceFiles(pages: readonly ExportPage[]): ZipEntry[] {
  const ids = new Set(pages.map((page) => page.id));
  const children = new Map<string | null, ExportPage[]>();
  for (const page of pages) {
    // A page whose parent is gone belongs to the top level.
    const parent =
      page.parentId && ids.has(page.parentId) ? page.parentId : null;
    const list = children.get(parent);
    if (list) list.push(page);
    else children.set(parent, [page]);
  }
  const files: ZipEntry[] = [];
  // Compared without case: Windows and macOS treat "Notes" and "notes" as one file.
  const taken = new Set<string>();
  const queue = (children.get(null) ?? []).map((page) => ({
    page,
    folders: [] as string[],
  }));
  for (const { page, folders } of queue) {
    const base = safeName(page.title, 'Untitled page');
    let name = base;
    const path = () => [...folders, name].join('/');
    for (let n = 2; taken.has(path().normalize().toLowerCase()); n++)
      name = `${base} (${n})`;
    taken.add(path().normalize().toLowerCase());
    files.push({
      name: `${path()}.md`,
      data: Buffer.from(page.content, 'utf8'),
      modifiedAt: page.updatedAt,
    });
    const inside = folders.length < MAX_FOLDERS ? [...folders, name] : folders;
    for (const child of children.get(page.id) ?? [])
      queue.push({ page: child, folders: inside });
  }
  return files;
}

export function exportSpace(
  name: string,
  pages: readonly ExportPage[],
): { zip: Buffer; filename: string } {
  return {
    zip: zip(spaceFiles(pages)),
    filename: `${safeName(name, 'Space')}.zip`,
  };
}
