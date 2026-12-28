// Finds email addresses and links in an action that the Dot never read anywhere: a model can make up
// one that looks right. Only what came from outside the Dot counts as read: the owner's messages and
// files, its instructions and notes, and tool results. What the Dot wrote itself does not, also when
// it comes back from a page or a form. The owner sees a mark on the approval; nothing is blocked.
import { changedArea, LIST_TOOLS } from '../shared/managing.js';
import { replyAsMarkdown } from '../shared/reply-parts/as-text.js';
import type { UnseenFact } from '../shared/types.js';

/** More would hide the action below them. */
const FACTS_SHOWN = 5;
/** Enough to find a close match, whatever the length of the conversation. */
const COMPARED_MAX = 2000;

// Every repeat is bounded and starts at a word, so a long line without spaces stays quick to read.
const EMAIL =
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}_][\p{L}\p{N}._%+-]{0,63}@(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}{2,24}/gu;
/** In what the Dot read, a site can also be written without https://. */
const ANY_LINK =
  /(?<![\p{L}\p{N}@._-])(?:https?:\/\/)?(?:[\p{L}\p{N}-]{1,63}\.){1,8}\p{L}{2,24}(?::\d{1,5})?(?:[/?#][^\s"'<>`\\)\]}]{0,2000})?/giu;
export const LINK =
  /(?:https?:\/\/|(?<![\p{L}\p{N}@./-])www\.)[^\s"'<>`\\)\]}]{1,2000}/giu;

/** One spelling for an address: without https://, www, a last slash or the punctuation after it. */
const plainLink = (link: string) => {
  const text = link
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/[.,;:!?*_]+$/, '')
    .replace(/\/+$/, '');
  const end = text.search(/[/?#]/);
  return end < 0
    ? text.toLowerCase()
    : text.slice(0, end).toLowerCase() + text.slice(end);
};
const siteOf = (link: string) => link.split(/[/?#]/)[0]!;

/** Every text inside a value; JSON inside a text keeps its escaped line breaks, which end a word. */
function* texts(value: unknown, depth = 0): Generator<string> {
  if (typeof value === 'string')
    yield value.replaceAll('\\/', '/').replace(/\\[nrt"]/g, ' ');
  else if (value && typeof value === 'object' && depth < 12)
    for (const item of Object.values(value)) yield* texts(item, depth + 1);
}
export const emailsIn = (value: unknown) =>
  [...texts(value)].flatMap((text) =>
    [...text.matchAll(EMAIL)].map(([found]) => found.toLowerCase()),
  );
export const linksIn = (value: unknown, pattern = ANY_LINK) =>
  [...texts(value)].flatMap((text) =>
    [...text.matchAll(pattern)].map(([found]) => found),
  );

/** How many letters differ; stops counting above `max`. */
function distance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let row = Array.from({ length: b.length + 1 }, (_, n) => n);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++)
      next[j] = Math.min(
        row[j]! + 1,
        next[j - 1]! + 1,
        row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    if (Math.min(...next) > max) return max + 1;
    row = next;
  }
  return row[b.length]!;
}
function closest(fact: string, seen: ReadonlySet<string>): string | undefined {
  let best: string | undefined;
  let left = Math.floor(Math.min(fact.length, 200) * 0.4);
  for (const candidate of [...seen].slice(-COMPARED_MAX)) {
    if (candidate.length > 300) continue;
    const far = distance(fact, candidate, left);
    if (far > left) continue;
    best = candidate;
    left = far - 1;
    if (left < 0) break;
  }
  return best;
}

/** Tools that open a page: a link that worked is a page the Dot has read. */
const OPENS = new Set(['computer_navigate', 'read_public_page']);
/** Tools that send what was typed into the page before. */
const SENDS = new Set(['computer_click', 'computer_key', 'computer_type']);

export class FactLog {
  private emails = new Set<string>();
  private links = new Set<string>();
  /** What the Dot came up with itself, so a form or a page that shows it again proves nothing. */
  private own = new Set<string>();
  /** Typed into the open page and not sent yet. */
  private typed: UnseenFact[] = [];

  private add(fact: string, seen: Set<string>) {
    // Newest last: closest() looks at the end of a long list.
    seen.delete(fact);
    seen.add(fact);
  }
  private addLink(link: string) {
    const plain = plainLink(link);
    this.add(siteOf(plain), this.links);
    this.add(plain, this.links);
  }

  /** Something from outside the Dot: a message of the owner, a file, its instructions. */
  read(value: unknown) {
    for (const email of emailsIn(value)) this.add(email, this.emails);
    for (const link of linksIn(value)) this.addLink(link);
  }

  /** An answer by a click. Its words are those of the reply, except for what the owner filled in. */
  readAnswer(value: unknown, reply: unknown) {
    const emails = new Set(emailsIn(reply));
    const links = new Set(linksIn(reply).map(plainLink));
    for (const email of emailsIn(value))
      if (!emails.has(email)) this.add(email, this.emails);
    for (const link of linksIn(value))
      if (!links.has(plainLink(link))) this.addLink(link);
  }

  /** A finished tool call: its result counts, except for what the Dot put in. */
  result(tool: string, args: unknown, output: unknown, ok = true) {
    // Its routines hold what it wrote itself, maybe in another chat.
    if (LIST_TOOLS.includes(tool) || changedArea(tool)) return;
    const result = parsed(output);
    const written = this.unseen(tool, args, false);
    if (OPENS.has(tool) && ok) {
      for (const link of linksIn(args, LINK)) this.addLink(link);
      this.typed = [];
    }
    if (tool === 'computer_type') this.typed.push(...written);
    for (const fact of written) this.own.add(fact.text);
    // The web search repeats the query beside what it found; only the findings say something.
    const search =
      tool === 'search_web' && !!result && typeof result === 'object';
    const found = search ? (result as { results?: unknown }).results : result;
    for (const email of emailsIn(found))
      if (search || !this.own.has(email)) this.add(email, this.emails);
    for (const link of linksIn(found))
      if (search || !this.own.has(plainLink(link))) this.addLink(link);
  }

  /** The addresses and links of an action that were not read anywhere, with the closest one that was. */
  unseen(tool: string, args: unknown, typed = true): UnseenFact[] {
    const facts = new Map<string, UnseenFact>();
    if (typed && SENDS.has(tool))
      for (const fact of this.typed) facts.set(fact.text, fact);
    const note = (
      kind: UnseenFact['kind'],
      text: string,
      seen: Set<string>,
    ) => {
      if (seen.has(text) || facts.has(text)) return;
      const near = closest(text, seen);
      facts.set(text, { kind, text, ...(near ? { closest: near } : {}) });
    };
    for (const email of emailsIn(args)) note('email', email, this.emails);
    for (const link of linksIn(args, LINK))
      note('link', plainLink(link), this.links);
    return [...facts.values()].slice(0, FACTS_SHOWN);
  }
}

interface StoredMessage {
  id?: string;
  role: string;
  content?: unknown;
  metadata?: unknown;
  toolCalls?: { id: string; function: { name: string; arguments: string } }[];
  toolCallId?: string;
}
const parsed = (text: unknown): unknown => {
  if (typeof text !== 'string') return text;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
};

/** Everything a conversation holds that the Dot has read, oldest first. */
export function factsOf(
  messages: readonly StoredMessage[],
  known: readonly unknown[] = [],
): FactLog {
  const log = new FactLog();
  for (const item of known) log.read(item);
  const calls = new Map<string, { name: string; args: unknown }>();
  for (const [index, message] of messages.entries()) {
    if (message.role === 'user') {
      const { source, dotWrote, pressed } = (message.metadata ?? {}) as {
        source?: unknown;
        dotWrote?: unknown;
        pressed?: unknown;
      };
      // These are the Dot's own words: the summary of its action, a routine it wrote, and its question
      // before the answer.
      if (source === 'approval' || dotWrote) continue;
      if (pressed) {
        const replies = messages
          .slice(0, index)
          .filter(({ role }) => role === 'assistant');
        const reply = replies.find(({ id }) => id === pressed);
        // Its reply is not here any more: any of them can have held these words.
        log.readAnswer(
          message.content,
          (reply ? [reply] : replies).flatMap(({ content }) =>
            // As the Dot wrote it, and as the owner saw it: a block can write an @ in other ways.
            typeof content === 'string'
              ? [content, replyAsMarkdown(content)]
              : [content],
          ),
        );
        continue;
      }
      log.read(
        source === 'question' && typeof message.content === 'string'
          ? message.content.replace(
              /^The owner (?:answered|archived) your question "(?:[^"\\]|\\.)*"/,
              '',
            )
          : message.content,
      );
    } else if (message.role === 'assistant')
      for (const call of message.toolCalls ?? [])
        calls.set(call.id, {
          name: call.function.name,
          args: parsed(call.function.arguments),
        });
    else if (message.role === 'tool') {
      const call = calls.get(message.toolCallId ?? '');
      log.result(call?.name ?? '', call?.args, parsed(message.content));
    }
  }
  return log;
}

/** "Not in anything Scout read: a@b.com (closest: a@c.com)", for a channel without cards. */
export const unseenText = (facts: readonly UnseenFact[]) =>
  facts
    .map(
      (fact) =>
        `${fact.text}${fact.closest ? ` (closest match: ${fact.closest})` : ''}`,
    )
    .join(', ');
