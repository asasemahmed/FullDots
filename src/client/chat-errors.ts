/** True when the model provider said it is overloaded or briefly down (after FullDots' retries). */
export const isProviderBusyMessage = (text: string) =>
  /\b(429|50[234]) status code|^(Error: )?(429|50[234]) |service unavailable|high demand|overloaded|rate limit/i.test(
    text,
  );

const TOO_LONG =
  /context.?length|maximum context|context window|prompt is too long|too many (input )?tokens|exceeds? the (available )?context/i;
const NO_CREDIT =
  /insufficient.?(quota|balance|credit|funds)|exceeded your current quota|credit balance|^(Error: )?402\b/i;
const BROKE_OFF =
  /stream ended without|^terminated$|socket hang up|ECONNRESET/i;

/** True when the server refused the turn because the Dot was busy with other work. */
export const isBusyMessage = (text: string) => /busy with /i.test(text);

/** True when another turn (in a group chat, perhaps another Dot's) is running in this conversation. */
export const isThreadRunningMessage = (text: string) =>
  /thread already running|is answering in this chat/i.test(text);

/**
 * dot: the Dot is busy elsewhere (stop its other work); thread: a turn runs in this very chat (stop
 * that turn); undefined: not a busy refusal.
 */
export function busyKind(text: string): 'dot' | 'thread' | undefined {
  if (isThreadRunningMessage(text)) return 'thread';
  if (isBusyMessage(text)) return 'dot';
  return undefined;
}

/** What the chat says when a turn already runs here, naming the Dot whose turn it is when known. */
export function threadRunningMessage(name?: string): string {
  return `${name ?? 'Another Dot'} is answering in this chat right now. Your message is kept: send it again when it is done, or stop the other work.`;
}

/**
 * What the chat says when a turn produced no reply. A busy refusal is shown as it is, because the
 * message was kept and can be sent again once the Dot is free; other reasons keep their prefix.
 */
export function turnErrorMessage(
  runError: string,
  runningName?: string,
): string {
  if (isThreadRunningMessage(runError))
    return threadRunningMessage(runningName);
  if (isBusyMessage(runError))
    return `${runError} Your message is kept: send it again when the Dot is free.`;
  const said = /status code \(no body\)/.test(runError)
    ? ''
    : ` The provider said: ${runError}`;
  if (TOO_LONG.test(runError))
    return `This chat is too long for the model. Start a new chat, choose a model that can read more, or set a lower CHAT_HISTORY_MAX_TOKENS.${said}`;
  if (NO_CREDIT.test(runError))
    return `Your account at the AI provider has no credit left, or its limit is used up. Add credit there, or choose another model.${said}`;
  if (isProviderBusyMessage(runError))
    return `The AI provider is overloaded right now. FullDots tried again a few times without luck. Send your message again in a minute, or pick another model in Settings → Models.${said}`;
  if (BROKE_OFF.test(runError))
    return 'The connection to the AI provider broke off in the middle of the reply. Retry the message to ask again.';
  return runError
    ? `The model could not answer: ${runError}`
    : 'The current turn returned no response. Check the runtime connection and retry.';
}
