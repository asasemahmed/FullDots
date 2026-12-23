/** Who wrote a page's text: the owner, or a Dot (its id). Null for text from before this was recorded. */
export type PageAuthor = string | null;
export const OWNER_AUTHOR = 'owner';

/** An earlier text of a page. The current one is the page itself. */
export interface PageVersion {
  id: string;
  pageId: string;
  /** The page's revision while it had this text. */
  revision: number;
  title: string;
  /** The first part of the text, on one line. The full text is loaded when a version is opened. */
  preview: string;
  author: PageAuthor;
  /** When this text was last saved. */
  savedAt: number;
}
export type PageVersionText = PageVersion & { content: string };

/** How many earlier versions a page keeps; the oldest are removed first. */
export const PAGE_VERSIONS_MAX = 50;
