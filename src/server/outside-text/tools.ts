// Which tools bring in text that somebody else wrote, and which take something out of FullDots. Both are
// decided by the tool and its arguments, never by what the Dot says about them.
import { splitAttachments } from '../../shared/attachments.js';
import { ASK_SPACE_FILE } from '../../shared/file-reader.js';
import { SEARCH_IMAGES } from '../../shared/pictures.js';
import type { OutsideSource } from '../../shared/outside-text.js';
import type { RuleCategory } from '../../shared/rules.js';
import { mcpToolName } from '../../shared/step-label.js';
import { startsReading } from '../action-words.js';
import {
  categoriesOf,
  connectorToolPart,
  getsFromWeb,
  nameWords,
  readsFromGitHub,
  reachesOut,
  type ClassifyInput,
} from '../approvals.js';
import {
  composioParts,
  composioSlug,
  isComposioTool,
} from '../composio-approval.js';
import { LINK, linksIn } from '../fact-check.js';
import { mayChange } from '../receipt/lines.js';
import { siteName } from '../site-name.js';

type Action = Pick<
  ClassifyInput,
  'tool' | 'args' | 'mcp' | 'element' | 'focus' | 'latestElements'
>;

const OWN_MACHINE = /^(?:localhost|127\.|\[::1\]$)/;
const websites = (
  links: readonly string[],
  kind: OutsideSource['kind'] = 'website',
): OutsideSource[] =>
  [...new Set(links.map(siteName))]
    .filter((name) => name && !OWN_MACHINE.test(name))
    .map((name) => ({ kind, name }));

const isConnector = (tool: string) =>
  tool.startsWith('mcp__') || isComposioTool(tool);
const connectorName = (tool: string) =>
  isComposioTool(tool)
    ? composioParts(composioSlug(tool)).app
    : (mcpToolName(tool)?.connector ?? tool);

/**
 * True for `list_messages`, and for `slack_list_messages` of the connector "slack": it brings text back,
 * although "message" is also a word of tools that send.
 */
function bringsBack(tool: string, mcp: Action['mcp']): boolean {
  if (isComposioTool(tool))
    return startsReading(composioParts(composioSlug(tool)).action);
  const words = nameWords(mcp?.name ?? connectorToolPart(tool)).toLowerCase();
  const own = `${nameWords(mcpToolName(tool)?.connector ?? '').toLowerCase()} `;
  return (
    startsReading(words) ||
    (words.startsWith(own) && startsReading(words.slice(own.length)))
  );
}

/** The words after `curl` or `wget`, up to the end of that command. */
const WEB_COMMANDS = /(?<![\w.-])(?:curl|wget)(?:\.exe)?["']?\s([^;|&\n]*)/g;
/** Their options whose value can look like a website: a file to write or to send, a name, a header. */
const TAKES_VALUE =
  /^(?:-[A-Za-z]*[oOTPKbcdDeEFHuUAxmw]|--(?:output(?:-document|-file|-dir)?|directory-prefix|upload-file|config|cookie(?:-jar)?|data(?:-\w+)?|json|form(?:-string)?|header|dump-header|user(?:-agent)?|referer|cert|key|cacert|proxy|resolve|connect-to|post-(?:data|file)|body-(?:data|file)|input-file|max-time|write-out|request|method))$/;
const BARE_ADDRESS =
  /^(?:(?:[\w-]{1,63}\.){1,8}[a-z]{2,24}|(?:\d{1,3}\.){3}\d{1,3})(?::\d{1,5})?(?:[/?#]|$)/i;

/** The websites that `curl` and `wget` get when they stand there without https://. */
function bareWebsites(command: string): string[] {
  if (!getsFromWeb(command)) return [];
  return [...command.matchAll(WEB_COMMANDS)].flatMap(([, rest = '']) => {
    const words = (rest.match(/"[^"]*"|'[^']*'|\S+/g) ?? []).map((word) =>
      word.replace(/^["']+|["']+$/g, ''),
    );
    return words.filter(
      (word, index) =>
        BARE_ADDRESS.test(word) &&
        !linksIn(word, LINK).length &&
        !TAKES_VALUE.test(words[index - 1] ?? ''),
    );
  });
}

/** Anybody can write an issue or a comment. */
const GITHUB: OutsideSource = { kind: 'command', name: 'gh' };

/** Files on the computer can be the Dot's own, so reading one is not a mark. See fileSource. */
const COMPUTER_FILES = /^computer_files_/;

/**
 * Where the text in the result of a tool came from. The answer to an action, such as "sent", is not
 * something to read. `page` is the page that is open in the browser once the tool has run.
 */
export function sourcesOf(action: Action, page?: string): OutsideSource[] {
  const { tool, args, mcp } = action;
  if (isConnector(tool))
    return mayChange(tool, mcp) &&
      !bringsBack(tool, mcp) &&
      categoriesOf(action).length
      ? []
      : [{ kind: 'connector', name: connectorName(tool) }];
  if (['search_web', 'computer_search', SEARCH_IMAGES].includes(tool))
    return [{ kind: 'web_search', name: '' }];
  if (tool === 'read_public_page') return websites([String(args.url ?? '')]);
  if (tool === 'computer_exec') {
    const command = String(args.command ?? '');
    return [
      ...websites(linksIn(command, LINK)),
      ...websites(bareWebsites(command), 'command'),
      ...(readsFromGitHub(command) ? [GITHUB] : []),
    ];
  }
  if (tool.startsWith('desktop_')) return [{ kind: 'desktop', name: '' }];
  if (tool.startsWith('computer_') && !COMPUTER_FILES.test(tool) && page)
    return websites([page]);
  return [];
}

const READS_FILES = new Set([
  'computer_files_read',
  'read_space_file',
  ASK_SPACE_FILE,
]);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
function parsed(value: unknown): Record<string, unknown> {
  try {
    const found = typeof value === 'string' ? JSON.parse(value) : value;
    return isRecord(found) ? found : {};
  } catch {
    return {};
  }
}
const aFile = (path: unknown): OutsideSource => ({
  kind: 'file',
  name: String(path ?? '')
    .split(/[\\/]/)
    .at(-1)!
    .slice(0, 200),
});

/** The file a tool has read. */
export function fileSource(
  tool: string,
  args: unknown,
  result: unknown,
): OutsideSource[] {
  if (!READS_FILES.has(tool)) return [];
  const { error, name, file } = parsed(result);
  if (error !== undefined) return [];
  const asked = parsed(args);
  return [aFile(name ?? file ?? asked.name ?? asked.path)];
}

type StoredMessages = readonly {
  role: string;
  content?: unknown;
  toolCalls?: { id: string; function: { name: string; arguments: string } }[];
  toolCallId?: string;
}[];

/** The files a conversation holds already: attached by the owner, or read before FullDots noted that. */
export function filesInChat(messages: StoredMessages): OutsideSource[] {
  const calls = new Map(
    messages.flatMap(({ toolCalls }) =>
      (toolCalls ?? []).map((call) => [call.id, call.function] as const),
    ),
  );
  return messages.flatMap(({ role, content, toolCallId }) => {
    if (role === 'user' && typeof content === 'string')
      return splitAttachments(content).files.map(({ name }) => aFile(name));
    const call = role === 'tool' && calls.get(toolCallId ?? '');
    return call ? fileSource(call.name, call.arguments, content) : [];
  });
}

/** Programs that talk to another machine, wherever they stand in a command. */
const NETWORK =
  /(?:^|[\s;|&(`])(?:curl|wget|ssh|scp|sftp|rsync|ftp|nc|ncat|netcat|telnet|gh|git\s+(?:\S+\s+)*push)\b/;
const LEAVES: ReadonlySet<RuleCategory> = new Set<RuleCategory>([
  'send_messages',
  'publish',
  'spend_money',
]);

/**
 * True for an action that can carry something out of FullDots. With `full` access nothing else asks about a
 * command, so it is read more closely.
 */
export function sendsOut(action: Action, full = false): boolean {
  const { tool, args, mcp } = action;
  if (isConnector(tool)) return mayChange(tool, mcp);
  if (tool === 'computer_exec') {
    const command = String(args.command ?? '');
    return (
      NETWORK.test(command) ||
      linksIn(command, LINK).length > 0 ||
      (full && reachesOut(command)) ||
      categoriesOf(action).some((category) => LEAVES.has(category))
    );
  }
  // An ordinary click is how a page is read; one on Send or Pay is not.
  return (
    tool.startsWith('computer_') &&
    categoriesOf(action).includes('risky_clicks')
  );
}

/** Commands of `gh` that only show something, each up to its end or to what the shell puts in. */
const LOOKS_AT_GITHUB =
  /(^|[;&|\n])[ \t]*gh\s+(?:(?:issue|pr|release|run|gist)\s+(?:view|list|status|diff|checks|watch)|search\s+[a-z]+)(?=\s|$)[^;&|\n`$()<>]*/g;

/**
 * What of the outside text is a reason to ask before this action. A Dot looks at one thing on GitHub after
 * the other, and that takes nothing to anybody who wrote there.
 */
export function reasonsToAsk(
  { tool, args }: Action,
  outside: OutsideSource[],
): OutsideSource[] {
  const command = String(args.command ?? '');
  const rest = command.replace(LOOKS_AT_GITHUB, '$1');
  return tool === 'computer_exec' &&
    rest !== command &&
    !linksIn(command, LINK).length &&
    !sendsOut({ tool, args: { command: rest } }, true)
    ? outside.filter(
        ({ kind, name }) => kind !== GITHUB.kind || name !== GITHUB.name,
      )
    : outside;
}

/** A longer text can hold what the Dot knows; a name or a search is shorter. */
const TEXT_LONG = 80;
/** An address that says more than which page to open: it has a query, or it is long. */
const saysMore = (address: string) =>
  /[?#]./.test(address) || address.length > TEXT_LONG;

/**
 * True for a text typed into a page that is long or has several lines. A page can read it without a click
 * on Send, so this counts for a Dot with Full access, which is not asked about ordinary fields.
 */
export function typesMuch({ tool, args }: Action): boolean {
  const text = String(args.text ?? '').trim();
  return (
    tool === 'computer_type' && (text.length > TEXT_LONG || /[\r\n]/.test(text))
  );
}

/**
 * True for a call that opens an address the Dot read nowhere and that can hold what it knows. To open a
 * page is to read, so this counts only for a Dot with Full access, which can read everything.
 */
export function opensUnread(
  { tool, args }: Action,
  unread: (link: string) => boolean,
): boolean {
  if (
    !isConnector(tool) &&
    !['computer_navigate', 'read_public_page'].includes(tool)
  )
    return false;
  const texts = isConnector(tool)
    ? linksIn(args, /https?:\/\/[^\s"'<>]+/giu)
    : [String(args.url ?? '')];
  return texts.some((address) => {
    // A link ends at a bracket, and what comes after that could hold something too.
    const [link = address] = address.match(LINK) ?? [];
    return (
      saysMore(address.slice(link.length)) || (saysMore(link) && unread(link))
    );
  });
}

/** The same for everything that its tools brought in. */
export const readInChat = (messages: StoredMessages): OutsideSource[] => [
  ...filesInChat(messages),
  ...messages.flatMap(({ toolCalls }) =>
    (toolCalls ?? []).flatMap(({ function: { name, arguments: given } }) => {
      const args = parsed(given);
      return sourcesOf(
        { tool: name, args },
        typeof args.url === 'string' ? args.url : undefined,
      );
    }),
  ),
];
