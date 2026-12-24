// What can be kept back for a signature, and how a kept call looks to the owner.
import type { HeldChange, HeldField } from '../../shared/signing.js';
import type { RuleCategory } from '../../shared/rules.js';
import { categoriesOf, maskSecrets, type ClassifyInput } from '../approvals.js';
import {
  composioParts,
  composioSlug,
  isComposioTool,
  maskComposio,
} from '../composio-approval.js';
import { mcpToolName } from '../../shared/step-label.js';
import { mayChange } from '../receipt/lines.js';

/** FullDots' own tools whose arguments say everything. A click or a command only makes sense right now. */
const OWN_TOOLS = new Set([
  'create_space_page',
  'edit_space_page',
  'save_space_file',
  'update_space_file',
]);
const HARD_TO_UNDO: ReadonlySet<RuleCategory> = new Set<RuleCategory>([
  'send_messages',
  'spend_money',
  'delete_things',
  'publish',
]);
/** A call with more values than this is shown as one text. */
const MAX_FIELDS = 200;

/**
 * True for a call that is kept back: whatever would change something outside FullDots, unless the owner
 * set that very tool to run without asking, and a page or file that would have waited for an approval.
 */
export function isHeld(input: ClassifyInput, gated: boolean): boolean {
  const { tool, mcp } = input;
  if (!mayChange(tool, mcp)) return false;
  if (OWN_TOOLS.has(tool)) return gated;
  if (!tool.startsWith('mcp__') && !isComposioTool(tool)) return false;
  return gated || mcp?.override !== 'allow';
}

export const isHardToUndo = (input: ClassifyInput): boolean =>
  !!input.mcp?.destructive ||
  categoriesOf(input).some((category) => HARD_TO_UNDO.has(category));

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const quoted = (value: unknown, fallback: string) => {
  const text = typeof value === 'string' ? value.trim() : '';
  return text
    ? `“${text.length > 80 ? `${text.slice(0, 79)}…` : text}”`
    : fallback;
};

/** What a held call does, for example "Send email in Gmail". */
export function summaryOf({ tool, args, mcp }: ClassifyInput): string {
  if (isComposioTool(tool)) {
    const { app, action } = composioParts(composioSlug(tool));
    return `${capital(action)} in ${app}`;
  }
  const connector = mcpToolName(tool);
  if (connector)
    return `${capital(words(mcp?.name ?? connector.tool))} in ${connector.connector}`;
  const file = quoted(args.name ?? args.id, 'a file');
  switch (tool) {
    case 'create_space_page':
      return `Create the page ${quoted(args.title, 'without a title')}`;
    case 'edit_space_page':
      return `Edit the page ${quoted(args.title, 'without a title')}`;
    case 'save_space_file':
      return `Save ${file}`;
    default:
      return `Change ${file}`;
  }
}

type Args = Record<string, unknown>;
type Leaf = {
  keys: string[];
  value: unknown;
  shown: unknown;
};

function* leaves(
  value: unknown,
  shown: unknown,
  keys: string[] = [],
): Generator<Leaf> {
  // A part that is masked as a whole is one hidden value.
  if (
    value &&
    typeof value === 'object' &&
    shown &&
    typeof shown === 'object' &&
    Object.keys(value).length
  )
    for (const [key, item] of Object.entries(value))
      yield* leaves(item, (shown as Args)[key], [...keys, key]);
  else yield { keys, value, shown };
}

const pointer = (keys: string[]) =>
  keys
    .map((key) => `/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`)
    .join('');
const words = (key: string) =>
  /^\d+$/.test(key)
    ? String(Number(key) + 1)
    : key
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .replace(/[_-]+/g, ' ')
        .trim()
        .toLowerCase();
const labelOf = (keys: string[]) => capital(keys.map(words).join(' '));
const isEditable = (value: unknown): value is string | number =>
  typeof value === 'string' || typeof value === 'number';

const masked = (tool: string, args: Args) =>
  isComposioTool(tool) ? maskComposio(maskSecrets(args)) : maskSecrets(args);
const allLeaves = (tool: string, args: Args) => [
  ...leaves(args, masked(tool, args)),
];
const isEmpty = (value: unknown) =>
  !!value && typeof value === 'object' && !Object.keys(value).length;

/** Every value of a call, in its own order. What is hidden or left out is never silent. */
export function fieldsOf(tool: string, args: Args): HeldField[] {
  const found = allLeaves(tool, args);
  if (found.length > MAX_FIELDS)
    return [
      {
        path: '',
        label: 'Everything it is called with',
        value: JSON.stringify(masked(tool, args), null, 2),
        editable: false,
      },
    ];
  return found
    .filter(({ keys }) => keys.length)
    .map(({ keys, value, shown }) => {
      const field = { path: pointer(keys), label: labelOf(keys) };
      if (isEmpty(value)) return { ...field, value: 'empty', editable: false };
      if (shown !== value)
        return { ...field, value: '', editable: false, hidden: true as const };
      return { ...field, value: String(value), editable: isEditable(value) };
    });
}

/** The call with the owner's changes. Only a text or a number that is shown can be changed, to its own kind. */
export function withChanges(
  tool: string,
  args: Args,
  changes: readonly HeldChange[],
): Args {
  const next = structuredClone(args);
  const editable = new Map(
    allLeaves(tool, args)
      .filter(({ value, shown }) => shown === value && isEditable(value))
      .map((leaf) => [pointer(leaf.keys), leaf]),
  );
  for (const { path, value } of changes) {
    const leaf = editable.get(path);
    if (!leaf) throw new Error('That part of the action cannot be changed.');
    const number = Number(value);
    const isNumber = typeof leaf.value === 'number';
    if (isNumber && (!value.trim() || !Number.isFinite(number)))
      throw new Error(`${labelOf(leaf.keys)} must be a number.`);
    let parent = next;
    for (const key of leaf.keys.slice(0, -1)) parent = parent[key] as Args;
    parent[leaf.keys.at(-1)!] = isNumber ? number : value;
  }
  return next;
}
