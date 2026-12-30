// Names and numbers that a hosted model must not see. It gets a stand-in for each of them, and FullDots puts
// the real one back into what the model writes.

export const NAME_KINDS = [
  'person',
  'company',
  'number',
  'address',
  'other',
] as const;
export type NameKind = (typeof NAME_KINDS)[number];

export interface PrivateName {
  id: string;
  kind: NameKind;
  text: string;
  /** What a model gets instead: a word for the kind and a code, such as PersonK4T. */
  standIn: string;
}

export interface PrivateNameList {
  names: PrivateName[];
  /** Entries FullDots cannot read any more, because its key has changed. */
  unreadable: string[];
  /** Pictures and recordings go to hosted models, although nobody can hide a name in them. */
  sendMedia: boolean;
}

export const NAME_MIN = 2;
export const NAME_MAX = 200;
export const NAMES_MAX = 300;

/** No separator between the word and the code: models change hyphens and break lines at spaces. */
const WORDS: Record<NameKind, string> = {
  person: 'Person',
  company: 'Company',
  number: 'Number',
  address: 'Address',
  other: 'Item',
};
/** Without vowels and look-alikes, so that a code is never a word and is hard to get wrong. */
export const CODE_LETTERS = 'BCDFGHJKLMNPQRSTVWXZ';
export const CODE_DIGITS = '23456789';

export const standInFor = (kind: NameKind, code: string) => WORDS[kind] + code;

const LETTER = `[${CODE_LETTERS}]`;
const DIGIT = `[${CODE_DIGITS}]`;
/** Some models write "Person K4T" all the same. */
const GAP = '[\\p{Pd}_\\s]?';
const STAND_IN = new RegExp(
  `(${Object.values(WORDS).join('|')})${GAP}(${LETTER}${DIGIT}${LETTER})`,
  'giu',
);
/** A text that ends where a stand-in may have begun: "for Per", "for PersonK4". */
const UNFINISHED = new RegExp(
  `(?:${Object.values(WORDS)
    .map((word) =>
      [...word].reduceRight(
        (rest, letter) => `${letter}(?:${rest})?`,
        `${GAP}(?:${LETTER}${DIGIT}?)?`,
      ),
    )
    .join('|')})$`,
  'iu',
);

/** Up to this length a name is only found as a whole word: "Ali" is not in "quality". */
const WHOLE_WORD_MAX = 4;
/** How much an excerpt shows before and after a stand-in. */
const AROUND = 60;
/** Scripts that put no space between words, where a whole word cannot be told. */
const WITHOUT_SPACES =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const IN_WORD = '[\\p{L}\\p{M}\\p{N}]';

const inJson = (text: string) => JSON.stringify(text).slice(1, -1);

/** A pattern for a name in every form it can have in a request. */
function patternOf(text: string): string {
  const forms = [text.normalize('NFC'), text.normalize('NFD')].flatMap(
    (form) => [form, inJson(form)],
  );
  const pattern = [...new Set(forms)]
    .map((form) =>
      form
        .split(/\s+/)
        .map((word) => word.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'))
        // A line can end inside of a name, also in a text that is a value in JSON.
        .join('(?:\\s|\\\\[nrt])+'),
    )
    .join('|');
  return [...text].length <= WHOLE_WORD_MAX && !WITHOUT_SPACES.test(text)
    ? `(?<!${IN_WORD})(?:${pattern})(?!${IN_WORD})`
    : pattern;
}

/** `to`, in small or capital letters when `found` is `usual` written that way. */
function inCaseOf(found: string, usual: string, to: string): string {
  const small = found.toLowerCase();
  const capital = found.toUpperCase();
  if (found === usual || small === capital) return to;
  if (found === small) return to.toLowerCase();
  return found === capital ? to.toUpperCase() : to;
}

export class StandIns {
  private readonly names: readonly PrivateName[];
  private readonly listed?: RegExp;
  private readonly byStandIn = new Map<string, PrivateName>();

  constructor(names: readonly PrivateName[]) {
    // The longest first: "Haddad & Sons" before "Haddad".
    this.names = [...names].sort((a, b) => b.text.length - a.text.length);
    if (!names.length) return;
    this.listed = new RegExp(
      this.names.map(({ text }) => `(${patternOf(text)})`).join('|'),
      'giu',
    );
    for (const name of names)
      this.byStandIn.set(name.standIn.toLowerCase(), name);
  }

  /** The text as a model gets it. */
  hide(text: string, onHidden?: (name: PrivateName) => void): string {
    if (!this.listed) return text;
    return text.replace(this.listed, (found: string, ...groups: unknown[]) => {
      const name = this.names[groups.findIndex((group) => group !== undefined)];
      onHidden?.(name);
      return inCaseOf(found, name.text, name.standIn);
    });
  }

  /** What a model wrote, with the real names. In JSON they must not end the string they are in. */
  restore(text: string, { json = false } = {}): string {
    return text.replace(
      STAND_IN,
      (found: string, word: string, code: string) => {
        const name = this.byStandIn.get((word + code).toLowerCase());
        if (!name) return found;
        const real = inCaseOf(word + code, name.standIn, name.text);
        return json ? inJson(real) : real;
      },
    );
  }

  /** Where a stand-in may begin that is not complete yet; the length of the text when there is none. */
  unfinishedAt(text: string): number {
    let from = 0;
    for (const { 0: found, index } of text.matchAll(STAND_IN))
      from = index + found.length;
    const start = text.slice(from).search(UNFINISHED);
    return start < 0 ? text.length : from + start;
  }

  /** The places of a hidden text that hold a stand-in, with some words of the same line around each. */
  excerpts(hidden: string): string[] {
    return hidden.split('\n').flatMap((line) => this.excerptsOf(line.trim()));
  }

  private excerptsOf(text: string): string[] {
    const cuts: { from: number; to: number }[] = [];
    for (const { 0: found, index } of text.matchAll(STAND_IN)) {
      if (!this.byStandIn.has(found.toLowerCase())) continue;
      const last = cuts.at(-1);
      const to = index + found.length + AROUND;
      if (last && index - AROUND <= last.to) last.to = to;
      else cuts.push({ from: Math.max(0, index - AROUND), to });
    }
    return cuts.map(
      ({ from, to }) =>
        (from ? '…' : '') +
        text.slice(from, to) +
        (to < text.length ? '…' : ''),
    );
  }
}
