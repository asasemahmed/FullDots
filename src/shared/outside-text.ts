// Text from outside: what other people wrote and a Dot read, such as a web page or an email. It can hold
// words that try to steer the Dot, so a chat that has read some asks before it sends anything out.

export const OUTSIDE_KINDS = [
  'website',
  'web_search',
  'connector',
  'trigger',
  'desktop',
  'skill',
  // A file on the computer of a Dot or in a Space, or one that the owner attached.
  'file',
  // A page in a Space that a Dot wrote.
  'page',
  // What a command showed without a web address in it, such as `gh`.
  'command',
] as const;
export type OutsideKind = (typeof OUTSIDE_KINDS)[number];

export interface OutsideSource {
  kind: OutsideKind;
  /** The website, the connector, the app, the trigger, the skill, the file, the page or the program; empty for a kind that has no names. */
  name: string;
}

/**
 * What a Dot reads in FullDots itself or in its terminal can be its own. It is noted for everyone, because it
 * goes along to other Dots, and counts only with Full access: such a Dot is hardly asked about anything, and
 * can save what it finds outside and read it again in another chat.
 */
const ONLY_WITH_FULL: ReadonlySet<OutsideKind> = new Set<OutsideKind>([
  'file',
  'page',
  'command',
]);
export const thatCount = (
  sources: readonly OutsideSource[],
  /** Whether the Dot has Full access, or works for one that has it. */
  full: boolean,
): OutsideSource[] =>
  sources.filter(({ kind }) => full || !ONLY_WITH_FULL.has(kind));

/** What one Dot does about outside text. */
export interface OutsideTextSettings {
  /** True: it asks first. */
  alarm: boolean;
  /** Text from these does not make it ask. */
  trusted: OutsideSource[];
}

export function sourceText({ kind, name }: OutsideSource): string {
  if (kind === 'web_search') return 'a web search';
  if (kind === 'desktop') return 'the screen of its computer';
  return ['trigger', 'skill', 'file', 'page'].includes(kind)
    ? `the ${kind} “${name}”`
    : name;
}

const SHOWN = 5;
/** "mail, studio.de and 3 more", the newest first. */
export function sourcesText(sources: readonly OutsideSource[]): string {
  const names = sources.slice(0, SHOWN).map(sourceText);
  const more = sources.length - names.length;
  return `${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}`;
}
