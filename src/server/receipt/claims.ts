// Finds a reply that says something was done which nothing in the turn can have done. It says nothing
// when in doubt: a false alarm costs more trust than a missed one. Only plain English claims in the
// first person are read ("I sent the invoice"); in another language there is no such line.

const CLAIMS = [
  { verbs: 'sent|emailed|e-mailed|messaged|forwarded', kind: 'sent' },
  { verbs: 'saved', kind: 'saved' },
  { verbs: 'scheduled|booked', kind: 'scheduled' },
  { verbs: 'deleted', kind: 'deleted' },
] as const;
export type Claim = (typeof CLAIMS)[number]['kind'];

const PATTERNS = CLAIMS.map(({ verbs, kind }) => ({
  kind,
  // "I sent you a question" is this chat, and "I saved 20%" is not a file.
  pattern: new RegExp(
    `\\bI(?:['’]ve| have)?(?: (?:also|just|now|then|successfully))* (?:${verbs})\\b(?! (?:you|us|time|money|space|about|around|over|up to|[\\d$€£]))`,
    'i',
  ),
}));

/** A plan, a condition, a question, or something from before this turn. */
const NOT_NOW =
  /\?|\b(if|once|when|whenever|after|before|until|unless|would|could|should|might|will|whether|earlier|already|previously|yesterday|ago|last|on (?:mon|tues|wednes|thurs|fri|satur|sun)day|in \d{4}|\d{4}-\d{2}-\d{2})\b/i;

/** Without code, quotes and quoted lines, whose words are not the Dot's own. */
const ownWords = (reply: string) =>
  reply
    .replace(/```[\s\S]*?(```|$)/g, '\n')
    .replace(/^\s*>.*$/gm, '')
    .replace(/`[^`\n]*`|"[^"\n]*"|“[^”]*”|«[^»]*»/g, '…');

/** What the reply says the Dot did just now. */
export function claimsIn(reply: string): Claim[] {
  const sentences = ownWords(reply).split(/(?<=[.!?…])\s+|\n+/);
  return PATTERNS.filter(({ pattern }) =>
    sentences.some(
      (sentence) => pattern.test(sentence) && !NOT_NOW.test(sentence),
    ),
  ).map(({ kind }) => kind);
}

export const unprovenText = (claim: Claim) =>
  `The reply says something was ${claim}, but no step of this work did that`;
