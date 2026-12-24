// What an action touches, read from its arguments by fixed rules: who gets it, which website, which
// folder and how much. Never from a model, and never from the Dot's own description. An argument with an
// unusual name is missed, so a request without a mark says nothing.
import { posix } from 'node:path';
import type { NewFactKind } from '../../shared/whats-new.js';
import { maskedArgs } from '../approvals.js';
import { COMPOSIO_TOOL_PREFIX } from '../composio-approval.js';
import { LINK, emailsIn, linksIn } from '../fact-check.js';

export interface ActionFact {
  kind: Exclude<NewFactKind, 'action'>;
  text: string;
  amount?: number;
}

type Args = Record<string, unknown>;
interface Leaf {
  /** The words of the argument's name: `recipient_email` is ["recipient", "email"]. */
  words: string[];
  value: string | number;
  /** The object the argument stands in. */
  among: Args;
}

const DEPTH_MAX = 12;
/** A longer value is a text and not a name. */
const NAME_MAX = 300;

const SENDER = new Set(['from', 'sender', 'author', 'organizer']);
const RECIPIENT = new Set(
  'to cc bcc recipient recipients attendee attendees invitee invitees guest guests email emails phone phones channel channels chat user users'.split(
    ' ',
  ),
);
const WEBSITE = new Set(
  'url uri link site website domain host webhook endpoint'.split(' '),
);
const FILE = new Set('path paths file files filepath filename'.split(' '));
const FOLDER = new Set('folder folders directory directories dir'.split(' '));
const AMOUNT = new Set(
  'amount price total sum budget cost fee cents'.split(' '),
);
/** Words at the end of a name that say what form a value has, not what it is. */
const FORM = new Set(
  'id ids name names address addresses number numbers list'.split(' '),
);

const wordsOf = (key: string) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
/** The word that says what an argument is: "channel" for `channel_id`. */
const topicOf = (words: string[]) => words.findLast((word) => !FORM.has(word));

function* leavesOf(
  value: unknown,
  words: string[] = [],
  among: Args = {},
  depth = 0,
): Generator<Leaf> {
  if (typeof value === 'string' || typeof value === 'number')
    yield { words, value, among };
  else if (Array.isArray(value) && depth < DEPTH_MAX)
    for (const item of value) yield* leavesOf(item, words, among, depth + 1);
  else if (value && typeof value === 'object' && depth < DEPTH_MAX)
    for (const [key, item] of Object.entries(value))
      yield* leavesOf(item, wordsOf(key), value as Args, depth + 1);
}

/** The addresses of a text that holds nothing else, such as "Anna <anna@a.com>, bo@b.com". */
function onlyAddresses(text: string): string[] {
  const parts = text.split(/[,;\n]/).filter((part) => part.trim());
  const plain = parts.map((part) =>
    part
      .trim()
      .replace(/^[^<>@]*<([^<>]*)>$/, '$1')
      .toLowerCase(),
  );
  return plain.every((part) => emailsIn(part)[0] === part) ? plain : [];
}

function recipientsIn({ words, value }: Leaf): string[] {
  if (words.some((word) => SENDER.has(word))) return [];
  const text = String(value).trim();
  const topic = topicOf(words);
  // A `reply_to` can be an address, and just as well the number of a message.
  if (!topic || !RECIPIENT.has(topic) || words.includes('reply'))
    return onlyAddresses(text);
  const emails = emailsIn(text);
  if (emails.length) return emails;
  // `to` is also the end of a time span or the currency to change into.
  const isName =
    topic !== 'to' ||
    /^(?:[#@]\S+|(?!\d{4}-\d\d-\d\d)\+?\d[\d ()-]{5,20})$/.test(text);
  return isName && text && text.length <= NAME_MAX ? [text] : [];
}

const siteOf = (link: string) => {
  try {
    return new URL(
      /^https?:\/\//i.test(link) ? link : `https://${link}`,
    ).hostname
      .replace(/^www\./, '')
      .replace(/\.$/, '');
  } catch {
    return '';
  }
};
function websitesIn({ words, value }: Leaf): string[] {
  const links = linksIn(value, LINK);
  const topic = topicOf(words);
  if (links.length) return links.map(siteOf).filter(Boolean);
  if (!topic || !WEBSITE.has(topic)) return [];
  return [siteOf(String(value))].filter((site) => site.includes('.'));
}

function foldersIn({ words, value }: Leaf): string[] {
  const text = String(value).trim().replaceAll('\\', '/');
  if (!text || text.length > NAME_MAX || /\n|:\/\//.test(text)) return [];
  const topic = topicOf(words);
  if (topic && FOLDER.has(topic)) return [posix.normalize(text)];
  if (!topic || !FILE.has(topic) || !text.includes('/')) return [];
  return [posix.dirname(posix.normalize(text))];
}

function amountIn({ words, value, among }: Leaf): ActionFact[] {
  if (!AMOUNT.has(words.at(-1) ?? '')) return [];
  if (!/^\d+(?:\.\d+)?$/.test(String(value))) return [];
  const currency = Object.entries(among).find(
    ([key, item]) => /currency/i.test(key) && typeof item === 'string',
  )?.[1] as string | undefined;
  const name = words.join(' ');
  return [
    {
      kind: 'amount',
      text: currency
        ? `${name} (${currency.slice(0, 10).toUpperCase()})`
        : name,
      amount: Number(value),
    },
  ];
}

/** Every fact once; of an amount the largest. */
function distinct(facts: Iterable<ActionFact>): ActionFact[] {
  const found = new Map<string, ActionFact>();
  for (const fact of facts) {
    const key = `${fact.kind} ${fact.text}`;
    if ((found.get(key)?.amount ?? -1) < (fact.amount ?? 0))
      found.set(key, fact);
  }
  return [...found.values()];
}

const CONNECTOR = new RegExp(`^(?:mcp__|${COMPOSIO_TOOL_PREFIX})`);

/**
 * The facts of an action. For a click or a key press that is only the website it happens on: what is
 * typed there can be hidden from the owner, so it must not show up here either.
 */
export function factsOf(tool: string, args: Args, page?: string): ActionFact[] {
  const website = (text: string): ActionFact => ({ kind: 'website', text });
  if (page) {
    const site = siteOf(page);
    return site ? [website(site)] : [];
  }
  if (tool === 'computer_exec')
    return distinct(
      linksIn(args.command, LINK).map(siteOf).filter(Boolean).map(website),
    );
  if (tool === 'computer_files_write' || tool === 'copy_computer_file_to_space')
    return foldersIn({
      words: ['path'],
      value: String(args.path),
      among: args,
    }).map((text) => ({ kind: 'folder', text }));
  if (!CONNECTOR.test(tool)) return [];
  return distinct(
    [...leavesOf(maskedArgs(tool, args))].flatMap((leaf) => [
      ...recipientsIn(leaf).map((text) => ({
        kind: 'recipient' as const,
        text,
      })),
      ...websitesIn(leaf).map(website),
      ...foldersIn(leaf).map((text) => ({ kind: 'folder' as const, text })),
      ...amountIn(leaf),
    ]),
  );
}

/**
 * The facts of an approval from before FullDots kept them, from the action as it was shown. Which
 * website a click was on is not in there.
 */
export function factsOfShown(tool: string, shown: string): ActionFact[] {
  if (tool === 'computer_exec') return factsOf(tool, { command: shown });
  const start = shown.indexOf('{');
  try {
    return factsOf(tool, JSON.parse(shown.slice(start)) as Args);
  } catch {
    return [];
  }
}
