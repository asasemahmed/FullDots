// Which tools bring in text that somebody else wrote, and which take something out of FullDots. Both are
// decided by the tool and its arguments, never by what the Dot says about them.
import type { OutsideSource } from '../../shared/outside-text.js';
import type { RuleCategory } from '../../shared/rules.js';
import { mcpToolName } from '../../shared/step-label.js';
import { categoriesOf, type ClassifyInput } from '../approvals.js';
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
const websites = (links: readonly string[]): OutsideSource[] =>
  [...new Set(links.map(siteName))]
    .filter((name) => name && !OWN_MACHINE.test(name))
    .map((name) => ({ kind: 'website', name }));

const isConnector = (tool: string) =>
  tool.startsWith('mcp__') || isComposioTool(tool);
const connectorName = (tool: string) =>
  isComposioTool(tool)
    ? composioParts(composioSlug(tool)).app
    : (mcpToolName(tool)?.connector ?? tool);

/** Files on the computer can be the Dot's own, so reading one is not a mark. */
const COMPUTER_FILES = /^computer_files_/;

/**
 * Where the text in the result of a tool came from. The answer to an action, such as "sent", is not
 * something to read. `page` is the page that is open in the browser once the tool has run.
 */
export function sourcesOf(action: Action, page?: string): OutsideSource[] {
  const { tool, args, mcp } = action;
  if (isConnector(tool))
    return mayChange(tool, mcp) && categoriesOf(action).length
      ? []
      : [{ kind: 'connector', name: connectorName(tool) }];
  if (tool === 'search_web' || tool === 'computer_search')
    return [{ kind: 'web_search', name: '' }];
  if (tool === 'read_public_page') return websites([String(args.url ?? '')]);
  if (tool === 'computer_exec') return websites(linksIn(args.command, LINK));
  if (tool.startsWith('desktop_')) return [{ kind: 'desktop', name: '' }];
  if (tool.startsWith('computer_') && !COMPUTER_FILES.test(tool) && page)
    return websites([page]);
  return [];
}

/** Programs that talk to another machine, wherever they stand in a command. */
const NETWORK =
  /(?:^|[\s;|&(`])(?:curl|wget|ssh|scp|sftp|rsync|ftp|nc|ncat|netcat|telnet|gh|git\s+(?:\S+\s+)*push)\b/;
const LEAVES: ReadonlySet<RuleCategory> = new Set<RuleCategory>([
  'send_messages',
  'publish',
  'spend_money',
]);

/** True for an action that can carry something out of FullDots. */
export function sendsOut(action: Action): boolean {
  const { tool, args, mcp } = action;
  if (isConnector(tool)) return mayChange(tool, mcp);
  if (tool === 'computer_exec') {
    const command = String(args.command ?? '');
    return (
      NETWORK.test(command) ||
      linksIn(command, LINK).length > 0 ||
      categoriesOf(action).some((category) => LEAVES.has(category))
    );
  }
  // An ordinary click is how a page is read; one on Send or Pay is not.
  return (
    tool.startsWith('computer_') &&
    categoriesOf(action).includes('risky_clicks')
  );
}
