/** The tool with which a Dot writes to another one. */
export const MESSAGE_DOT = 'message_dot';
export const MESSAGE_MAX = 4000;

const BEFORE = ' writes to you:\n\n';
const AFTER = '\n\nYour reply in this chat goes to ';

/** What the other Dot reads. */
export const messagePrompt = (from: string, message: string): string =>
  `${from}${BEFORE}${message}${AFTER}${from} by itself, as you write it: do not use ${MESSAGE_DOT} to answer. If something is missing that ${from} can know, ask it in your reply; ${from} can write back.`;

/** Who wrote what in such a text, for the task list; undefined for other work. */
export function messageIn(
  prompt: string,
): { from: string; message: string } | undefined {
  const at = prompt.indexOf(BEFORE);
  const end = prompt.lastIndexOf(AFTER);
  return at > 0 && end > at
    ? {
        from: prompt.slice(0, at),
        message: prompt.slice(at + BEFORE.length, end),
      }
    : undefined;
}
