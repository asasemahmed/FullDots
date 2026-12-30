import { createHash } from 'node:crypto';
import type { ApprovalMode, ToolOverride } from '../shared/types.js';
import {
  isLocked,
  RULE_LABELS,
  type DotRules,
  type RuleCategory,
} from '../shared/rules.js';
import { changedArea } from '../shared/managing.js';
import { MESSAGE_DOT } from '../shared/writing.js';
import {
  DELETE_PROGRAMS,
  GITHUB_READS,
  NETWORK_PROGRAMS,
  SPEND_PROGRAMS,
  atPaymentHost,
  controlCategories,
  deletesBySql,
  deletesByWeb,
  deletesInDatabase,
  toolCategories,
} from './action-words.js';
import { SENSITIVE } from './computer-agent.js';
import {
  composioBaseLevel,
  composioExact,
  composioSlug,
  isComposioRead,
  isComposioTool,
  maskComposio,
} from './composio-approval.js';

export type ActionLevel = 'none' | 'write' | 'sensitive';

const SENSITIVE_WORDS =
  /send|submit|publish|post|buy|pay|order|checkout|delete|remove|confirm|transfer/i;
/** Button, link and field names that suggest an irreversible or outward-facing action. */
export const SENSITIVE_ACTION = {
  test: (name: string) =>
    SENSITIVE_WORDS.test(name) || controlCategories(name).length > 0,
};

export interface ElementIdentity {
  role: string;
  name: string;
}

export interface ClassifyInput {
  /** computer_click | computer_type | computer_select | computer_key | computer_exec | computer_files_write | mcp__* | create_space_page | edit_space_page | ... */
  tool: string;
  /** Zod-parsed (defaults applied) for computer/page tools; the raw object for MCP. */
  args: Record<string, unknown>;
  /** Resolved target for ref actions (undefined when unknown). */
  element?: ElementIdentity;
  /** Presumed focus for computer_key. */
  focus?: ElementIdentity;
  /** Latest snapshot of this turn. */
  latestElements?: ElementIdentity[];
  mcp?: McpToolMeta;
}

/** What the gate knows about a connector tool the Dot holds. */
export interface McpToolMeta {
  readOnly: boolean;
  destructive: boolean;
  override?: ToolOverride;
  /** The owner's "Treat as" choice: replaces the name heuristics for this tool. */
  category?: RuleCategory;
  /** The raw MCP tool name, for the category name heuristics. */
  name?: string;
}

export interface Classification {
  level: ActionLevel;
  gated: boolean;
  reason: string;
  /** A rule set to `never` covers the action: refuse it like a `deny` override, before anything runs. */
  denied?: true;
  /** The category whose rule decided, when a rule decided. */
  category?: RuleCategory;
}

const METHOD = '(POST|PUT|DELETE|PATCH|post|put|delete|patch)';
/** `git` and the options that may stand before its command: `git -C repo push`. */
const GIT =
  '^git(\\s+(-[Cc]|--(git-dir|work-tree|namespace))\\s+\\S+|\\s+(?!(-[Cc]|--(git-dir|work-tree|namespace))\\s)-\\S+)*\\s+';
/** `npm publish`, also with options before it (`npm --prefix lib publish`) and `yarn npm publish`. */
const NODE_PUBLISH =
  /^(npm|pnpm|yarn)(\s+-\S+(\s+[^-\s]\S*)?)*\s+(npm\s+)?publish\b/;

/**
 * HEURISTIC list of shell commands that change state beyond plain reads or that
 * leave the machine. Each pattern is matched against the whole command and against
 * every segment of it (split on `; & | &&`, newlines, backticks, parentheses and
 * braces), with leading `then`, `env VAR=val`, `timeout 60`, `sudo` ... prefixes and the directory
 * part of the program name removed, on text whose quoted strings are masked. It is a
 * best-effort tripwire and not a sandbox: it can miss obfuscated commands and it
 * deliberately errs towards asking.
 * Choices: every `mv` counts (whether it overwrites needs file-system knowledge the
 * server lacks); `>` and `>|` count while `>>` does not; `2>&1`, `>&2` and redirects to
 * /dev/null do not count; `2> file` counts because it truncates the file.
 */
export const DESTRUCTIVE_EXEC: RegExp[] = [
  /^(sudo|doas)\b/,
  /^rm\b/,
  /^mv\b/,
  // `find ... -delete`, and `-exec`/`-execdir`/`-ok`/`-okdir`, which run a command on every match.
  /^find\b.*\s-(delete|exec|execdir|ok|okdir)\b/,
  // Truncating redirection: `>` or `>|` (optionally with a fd digit or `&` prefix) to a
  // target other than /dev/null. `>>`, `>&2` and `2>&1` do not match.
  /(?<![<>])(?:\d|&)?>\|?(?![>&])\s*(?!\/dev\/null(?![\w/.-]))\S/,
  new RegExp(`${GIT}push\\b`),
  new RegExp(`${GIT}(reset\\s+--hard|clean)\\b`),
  new RegExp(
    `^curl\\b.*(\\s-(?![A-Za-z]*X)[A-Za-z]*[dFT]\\b|\\s-[A-Za-z]*X\\s*${METHOD}\\b|\\s--(request|method)[=\\s]\\s*${METHOD}\\b|\\s--(data(-\\w+)?|form(-string)?|json|upload-file)\\b)`,
  ),
  new RegExp(
    `^wget\\b.*(\\s--(post-data|post-file|body-data|body-file)\\b|\\s--method[=\\s]\\s*${METHOD}\\b)`,
  ),
  /^(ssh|scp|sftp|rsync)\b/,
  NODE_PUBLISH,
  /^(cargo|gem|twine)\s+(publish|push|upload)\b/,
  /^docker\b/,
  /^systemctl\b/,
  /^(chmod|chown|chgrp)\b/,
  /^(mkfs(\.\w+)?|dd|shutdown|reboot|halt|poweroff|kill(all)?|pkill)\b/,
  /^(rmdir|unlink|shred|truncate)\b/,
  /^sed\b.*\s-[A-Za-z]*i/,
  /^tee\b(?!.*\s-[A-Za-z]*a)/,
  // Windows shells.
  /^(del|erase|rd|move|format|taskkill)\b/i,
  /^(Remove-Item|Move-Item|Set-Content|Out-File|Stop-Process)\b/i,
];

const PLACEHOLDER = '"_"';

/** Replace quoted strings with a placeholder so `echo "a > b"` is not seen as a redirection. */
function maskQuoted(command: string): { masked: string; quoted: string[] } {
  const quoted: string[] = [];
  const masked = command.replace(/'[^']*'|"(?:[^"\\]|\\.)*"/g, (match) => {
    quoted.push(match);
    return PLACEHOLDER;
  });
  return { masked, quoted };
}

function maskQuotes(command: string): string {
  return maskQuoted(command).masked;
}

const countPlaceholders = (text: string) => text.split(PLACEHOLDER).length - 1;

/**
 * Words that stand before the command that really runs: shell keywords, and programs that run the
 * command they are given. The value lists the options that take the next word as their value.
 */
const PREFIX_WORDS = new Map<string, RegExp | undefined>([
  ...['if', 'then', 'elif', 'else', 'while', 'until', 'do', '!'].map(
    (word) => [word, undefined] as const,
  ),
  ...['command', 'builtin', 'nohup', 'setsid', 'busybox'].map(
    (word) => [word, undefined] as const,
  ),
  ['env', /^(-[uC]|--unset|--chdir)$/],
  ['time', /^-[fo]$/],
  ['timeout', /^(-[ks]|--kill-after|--signal)$/],
  ['nice', /^(-n|--adjustment)$/],
  ['ionice', /^-[cnt]$/],
  ['stdbuf', /^-[ioe]$/],
  ['exec', /^-a$/],
  ['sudo', /^(-[ugCDhpRrTtU]|--user|--group|--host|--prompt|--chdir)$/],
  ['doas', /^-[uC]$/],
]);

/** Remove leading `then`, `env VAR=val`, `timeout 60`, `sudo` ... (and their options) and the program's directory part. */
function stripPrefixes(segment: string): string {
  let rest = segment.trim();
  let prefix = '';
  for (let i = 0; i < 1000 && rest; i++) {
    const match = /^(\S+)(?:\s+|$)/.exec(rest);
    const word = match?.[1];
    if (!match || !word) break;
    let cut = match[0].length;
    const name = word.replace(/^.*[\\/]/, '').toLowerCase();
    if (PREFIX_WORDS.has(name)) prefix = name;
    else if (/^[A-Za-z_][A-Za-z0-9_]*=/.test(word)) prefix ||= 'env';
    else if (prefix && /^-[\w-]+(=\S*)?$/.test(word)) {
      if (PREFIX_WORDS.get(prefix)?.test(word))
        cut += /^\S+(?:\s+|$)/.exec(rest.slice(cut))?.[0].length ?? 0;
    } else if (!(prefix === 'timeout' && /^\d+(\.\d+)?[smhd]?$/.test(word)))
      break;
    rest = rest.slice(cut);
  }
  return rest.replace(/^["']?[^\s"']*[\\/](?=[^\s"'\\/])/, '');
}

/** A set of command patterns checked with the same splitting, unwrapping and quoting rules. */
interface CommandFamily {
  patterns: Pick<RegExp, 'test'>[];
  /** `xargs` followed by one of these runs a command of the family. */
  xargs: RegExp;
}

function matchesFamily(text: string, family: CommandFamily): boolean {
  const masked = maskQuotes(text);
  return family.patterns.some((re) => re.test(masked));
}

/** Shells that run a command string: `sh -c '...'`, `cmd /c ...`, `pwsh -Command ...`. */
const SHELL_WRAPPER =
  /^(sh|bash|zsh|dash|ksh|fish|pwsh|powershell|cmd)(?:\.exe)?(?=\s|$)(.*)$/is;
const SHELL_COMMAND_FLAG = /(?:^|\s)(?:-[a-z]*c[a-z]*|\/[ck])(?=\s|$)/i;
const POWERSHELL_ENCODED = /(?:^|\s)-e(?:nc\w*)?(?=\s|$)/i;
const XARGS = /\bxargs\b(.*)$/s;
const XARGS_OPTION_WITH_VALUE = /^-[IinPLsEdaJ]$/;
const XARGS_DESTRUCTIVE = /\b(rm|mv|chmod|chown|kill)\b/;

/**
 * The command text that follows `rest`'s start, with the quoted strings put back. `index` is the position of
 * `rest`'s first quoted-string placeholder in `quoted`. A single quoted argument loses its outer quotes. Returns
 * `undefined` when there is nothing to run or it cannot be known (empty, or a bare `$variable`).
 */
function commandText(
  rest: string,
  quoted: string[],
  index: number,
): string | undefined {
  const text = rest.trim();
  if (!text) return undefined;
  if (text.startsWith(PLACEHOLDER)) {
    const first = quoted[index];
    if (first === undefined) return undefined;
    const inner = first.slice(1, -1);
    return first.startsWith('"') ? inner.replace(/\\(["\\$`])/g, '$1') : inner;
  }
  if (/^\$/.test(text)) return undefined;
  let next = index;
  let missing = false;
  const restored = text.replace(PLACEHOLDER, () => {
    const value = quoted[next++];
    if (value === undefined) missing = true;
    return value ?? '';
  });
  return missing ? undefined : restored;
}

/**
 * `sh -c '...'`, `eval '...'`, `xargs ...`: the wrapped command text is itself checked. A wrapped command
 * that cannot be read counts as a match, so every family errs towards asking.
 */
function wrapsFamily(
  segment: string,
  quoted: string[],
  index: number,
  family: CommandFamily,
  depth: number,
): boolean {
  const stripped = stripPrefixes(segment);
  // Quoted strings consumed by the stripped prefixes (for example `A="x" sh -c ...`) shift the index.
  const base = index + countPlaceholders(segment) - countPlaceholders(stripped);
  const indexAt = (offset: number) =>
    base + countPlaceholders(stripped.slice(0, offset));
  const shell = SHELL_WRAPPER.exec(stripped);
  if (shell) {
    const args = shell[2] ?? '';
    const start = stripped.length - args.length;
    if (
      /^(pwsh|powershell)$/i.test(shell[1] ?? '') &&
      POWERSHELL_ENCODED.test(args)
    )
      return true;
    const flag = SHELL_COMMAND_FLAG.exec(args);
    if (flag) {
      const offset = start + flag.index + flag[0].length;
      const command = commandText(
        stripped.slice(offset),
        quoted,
        indexAt(offset),
      );
      return command === undefined || inFamily(command, family, depth + 1);
    }
  }
  const evaluated = /^eval(?=\s|$)/.exec(stripped);
  if (evaluated) {
    const offset = evaluated[0].length;
    if (!stripped.slice(offset).trim()) return false;
    const command = commandText(
      stripped.slice(offset),
      quoted,
      indexAt(offset),
    );
    return command === undefined || inFamily(command, family, depth + 1);
  }
  const xargs = XARGS.exec(stripped);
  if (xargs) {
    const offset = xargs.index + 'xargs'.length;
    const tail = xargs[1] ?? '';
    if (family.xargs.test(tail)) return true;
    // Skip xargs's own options (and their values) to reach the command it runs.
    const tokens = /\S+/g;
    let cut = 0;
    let skipValue = false;
    for (let token = tokens.exec(tail); token; token = tokens.exec(tail)) {
      if (skipValue) skipValue = false;
      else if (XARGS_OPTION_WITH_VALUE.test(token[0])) skipValue = true;
      else if (!token[0].startsWith('-')) break;
      cut = tokens.lastIndex;
    }
    const command = tail.slice(cut);
    if (!command.trim()) return false;
    const text = commandText(command, quoted, indexAt(offset + cut));
    return text === undefined || inFamily(text, family, depth + 1);
  }
  return false;
}

/**
 * The command as the shell reads it: comments removed and continued lines joined. An apostrophe in
 * a comment (`# don't`) is not a quote. `open` is true when a quote is never closed, which also
 * happens with an apostrophe in a here-document.
 */
function shellText(command: string): { text: string; open: boolean } {
  let text = '';
  let quote = '';
  for (let i = 0; i < command.length; i++) {
    const char = command[i]!;
    if (char === '\\' && quote !== "'") {
      if (command[i + 1] === '\n') text += ' ';
      else text += char + (command[i + 1] ?? '');
      i++;
    } else if (quote) {
      if (char === quote) quote = '';
      text += char;
    } else if (char === '#' && /(^|[\s;&|(])$/.test(text.slice(-1))) {
      while (i + 1 < command.length && command[i + 1] !== '\n') i++;
    } else {
      if (char === "'" || char === '"') quote = char;
      text += char;
    }
  }
  return { text: text.trim(), open: quote !== '' };
}

/** How deep commands inside commands (`sh -c`, `eval`, `xargs`, `$(...)`) are read. */
const MAX_NESTING = 5;

/**
 * Whether any part of the command is in the family, read as written and without its comments. A
 * command nested deeper than `MAX_NESTING` is not read and counts as a match.
 */
function inFamily(command: string, family: CommandFamily, depth = 0): boolean {
  if (depth > MAX_NESTING) return true;
  if (partInFamily(command, family, depth)) return true;
  const { text, open } = shellText(command);
  if (text !== command.trim() && partInFamily(text, family, depth)) return true;
  // Without knowing where quoted text ends, every line is read as a command of its own.
  return (
    open && text.split('\n').some((line) => partInFamily(line, family, depth))
  );
}

function partInFamily(
  command: string,
  family: CommandFamily,
  depth: number,
): boolean {
  const whole = command.trim();
  if (!whole) return false;
  // `$(...)` and backticks run even inside double quotes, so check their contents on the raw text.
  for (const sub of whole.matchAll(/\$\(([^()]*)\)|`([^`]*)`/g)) {
    if (inFamily(sub[1] ?? sub[2] ?? '', family, depth + 1)) return true;
  }
  const { masked, quoted } = maskQuoted(whole);
  if (
    matchesFamily(masked, family) ||
    matchesFamily(stripPrefixes(masked), family)
  )
    return true;
  let used = 0;
  return masked.split(/[;&|\n`(){}]+/).some((segment) => {
    const index = used;
    used += countPlaceholders(segment);
    const trimmed = segment.trim();
    return (
      trimmed !== '' &&
      (matchesFamily(trimmed, family) ||
        matchesFamily(stripPrefixes(trimmed), family) ||
        wrapsFamily(
          trimmed,
          quoted,
          index + countPlaceholders(segment.slice(0, segment.indexOf(trimmed))),
          family,
          depth,
        ))
    );
  });
}

const DESTRUCTIVE: CommandFamily = {
  patterns: DESTRUCTIVE_EXEC,
  xargs: XARGS_DESTRUCTIVE,
};

export function isDestructiveCommand(command: string): boolean {
  return inFamily(command, DESTRUCTIVE);
}

/** HEURISTIC: the commands of the destructive list that delete (the `delete_things` rule category). */
export const DELETE_EXEC: RegExp[] = [
  /^(rm|rmdir|unlink|shred)\b/,
  /^find\b.*\s-delete\b/,
  /^find\b.*\s-(exec|execdir|ok|okdir)\s+(rm|rmdir|unlink|shred)\b/,
  new RegExp(`${GIT}clean\\b`),
  /^(del|erase|rd)\b/i,
  /^Remove-Item\b/i,
  ...DELETE_PROGRAMS,
];
/** HEURISTIC: commands that publish (the `publish` rule category). */
export const PUBLISH_EXEC: RegExp[] = [
  new RegExp(`${GIT}push\\b`),
  NODE_PUBLISH,
  /^(cargo|gem|twine)\s+(publish|push|upload)\b/,
  /^docker(\s+-\S+(\s+[^-\s]\S*)?)*\s+(image\s+)?push\b/,
];
/** HEURISTIC: commands that send mail (the `send_messages` rule category). */
export const SEND_EXEC: RegExp[] = [/^(mail|mailx|sendmail)\b/];

const NEVER = /(?!)/;
const DELETE_COMMANDS: CommandFamily = {
  patterns: DELETE_EXEC,
  xargs: /\b(rm|rmdir|unlink|shred)\b/,
};
const PUBLISH_COMMANDS: CommandFamily = {
  patterns: PUBLISH_EXEC,
  xargs: NEVER,
};
const SEND_COMMANDS: CommandFamily = { patterns: SEND_EXEC, xargs: NEVER };
const SPEND_COMMANDS: CommandFamily = {
  patterns: SPEND_PROGRAMS,
  xargs: NEVER,
};
/** `curl` and `wget` with something to send. */
const WEB_SEND_COMMANDS: CommandFamily = {
  patterns: DESTRUCTIVE_EXEC.filter(({ source }) =>
    /^\^(curl|wget)/.test(source),
  ),
  xargs: NEVER,
};
const NETWORK_COMMANDS: CommandFamily = {
  patterns: [...NETWORK_PROGRAMS, new RegExp(`${GIT}push\\b`)],
  xargs: NEVER,
};
const WEB_COMMANDS: CommandFamily = {
  patterns: [/^(?:curl|wget)(?:\.exe)?(?=\s|$)/i],
  xargs: NEVER,
};
const GITHUB_COMMANDS: CommandFamily = {
  patterns: [GITHUB_READS],
  xargs: NEVER,
};
/** `"curl"` is the program curl: quotes around one plain word change nothing. */
const withoutIdleQuotes = (command: string) =>
  command.replace(/(["'])([\w./:@=+~-]+)\1/g, '$2');
/** HEURISTIC: whether a command can carry something to another machine. */
export const reachesOut = (command: string): boolean =>
  // The shell itself can open a connection.
  /\/dev\/(?:tcp|udp)\//.test(command) ||
  inFamily(withoutIdleQuotes(command), NETWORK_COMMANDS);
/** HEURISTIC: whether `curl` or `wget` runs in a command, and is not only a word in it. */
export const getsFromWeb = (command: string): boolean =>
  inFamily(withoutIdleQuotes(command), WEB_COMMANDS);
/** HEURISTIC: whether `gh` shows what others wrote on GitHub. */
export const readsFromGitHub = (command: string): boolean =>
  /\bgh\b/.test(command) &&
  inFamily(withoutIdleQuotes(command), GITHUB_COMMANDS);
const deletes = (command: string) =>
  inFamily(command, DELETE_COMMANDS) ||
  deletesInDatabase(command) ||
  deletesByWeb(command);
const spends = (command: string) =>
  inFamily(command, SPEND_COMMANDS) ||
  (atPaymentHost(command) && inFamily(command, WEB_SEND_COMMANDS));

const ENTER_KEY =
  /^(?:(?:ctrl|control|meta|cmd|command|shift|alt|option)\+)*(enter|numpadenter|return)$/i;
const ACTIONABLE_ROLE = /^(button|link|menuitem)$/i;

function describe(element: ElementIdentity): string {
  return `${element.role} "${element.name}"`;
}

function sensitiveControl(
  latest: ElementIdentity[] | undefined,
): ElementIdentity | undefined {
  return latest?.find(
    (e) => ACTIONABLE_ROLE.test(e.role) && SENSITIVE_ACTION.test(e.name),
  );
}

function baseLevel(
  input: ClassifyInput,
  mode: ApprovalMode,
): { level: ActionLevel; reason: string } {
  const { tool, args, element, focus, latestElements, mcp } = input;
  switch (tool) {
    case 'computer_exec':
      return isDestructiveCommand(String(args.command ?? ''))
        ? { level: 'sensitive', reason: 'destructive shell command' }
        : { level: 'write', reason: 'shell command' };
    case 'computer_files_write':
      return { level: 'write', reason: 'writes a file' };
    case 'save_space_file':
    case 'copy_computer_file_to_space':
      return { level: 'write', reason: 'saves a file in a Space' };
    case 'update_space_file':
      return { level: 'write', reason: 'changes a file in a Space' };
    case 'create_space_page':
      return { level: 'write', reason: 'creates a page' };
    case 'edit_space_page':
      return { level: 'write', reason: 'edits a page' };
    case 'computer_click':
    case 'computer_select':
      if (!element) return { level: 'sensitive', reason: 'unknown element' };
      if (SENSITIVE_ACTION.test(element.name))
        return { level: 'sensitive', reason: `sensitive ${describe(element)}` };
      return { level: 'none', reason: 'ordinary page interaction' };
    case 'computer_type': {
      if (args.submit !== true)
        return { level: 'none', reason: 'typing without submitting' };
      if (!element) return { level: 'sensitive', reason: 'unknown element' };
      if (SENSITIVE_ACTION.test(element.name))
        return {
          level: 'sensitive',
          reason: `types and submits in sensitive ${describe(element)}`,
        };
      const control = sensitiveControl(latestElements);
      if (control)
        return {
          level: 'sensitive',
          reason: `types and submits while sensitive ${describe(control)} is on the page`,
        };
      return { level: 'none', reason: 'typing and submitting a plain field' };
    }
    case 'computer_key': {
      if (!ENTER_KEY.test(String(args.key ?? '').trim()))
        return { level: 'none', reason: 'ordinary key press' };
      if (mode === 'writes')
        return { level: 'write', reason: 'Enter key can submit a form' };
      if (!focus)
        return { level: 'sensitive', reason: 'Enter key with unknown focus' };
      if (SENSITIVE_ACTION.test(focus.name))
        return {
          level: 'sensitive',
          reason: `Enter key in sensitive ${describe(focus)}`,
        };
      const control = sensitiveControl(latestElements);
      if (control)
        return {
          level: 'sensitive',
          reason: `Enter key while sensitive ${describe(control)} is on the page`,
        };
      return { level: 'none', reason: 'Enter key in a plain field' };
    }
    case 'desktop_screenshot':
      return { level: 'none', reason: 'desktop screenshot' };
    case 'desktop_type':
      return {
        level: 'sensitive',
        reason: 'desktop typing requires confirmation',
      };
    case 'desktop_click':
      return { level: 'sensitive', reason: 'desktop pointer click' };
    case 'desktop_drag':
      return { level: 'sensitive', reason: 'desktop pointer drag' };
    case 'desktop_key':
      return { level: 'sensitive', reason: 'desktop key press' };
    case 'desktop_scroll':
      return { level: 'sensitive', reason: 'desktop scroll' };
    case 'computer_scroll':
    case 'computer_screenshot':
    case 'computer_read':
    case 'computer_snapshot':
    case 'computer_navigate':
    case 'computer_search':
    case 'computer_files_list':
    case 'computer_files_read':
      return { level: 'none', reason: 'not a gated action' };
    default:
  }
  if (tool.startsWith('desktop_') || tool.startsWith('computer_'))
    return { level: 'sensitive', reason: 'unknown computer action' };
  if (changedArea(tool))
    return { level: 'sensitive', reason: 'changes FullDots itself' };
  if (isComposioTool(tool)) return composioBaseLevel(tool);
  if (tool.startsWith('mcp__')) {
    // Unknown annotations (e.g. the connector is reconnecting) fail closed.
    if (!mcp)
      return { level: 'sensitive', reason: 'connector tool is unknown' };
    const meta = mcp;
    if (meta.destructive)
      return { level: 'sensitive', reason: 'connector tool is destructive' };
    if (!meta.readOnly)
      return { level: 'write', reason: 'connector tool can change data' };
    return { level: 'none', reason: 'read-only connector tool' };
  }
  return { level: 'none', reason: 'not a gated action' };
}

/**
 * HEURISTIC words per rule category, matched as whole words in element names and in connector tool names
 * (split at `_ - . : /` and camelCase first). Read-only connector tools get no category from their name.
 */
export const CATEGORY_WORDS: readonly [RuleCategory, RegExp][] = [
  [
    'send_messages',
    /\b(send|sends|sending|reply|replies|forward|message|messages|dm|sms|notify|invite)\b/i,
  ],
  [
    'spend_money',
    /\b(buy|buys|purchase|purchases|pay|pays|payment|payments|checkout|check out|order|transfer|transfers|donate|charge|charges|refund|refunds)\b/i,
  ],
  [
    'delete_things',
    /\b(delete|deletes|remove|removes|destroy|erase|purge|trash|wipe|unlink)\b/i,
  ],
  ['publish', /\b(publish|publishes|post|posts|tweet|share|deploy)\b/i],
];

/** `create_issue`, `sendEmail`, `gh.post-comment`: words separated by spaces. */
export const nameWords = (name: string) =>
  name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/[_\-.:/]+/g, ' ');

const wordCategories = (text: string): RuleCategory[] =>
  CATEGORY_WORDS.filter(([, words]) => words.test(text)).map(
    ([category]) => category,
  );

/** The tool part of `mcp__<connector>__<tool>`, when the raw name is not known. */
export const connectorToolPart = (tool: string) =>
  tool.slice('mcp__'.length).split('__').slice(1).join(' ');

/** What a tool of another service does, by its name and by the SQL it is given. */
const connectorCategories = (
  name: string,
  args: Record<string, unknown>,
): RuleCategory[] => [
  ...wordCategories(name),
  ...toolCategories(name),
  ...(deletesBySql(name, args) ? (['delete_things'] as const) : []),
];

/** The names a page action is about: its target, and for an Enter press the sensitive controls it may reach. */
function pageSubjects(input: ClassifyInput): string[] {
  const { tool, args, element, focus, latestElements } = input;
  const controls = () =>
    (latestElements ?? [])
      .filter(
        (e) => ACTIONABLE_ROLE.test(e.role) && SENSITIVE_ACTION.test(e.name),
      )
      .map((e) => e.name);
  switch (tool) {
    case 'computer_click':
    case 'computer_select':
      return element ? [element.name] : [];
    case 'computer_type':
      if (args.submit !== true) return [];
      return [...(element ? [element.name] : []), ...controls()];
    case 'computer_key':
      if (!ENTER_KEY.test(String(args.key ?? '').trim())) return [];
      return [...(focus ? [focus.name] : []), ...controls()];
    default:
      return [];
  }
}

/** The rule categories an action falls under (HEURISTIC; see docs/APPROVALS.md, "Rules per Dot"). */
export function categoriesOf(input: ClassifyInput): RuleCategory[] {
  const { tool, args, mcp } = input;
  const found = new Set<RuleCategory>();
  switch (tool) {
    case 'desktop_click':
    case 'desktop_drag':
    case 'desktop_type':
    case 'desktop_key':
    case 'desktop_scroll':
      found.add('risky_clicks');
      break;
    case 'computer_exec': {
      const command = String(args.command ?? '');
      found.add('run_shell');
      if (deletes(command)) found.add('delete_things');
      if (spends(command)) found.add('spend_money');
      if (inFamily(command, PUBLISH_COMMANDS)) found.add('publish');
      if (inFamily(command, SEND_COMMANDS)) found.add('send_messages');
      break;
    }
    case 'computer_files_write':
    case 'save_space_file':
    case 'copy_computer_file_to_space':
    case 'update_space_file':
      found.add('write_files');
      break;
    case 'create_space_page':
      found.add('create_pages');
      break;
    case 'edit_space_page':
      found.add('edit_pages');
      break;
    case 'delegate_to_dot':
    case MESSAGE_DOT:
    case 'hand_to_dot':
    case 'start_team_run':
      found.add('hand_off_work');
      break;
    case 'computer_click':
    case 'computer_select':
    case 'computer_type':
    case 'computer_key':
      // Whatever sensitive mode would ask about, independent of the Dot's own mode.
      if (baseLevel(input, 'sensitive').level === 'sensitive')
        found.add('risky_clicks');
      for (const name of pageSubjects(input))
        for (const category of [
          ...wordCategories(name),
          ...controlCategories(name),
        ])
          found.add(category);
      break;
    default:
      if (changedArea(tool)) return ['change_fulldots'];
      if (isComposioTool(tool)) {
        // A read cannot send, pay, delete or publish. Anything else is matched on its slug.
        const slug = composioSlug(tool);
        if (!isComposioRead(slug))
          for (const category of connectorCategories(nameWords(slug), args))
            found.add(category);
        break;
      }
      if (!tool.startsWith('mcp__')) break;
      if (mcp?.category) return [mcp.category];
      // A read-only tool cannot send, pay, delete or publish. Unknown annotations fall through (fail closed).
      if (mcp?.readOnly && !mcp.destructive) break;
      if (mcp?.destructive) found.add('delete_things');
      for (const category of connectorCategories(
        nameWords(mcp?.name ?? connectorToolPart(tool)),
        args,
      ))
        found.add(category);
  }
  return [...found];
}

const STRICTNESS = { allow: 1, ask: 2, never: 3 } as const;
type DecidingRule = keyof typeof STRICTNESS;

/**
 * The rule that decides among the action's categories: the strictest of never > ask > allow. `inherit`
 * does not decide, except for the locked categories (spend money, delete things, change FullDots), where
 * it asks.
 */
function decidingRule(
  categories: RuleCategory[],
  rules: Partial<DotRules>,
): { category: RuleCategory; rule: DecidingRule } | undefined {
  let decided: { category: RuleCategory; rule: DecidingRule } | undefined;
  for (const category of categories) {
    const stored = rules[category] ?? 'inherit';
    // The API never stores `allow` for a locked category; a row that says so anyway still asks.
    const rule: DecidingRule | undefined = isLocked(category)
      ? stored === 'never'
        ? 'never'
        : 'ask'
      : stored === 'inherit'
        ? undefined
        : stored;
    if (rule && (!decided || STRICTNESS[rule] > STRICTNESS[decided.rule]))
      decided = { category, rule };
  }
  return decided;
}

/**
 * Order: a connector per-tool `deny`, then per-tool `ask` / `allow` (the most specific), then the Dot's
 * rules per category, then the approval mode.
 */
export function classify(
  input: ClassifyInput,
  mode: ApprovalMode,
  rules: Partial<DotRules> = {},
): Classification {
  // Installing or starting Docker is always the owner's call, whatever the Dot's approval mode.
  if (input.tool === 'docker_setup')
    return {
      level: 'sensitive',
      gated: true,
      reason: 'changes Docker on this machine',
    };
  const override = input.mcp?.override;
  if (override === 'deny')
    return { level: 'sensitive', gated: true, reason: 'denied' };
  const base = baseLevel(input, mode);
  if (base.reason === 'unknown computer action')
    return { ...base, gated: true, denied: true };
  if (input.tool === 'desktop_type' && mode !== 'off') {
    const decided = decidingRule(categoriesOf(input), rules);
    if (decided?.rule === 'never')
      return {
        level: base.level,
        gated: true,
        denied: true,
        category: decided.category,
        reason: `rule: never ${RULE_LABELS[decided.category].toLowerCase()}`,
      };
    return {
      level: 'sensitive',
      gated: true,
      category: decided?.category,
      reason:
        decided?.rule === 'ask'
          ? `rule: ask before ${RULE_LABELS[decided.category].toLowerCase()}`
          : base.reason,
    };
  }
  // A per-tool override is more specific than the Dot's mode, so `ask` still asks in mode `off`.
  if (override === 'ask')
    return base.level === 'none'
      ? { level: 'write', gated: true, reason: 'connector tool set to ask' }
      : { ...base, gated: true };
  if (override === 'allow') return { ...base, gated: false };
  const decided = decidingRule(categoriesOf(input), rules);
  if (decided) {
    const { category, rule } = decided;
    const level = base.level === 'none' ? 'write' : base.level;
    const label = RULE_LABELS[category].toLowerCase();
    if (rule === 'never')
      return {
        level,
        gated: true,
        denied: true,
        category,
        reason: `rule: never ${label}`,
      };
    if (rule === 'ask')
      return {
        level,
        gated: true,
        category,
        reason:
          base.level === 'none' ? `rule: ask before ${label}` : base.reason,
      };
    return { ...base, gated: false, category };
  }
  if (mode === 'off') return { ...base, gated: false };
  const gated =
    base.level === 'sensitive' || (mode === 'writes' && base.level === 'write');
  return { ...base, gated };
}

export function normalizeUrl(url: string | undefined): string {
  try {
    const u = new URL(url ?? '');
    return `${u.origin}${u.pathname.replace(/\/+$/, '') || '/'}`;
  } catch {
    return (url ?? '').trim().toLowerCase();
  }
}

export function normalizeName(name: string): string {
  return name.replace(/\s+/g, ' ').trim().toLowerCase();
}

export interface Intent {
  tool: string;
  url?: string;
  element?: ElementIdentity;
  args: Record<string, unknown>;
}

const INTENT_ARG_KEYS = ['text', 'submit', 'key', 'option'];
const REF_TOOLS = new Set([
  'computer_click',
  'computer_type',
  'computer_select',
  'computer_key',
]);

/** For computer ref actions keep only what the owner approves, never `ref` or `snapshotId`; other tools unchanged. */
export function pickIntentArgs(
  tool: string,
  args: Record<string, unknown>,
): Record<string, unknown> {
  if (!REF_TOOLS.has(tool)) return args;
  const out: Record<string, unknown> = {};
  for (const key of INTENT_ARG_KEYS)
    if (args[key] !== undefined) out[key] = args[key];
  return out;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value))
    return value.map((v) => (v === undefined ? null : canonicalize(v)));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      const v = (value as Record<string, unknown>)[key];
      if (v !== undefined) out[key] = canonicalize(v);
    }
    return out;
  }
  return value;
}

/** sha256 of the canonical intent. `args` passes through `pickIntentArgs` again, so full computer args hash the same as picked ones. */
export function intentHash(intent: Intent): string {
  const canonical = canonicalize({
    tool: intent.tool,
    url: intent.url === undefined ? undefined : normalizeUrl(intent.url),
    element: intent.element && {
      role: intent.element.role,
      name: normalizeName(intent.element.name),
    },
    args: pickIntentArgs(intent.tool, intent.args),
  });
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

const SECRET_KEY = /authorization|key|token|secret|password|cookie/i;
/** The most characters of an action the owner is shown, and how many of them come from its end. */
const SHOWN_MAX = 100_000;
const SHOWN_END = 20_000;

/** The same value with everything under a secret's name replaced. */
export function maskSecrets(value: unknown, depth = 0): unknown {
  if (depth > 20) return '[truncated]';
  if (Array.isArray(value)) return value.map((v) => maskSecrets(v, depth + 1));
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value))
      out[key] = SECRET_KEY.test(key) ? '[hidden]' : maskSecrets(v, depth + 1);
    return out;
  }
  return value;
}

/** The arguments as the owner may see them; those of a connected app are also masked by how they look. */
export const maskedArgs = (tool: string, args: Record<string, unknown>) =>
  isComposioTool(tool) ? maskComposio(maskSecrets(args)) : maskSecrets(args);

/** Leaves out the middle of a very long text and says so in its place: what is missing is never silent. */
function clipText(text: string): string {
  const chars = Array.from(text);
  const missing = chars.length - SHOWN_MAX;
  if (missing <= 0) return text;
  const start = chars.slice(0, SHOWN_MAX - SHOWN_END).join('');
  const end = chars.slice(-SHOWN_END).join('');
  return `${start}\n[… ${missing.toLocaleString('en-US')} characters are not shown here …]\n${end}`;
}

/** The "Exact action" text shown to the owner: what will happen, secrets masked. All of it, up to 100,000 characters. */
export function redactArgs(
  tool: string,
  args: Record<string, unknown>,
  element?: ElementIdentity,
  focus?: ElementIdentity,
): string {
  const target = element ? describe(element) : 'unknown element';
  // An unknown target might be a password field, so what is typed or chosen there is hidden too.
  const hidden = !element || SENSITIVE.test(element.name);
  let text: string;
  switch (tool) {
    case 'desktop_screenshot':
      text = 'take desktop screenshot';
      break;
    case 'desktop_click': {
      const btn =
        args.button && args.button !== 'left' ? ` (${args.button} button)` : '';
      text = `${args.double ? 'double ' : ''}click at (${args.x}, ${args.y})${btn}`;
      break;
    }
    case 'desktop_drag': {
      const from = (args.from ?? {}) as { x?: number; y?: number };
      const to = (args.to ?? {}) as { x?: number; y?: number };
      text = `drag from (${from.x}, ${from.y}) to (${to.x}, ${to.y})`;
      break;
    }
    case 'desktop_type':
      text = 'type [hidden] on desktop';
      break;
    case 'desktop_key':
      text = `press ${String(args.keys ?? '')} on desktop`;
      break;
    case 'desktop_scroll':
      text = `scroll at (${args.x}, ${args.y}) (dx: ${args.dx ?? 0}, dy: ${args.dy ?? 0})`;
      break;
    case 'computer_exec': {
      const timeout =
        typeof args.timeoutMs === 'number'
          ? ` (timeout ${args.timeoutMs} ms)`
          : '';
      text = `${String(args.command ?? '')}${timeout}`;
      break;
    }
    case 'computer_type':
      text = `type "${hidden ? '[hidden]' : String(args.text ?? '')}" into ${target}${
        args.submit === true ? ' and press Enter' : ''
      }`;
      break;
    case 'computer_click':
      text = `click ${target}`;
      break;
    case 'computer_select':
      text = `choose "${hidden ? '[hidden]' : String(args.option ?? '')}" in ${target}`;
      break;
    case 'computer_key':
      text = `press ${String(args.key ?? '')}${
        focus ? ` in ${describe(focus)}` : ' (focus unknown)'
      }`;
      break;
    case 'delegate_to_dot':
      // The brief is what the teammate will act on, so the owner reads it in full.
      text = `hand to ${String(args.dot ?? '')}: ${String(args.brief ?? '')}\nDeliverable: ${String(args.deliverable ?? '')}`;
      break;
    case MESSAGE_DOT:
      text = `write to ${String(args.dot ?? '')}: ${String(args.message ?? '')}`;
      break;
    case 'hand_to_dot':
      // The note is what the next Dot acts on, so the owner reads it in full.
      text = `hand this chat to ${String(args.dot ?? '')}: ${String(args.note ?? '')}`;
      break;
    case 'start_team_run': {
      // Every brief is what a member will act on, so the owner reads them in full.
      const briefs = Object.entries(
        (args.briefs ?? {}) as Record<string, unknown>,
      ).map(([name, brief]) => `${name}: ${String(brief)}`);
      const shared = args.shared ? [`Shared: ${String(args.shared)}`] : [];
      text = ['start a team run', ...shared, ...briefs].join('\n');
      break;
    }
    default: {
      const exact = composioExact(tool, args);
      text = exact ?? `${tool} ${JSON.stringify(maskSecrets(args))}`;
      break;
    }
  }
  return clipText(text);
}
