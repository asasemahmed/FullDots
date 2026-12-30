// Reads a block of OpenUI Lang (github.com/thesysdev/openui), the language a Dot writes when it draws inside a reply.
//
//   root = Compare(["Price"], [Option("Basic", ["4 €"]), plus], "Basic")
//   plus = Option("Plus", ["9 €"])
//
// Only what a Dot says is read: texts, numbers, lists, calls and names of other lines. State, queries and
// actions of the language are not. A model makes mistakes, and a reply arrives in pieces, so nothing here
// ever fails: what is there is read, and `open` says that something is still missing.

/** A text or a number, as it was written: 4.50 stays 4.50. */
export interface Written {
  text: string;
  /** In quotes, or not a plain number. */
  quoted: boolean;
  /** The block ended inside it. */
  cut?: true;
}
export interface Call {
  /** Empty for a list in braces: {label: "x"}. */
  name: string;
  args: Value[];
  named: Map<string, Value>;
}
interface Ref {
  ref: string;
}
/** Null: left out, or nothing that can be read. */
export type Value = Written | Call | Value[] | null;
type Raw = Written | Call | Ref | Raw[] | null;

const MAX_DEPTH = 24;
/** Names can stand for each other, so a short text could ask for endlessly much. */
const MAX_VALUES = 40_000;

export const isWritten = (value: Value | undefined): value is Written =>
  !!value && 'text' in value;
export const isCall = (value: Value | undefined): value is Call =>
  !!value && 'args' in value;

const LINE_NAME = /(\$?[\p{L}_][\p{L}\p{N}_]*)[ \t]*=(?!=)/uy;
const WORD = /[\p{L}_$][\p{L}\p{N}_]*/uy;
const PLAIN_NUMBER = /[+-]?(?:\d+(?:\.\d+)?|\.\d+)(?:[eE][+-]?\d+)?/y;
const ENDS_VALUE = /[ \t\r]*(?:[,\])};\n]|$)/y;
/** Outside of every bracket, a comma is part of a sentence. */
const ENDS_LINE = /[ \t\r]*(?:[;\n]|$)/y;
const ENDS_KEY = /[ \t\r]*(?:[:,\])};\n]|$)/y;
const NAMES_VALUE = /\s*[:=](?!=)/y;
const SPACE = /(?:\s|\/\/[^\n]*)+/y;
const ESCAPED: Record<string, string> = {
  n: '\n',
  t: '\t',
  r: '',
  b: '',
  f: '',
};

class BlockReader {
  /** The text ended inside something. */
  open = false;
  private at = 0;
  private lists = 0;
  private calls = 0;

  constructor(private text: string) {}

  lines(): { name: string; value: Raw }[] {
    const lines: { name: string; value: Raw }[] = [];
    for (;;) {
      this.take(SPACE);
      if (this.done()) return lines;
      const start = this.at;
      const name = this.take(LINE_NAME)?.[1] ?? '';
      const value = this.value(0);
      if (value !== undefined) lines.push({ name, value });
      if (this.at === start) this.at += 1;
      else {
        // What still stands on this line belongs to nothing, but its words are not lost.
        const end = this.text.indexOf('\n', this.at);
        const rest = this.text
          .slice(this.at, end < 0 ? undefined : end)
          .replace(/^[\s,;)\]}]+/, '')
          .trim();
        if (/[\p{L}\p{N}]/u.test(rest) && !rest.startsWith('//'))
          lines.push({ name: '', value: { text: rest, quoted: true } });
        this.at = end < 0 ? this.text.length : end;
      }
    }
  }

  private done() {
    return this.at >= this.text.length;
  }
  private take(pattern: RegExp): RegExpExecArray | null {
    pattern.lastIndex = this.at;
    const found = pattern.exec(this.text);
    if (found) this.at = pattern.lastIndex;
    return found;
  }
  private comes(pattern: RegExp, at = this.at): boolean {
    pattern.lastIndex = at;
    return pattern.test(this.text);
  }

  /** Undefined: there is no value here. */
  private value(depth: number): Raw | undefined {
    this.take(SPACE);
    const char = this.text[this.at];
    if (char === undefined) {
      this.open = true;
      return undefined;
    }
    if (',;])}'.includes(char)) return undefined;
    if (char === '"' || char === "'") return this.quoted(char, ENDS_VALUE);
    if (char === '[' || char === '{') {
      this.at += 1;
      if (depth >= MAX_DEPTH) return null;
      return char === '[' ? this.list(depth) : this.fields('', '}', depth);
    }
    const start = this.at;
    const ends = depth ? ENDS_VALUE : ENDS_LINE;
    const number = this.take(PLAIN_NUMBER);
    if (number) {
      if (this.done() && depth) {
        // More digits may still come.
        this.open = true;
        return undefined;
      }
      if (this.comes(ends)) return { text: number[0], quoted: false };
      this.at = start;
    }
    const word = this.take(WORD)?.[0];
    if (word) {
      if (this.text[this.at] === '(') {
        this.at += 1;
        return depth >= MAX_DEPTH ? null : this.fields(word, ')', depth);
      }
      if (this.done()) this.open = true;
      if (this.comes(ends)) {
        if (word === 'null' || word === 'undefined') return null;
        if (word === 'true') return { text: '✓', quoted: true };
        if (word === 'false') return { text: '✗', quoted: true };
        return { ref: word };
      }
      this.at = start;
    }
    // Words without quotes, such as 12 € or 2026-01-05.
    const stops = depth ? ',;])}\n' : '\n';
    while (!this.done() && !stops.includes(this.text[this.at]!)) this.at += 1;
    return { text: this.text.slice(start, this.at).trim(), quoted: true };
  }

  /** A quote inside a text ends it only where a text can end, so that 27" monitor stays whole. */
  private quoted(quote: string, ends: RegExp): Written {
    let text = '';
    for (this.at += 1; !this.done(); this.at += 1) {
      const char = this.text[this.at]!;
      if (char === quote && this.comes(ends, this.at + 1)) {
        this.at += 1;
        return { text, quoted: true };
      }
      if (char !== '\\') {
        text += char;
        continue;
      }
      this.at += 1;
      const next = this.text[this.at] ?? '';
      const code = /^[\da-f]{4}/i.exec(
        next === 'u' ? this.text.slice(this.at + 1, this.at + 5) : '',
      )?.[0];
      text += code
        ? String.fromCharCode(parseInt(code, 16))
        : (ESCAPED[next] ?? next);
      if (code) this.at += 4;
    }
    this.open = true;
    return { text, quoted: true, cut: true };
  }

  private list(depth: number): Raw[] {
    const items: Raw[] = [];
    this.lists += 1;
    let filled = false;
    for (;;) {
      this.take(SPACE);
      const char = this.text[this.at];
      if (char === undefined) this.open = true;
      // A bracket of what is around this list: its own was forgotten.
      const forgotten = (char === ')' || char === '}') && this.calls > 0;
      if (char === undefined || char === ']' || forgotten) {
        if (char === ']') this.at += 1;
        this.lists -= 1;
        return items;
      }
      if (char === ',') {
        if (!filled) items.push(null);
        filled = false;
        this.at += 1;
        continue;
      }
      const value = this.value(depth + 1);
      if (value === undefined) {
        if (!this.done()) this.at += 1;
        continue;
      }
      items.push(value);
      filled = true;
    }
  }

  private fields(name: string, end: ')' | '}', depth: number): Call {
    const args: Raw[] = [];
    const named = new Map<string, Raw>();
    this.calls += 1;
    let filled = false;
    for (;;) {
      this.take(SPACE);
      const char = this.text[this.at];
      if (char === undefined) this.open = true;
      const forgotten = char === ']' && this.lists > 0;
      if (char === undefined || char === ')' || char === '}' || forgotten) {
        if (char === end) this.at += 1;
        else if (char && !forgotten) {
          // The other bracket: taken for the one that was meant.
          this.at += 1;
        }
        this.calls -= 1;
        return {
          name,
          args: args as Value[],
          named: named as Map<string, Value>,
        };
      }
      if (char === ',') {
        if (!filled) args.push(null);
        filled = false;
        this.at += 1;
        continue;
      }
      const key = this.key();
      const value = this.value(depth + 1);
      if (value === undefined) {
        if (!this.done() && !key) this.at += 1;
        if (key) filled = true;
        continue;
      }
      if (key) named.set(key.toLowerCase(), value);
      else args.push(value);
      filled = true;
    }
  }

  /** The name in front of a value: values = [1], or "values": [1]. */
  private key(): string | undefined {
    const start = this.at;
    const char = this.text[start]!;
    const key =
      char === '"' || char === "'"
        ? this.quoted(char, ENDS_KEY).text
        : this.take(WORD)?.[0];
    if (
      key &&
      !this.done() &&
      this.take(NAMES_VALUE) &&
      // An address, not a name: https://…
      !this.text.startsWith('//', this.at)
    )
      return key;
    this.at = start;
    return undefined;
  }
}

/**
 * What each line of a block says that no other line uses. `open`: something is still missing. `cut`: it
 * ends in the middle of something.
 */
export function readBlock(code: string): {
  values: Value[];
  open: boolean;
  cut: boolean;
} {
  const reader = new BlockReader(code);
  const lines = reader.lines();
  let { open } = reader;
  const byName = new Map(lines.map(({ name, value }) => [name, value]));
  const used = new Set<string>();
  const inUse = new Set<string>();
  let left = MAX_VALUES;
  const filled = (value: Raw, depth: number): Value => {
    left -= 1;
    if (!value || left < 0 || depth > MAX_DEPTH * 2) return null;
    if (Array.isArray(value))
      return value.map((item) => filled(item, depth + 1));
    if ('ref' in value) {
      const { ref } = value;
      if (!byName.has(ref)) {
        // It may still be written, or it is a text without quotes.
        open = true;
        return { text: ref, quoted: true };
      }
      if (inUse.has(ref)) return null;
      used.add(ref);
      inUse.add(ref);
      const found = filled(byName.get(ref)!, depth + 1);
      inUse.delete(ref);
      return found;
    }
    if ('text' in value) return value;
    return {
      name: value.name,
      args: value.args.map((item) => filled(item as Raw, depth + 1)),
      named: new Map(
        [...value.named].map(([key, item]) => [
          key,
          filled(item as Raw, depth + 1),
        ]),
      ),
    };
  };
  const values = lines.map(({ name, value }) => {
    if (name) inUse.add(name);
    const read = filled(value, 0);
    inUse.delete(name);
    return { name, read };
  });
  return {
    values: values
      .filter(({ name }) => !used.has(name))
      .map(({ read }) => read),
    open,
    cut: reader.open,
  };
}
