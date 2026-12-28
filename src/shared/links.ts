// Every link from the app to its guides. The website has the same text as docs/, and is easier to read and search.
export const REPOSITORY = 'https://github.com/asasemahmed/FullDots';
const SITE = 'https://fulldots.asemahmed.com';

export const RELEASE_NOTES = `${SITE}/releases/`;
/** Where a problem is looked up first. The page ends with how to report one. */
export const PROBLEMS = `${SITE}/docs/problems/`;
/** The page of the website for a file in docs/, such as `docs/SETUP.md` for "setup"; the list of all guides without one. */
export const guide = (page = '', part = '') =>
  `${SITE}/docs/${page && `${page}/`}${part && `#${part}`}`;
