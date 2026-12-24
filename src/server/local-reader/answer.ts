// What may leave of an answer about a private file. The local model is asked to be brief and to use its own
// words, but it is a small model, and the question can ask for more. So this does not rely on it.
import { redactForStorage } from '../redaction.js';

export const ANSWER_CHARS = 600;
/** A longer piece that is word for word in the file is the file, not an answer. */
export const QUOTE_CHARS = 160;
const CUT = '[long quote left out]';

const oneLine = (text: string) => text.replace(/\s+/g, ' ').trim();

export function withoutLongQuotes(answer: string, source: string): string {
  const text = oneLine(answer);
  const file = oneLine(source);
  let kept = '';
  let at = 0;
  while (at < text.length) {
    let end = at + QUOTE_CHARS;
    if (end > text.length || !file.includes(text.slice(at, end))) {
      kept += text[at++];
      continue;
    }
    while (end < text.length && file.includes(text.slice(at, end + 1))) end++;
    kept += CUT;
    at = end;
  }
  return kept;
}

/** The answer as it leaves, or undefined when this part of the file had none. */
export function answerFrom(raw: string, source: string): string | undefined {
  // Some local servers send what the model thought as a part of its text.
  const said = raw.replace(/<think>[\s\S]*?(<\/think>|$)/g, '').trim();
  if (!said || /^\W*NOTHING\b/.test(said) || /^\W*nothing\W*$/i.test(said))
    return undefined;
  const text = Array.from(redactForStorage(withoutLongQuotes(said, source)));
  return text.length > ANSWER_CHARS
    ? `${text.slice(0, ANSWER_CHARS - 1).join('')}…`
    : text.join('');
}
