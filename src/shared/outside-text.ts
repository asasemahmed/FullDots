// Text from outside: what other people wrote and a Dot read, such as a web page or an email. It can hold
// words that try to steer the Dot, so a chat that has read some asks before it sends anything out.

export const OUTSIDE_KINDS = [
  'website',
  'web_search',
  'connector',
  'trigger',
  'desktop',
  'skill',
] as const;
export type OutsideKind = (typeof OUTSIDE_KINDS)[number];

export interface OutsideSource {
  kind: OutsideKind;
  /** The website, the connector, the app, the trigger or the skill; empty for a kind that has no names. */
  name: string;
}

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
  return kind === 'trigger' || kind === 'skill'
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
