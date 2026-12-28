const CONTROL_OR_FORMAT_RE = /[\p{Cc}\p{Cf}\p{Bidi_Control}]/gu;

/**
 * Escapes control characters (C0 and C1 excluding LF and TAB) as literal \uXXXX,
 * and escapes bidi/format control characters so they cannot hide or reorder commands.
 */
export function escapePreviewText(text: string): string {
  return text.replace(CONTROL_OR_FORMAT_RE, (ch) => {
    if (ch === '\n' || ch === '\t') return ch;
    const code = ch.codePointAt(0);
    if (code !== undefined && code <= 0xffff) {
      return `\\u${code.toString(16).toUpperCase().padStart(4, '0')}`;
    }
    let out = '';
    for (let i = 0; i < ch.length; i++) {
      out += `\\u${ch.charCodeAt(i).toString(16).toUpperCase().padStart(4, '0')}`;
    }
    return out;
  });
}
