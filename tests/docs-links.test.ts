// The guides are read on GitHub, on the website and from links inside the app. A renamed heading or a
// message that nobody shows any more breaks them without a sign, so this checks them all.
import { existsSync, globSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { guide, RELEASE_NOTES } from '../src/shared/links.js';

const root = path.join(import.meta.dirname, '..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const files = (...patterns: string[]) =>
  globSync(patterns, {
    cwd: root,
    exclude: (name) => ['node_modules', 'dist', 'out'].includes(name),
  }).map((file) => file.split(path.sep).join('/'));

const withoutCode = (text: string) =>
  text
    .replace(/^( *)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2 *$/gm, '')
    .replace(/(`+)(?!`)[\s\S]*?[^`]\1(?!`)/g, (code) =>
      code.replace(/[^\n]/g, ' '),
    );

/** The ids GitHub gives the headings of a file. */
const ids = new Map<string, Set<string>>();
function headings(file: string): Set<string> {
  const known = ids.get(file);
  if (known) return known;
  const found = new Set<string>();
  const text = read(file).replace(/^( *)(`{3,})[\s\S]*?^\1\2 *$/gm, '');
  for (const [, title = ''] of text.matchAll(/^#{1,6} +(.+?) *$/gm)) {
    const id = title
      .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{M}\p{N}\p{Pc}\- ]/gu, '')
      .replace(/ /g, '-');
    let unique = id;
    for (let i = 1; found.has(unique); i++) unique = `${id}-${i}`;
    found.add(unique);
  }
  ids.set(file, found);
  return found;
}

/** What is wrong with a link to a file of this repository; undefined when it is fine. */
function problem(target: string): string | undefined {
  const [file = '', id] = target.split('#');
  if (!existsSync(path.join(root, file))) return `${file} does not exist`;
  if (id && file.endsWith('.md') && !headings(file).has(id))
    return `${file} has no heading #${id}`;
  return undefined;
}

describe('links to the docs', () => {
  it('lead to a file and a heading that exist, in every guide', () => {
    const pages = files('*.md', '.github/*.md', 'docs/**/*.md', '*/**/*.md');
    expect(pages.length).toBeGreaterThan(25);
    const wrong = [...new Set(pages)].flatMap((page) => {
      const text = withoutCode(read(page));
      const links = [
        ...text.matchAll(/\]\(<?([^)\s>]+)>?(?: "[^"]*")?\)/g),
        ...text.matchAll(/(?:src|srcset|href)="([^"]+)"/g),
      ].map(([, link = '']) => link);
      return links
        .filter((link) => !/^(?:[a-z]+:|\/\/)/i.test(link))
        .flatMap((link) => {
          const target = link.startsWith('#')
            ? page + link
            : path.posix.join(path.posix.dirname(page), decodeURI(link));
          const why = problem(target);
          return why ? [`${page}: ${link} (${why})`] : [];
        });
    });
    expect(wrong).toEqual([]);
  });

  it('lead to a page of the website and a heading that exist, in the app', () => {
    // The website makes its pages from these files.
    const pages = new Map(
      files('docs/*.md', 'docs/guides/*.md').map((file) => [
        path.posix.basename(file, '.md').toLowerCase(),
        file,
      ]),
    );
    const source = files('src/**/*.{ts,tsx}', 'desktop/src/**/*.ts').filter(
      (file) => file !== 'src/shared/links.ts',
    );
    const links = source.flatMap((file) =>
      [
        ...read(file).matchAll(
          /\bguide\(\s*'([\w-]+)'(?:,\s*'([\w-]+)')?,?\s*\)/g,
        ),
      ].map(([, page = '', id]) => ({ file, page, id })),
    );
    expect(links.length).toBeGreaterThan(8);
    expect(
      links.flatMap(({ file, page, id }) => {
        const doc = pages.get(page);
        const why = doc ? problem(id ? `${doc}#${id}` : doc) : 'no such page';
        return why ? [`${file}: ${page} (${why})`] : [];
      }),
    ).toEqual([]);
    // Written in one place, src/shared/links.ts.
    expect(
      source.filter((file) =>
        /fulldots\.asemahmed\.com|FullDots\/(?:blob|tree)\/main/.test(
          read(file),
        ),
      ),
    ).toEqual([]);
  });

  it('lead from every guide to its page of the website', () => {
    const wrong = files('docs/*.md', 'docs/guides/*.md').filter((file) => {
      const page = path.posix.basename(file, '.md').toLowerCase();
      const url = page === 'changelog' ? RELEASE_NOTES : guide(page);
      return read(file).split('\n')[2] !== `[Read this on the website](${url})`;
    });
    expect(wrong).toEqual([]);
  });
});

it('quotes only messages that FullDots still shows', () => {
  const guide = read('docs/PROBLEMS.md');
  const models = guide.slice(
    guide.indexOf('## Models'),
    guide.indexOf('## Connectors'),
  );
  // The first column of the table. Capital words such as NAME stand for something that varies, and
  // the code fills in numbers and the names of settings.
  const messages = [...models.matchAll(/^\| (`.+?`(?: or `.+?`)*) +\|/gm)]
    .flatMap(([, cell = '']) => [...cell.matchAll(/`([^`]+)`/g)])
    .map(([, message = '']) => message)
    .filter((message) => !message.startsWith('HTTP '));
  expect(messages.length).toBeGreaterThan(18);
  const source = files('src/{server,shared,client}/**/*.{ts,tsx}')
    .map(read)
    .join('\n')
    // A long message is often written in parts.
    .replace(/['"`]\s*\+\s*['"`]/g, '')
    .replace(/\\(['"`])/g, '$1');
  const gone = messages.filter((message) =>
    message
      .split(
        /\b(?:NAME|HOST|ORIGIN|DOTS(?:, default model)?|MODEL_PROVIDERS_ALLOW_LAN|\d+)\b|[“”]/,
      )
      .some((part) => !source.includes(part.trim())),
  );
  expect(gone).toEqual([]);
});
