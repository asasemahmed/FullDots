// Voice messages from Telegram. The SDK would load every recording itself and keep it in memory until
// FullDots stops. So a voice message goes past it as a line of text that names the recording, and
// FullDots loads the recording when its turn comes, and drops it when the text is there.
import type { IncomingTurn } from '@copilotkit/channels-core';
import { z } from 'zod';
import { SpeechError, type Recording } from '../voice-notes/transcribe.js';

export const RECORDING_MINUTES = 15;
export const RECORDING_BYTES = 15 * 1024 * 1024;
const DOWNLOAD_MS = 60_000;

const media = z.object({
  file_id: z.string(),
  mime_type: z.string().default('audio/ogg'),
  duration: z.number(),
  file_size: z.number().default(0),
});
const spoken = z.object({ voice: media.optional(), audio: media.optional() });
export type RecordingRef = z.infer<typeof media>;

const marked = z.object({ recording: media });

const silent = <T extends object>(message: T): T => ({
  ...message,
  voice: undefined,
  audio: undefined,
});

/** The message as the SDK gets it: the recording under a name it does not know. */
export function asTextMessage<T extends object>(message: T): T {
  const { voice, audio } = spoken.safeParse(message).data ?? {};
  const recording = voice ?? audio;
  const { caption, reply_to_message: answered } = message as {
    caption?: string;
    reply_to_message?: object;
  };
  return {
    ...message,
    // The SDK also loads the recording a message answers to.
    ...(answered && { reply_to_message: silent(answered) }),
    ...(recording && {
      ...silent({}),
      caption: undefined,
      text: caption?.trim() || 'Voice message',
      recording,
    }),
  };
}

/** The recording an incoming message names, if it is a voice message. */
export const recordingOf = (
  event: Pick<IncomingTurn, 'identityContext'>,
): RecordingRef | undefined =>
  marked.safeParse(event.identityContext.raw).data?.recording;

const tooLong = () =>
  new SpeechError(
    `That recording is too long. I can take up to ${RECORDING_MINUTES} minutes at once.`,
  );
const unreachable = () =>
  new SpeechError('I could not get that recording from Telegram. Try again.');

/**
 * Loads a recording into memory. The address of a file holds the token of the bot, so an error from
 * here never says what went wrong with it.
 */
export async function loadRecording(
  { duration, file_size, mime_type }: RecordingRef,
  address: () => Promise<string>,
  signal: AbortSignal,
): Promise<Recording> {
  if (duration > RECORDING_MINUTES * 60 || file_size > RECORDING_BYTES)
    throw tooLong();
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    const response = await fetch(await address(), {
      signal: AbortSignal.any([signal, AbortSignal.timeout(DOWNLOAD_MS)]),
      redirect: 'error',
    });
    if (!response.ok || !response.body) throw unreachable();
    for await (const part of response.body) {
      size += part.byteLength;
      // Longer than Telegram said. Leaving the loop also ends the download.
      if (size > RECORDING_BYTES) break;
      parts.push(part);
    }
  } catch {
    throw unreachable();
  }
  if (size > RECORDING_BYTES) throw tooLong();
  return { bytes: new Uint8Array(Buffer.concat(parts)), mimeType: mime_type };
}
