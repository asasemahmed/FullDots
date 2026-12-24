// Speech to text, by the provider the owner chose for it. OpenAI, Groq, Mistral and the Whisper servers
// people run at home share one request for this. The recording is only ever in memory: it is not
// written to a file or the database, and it is gone when the text is there.
import type { SpeechModel } from '../../shared/voice-notes.js';
import type { ModelProviderRegistry } from '../model-providers.js';
import { httpErrorText } from '../provider-error.js';

const TIMEOUT_MS = 120_000;
/** Servers tell the format from the name of the file. */
const ENDINGS: Record<string, string> = {
  'audio/ogg': 'ogg',
  'audio/opus': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/m4a': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/wav': 'wav',
  'audio/x-wav': 'wav',
  'audio/webm': 'webm',
  'audio/flac': 'flac',
};

export interface Recording {
  bytes: Uint8Array<ArrayBuffer>;
  mimeType: string;
}

/** Its message is for the owner. */
export class SpeechError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'SpeechError';
  }
}

/** The chosen speech model, once it is certain that its provider can be asked. */
export function speechModelIn(
  models: Pick<ModelProviderRegistry, 'get'>,
  speech: SpeechModel | null | undefined,
): SpeechModel {
  if (!speech)
    throw new SpeechError(
      'I cannot listen to voice messages yet. Choose what turns them into text in FullDots, under Settings → Channels → Voice messages. It can run on your own computer.',
    );
  // Without this check another provider would take its place, and get the recording.
  if (!models.get(speech.providerId)?.enabled)
    throw new SpeechError(
      'The provider for voice messages is gone or turned off. Choose another one in FullDots, under Settings → Channels → Voice messages.',
    );
  return speech;
}

export async function transcribe(input: {
  models: Pick<ModelProviderRegistry, 'resolve' | 'redact'>;
  speech: SpeechModel;
  recording: Recording;
  signal: AbortSignal;
}): Promise<string> {
  const { models, speech, recording, signal } = input;
  const limit = AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]);
  try {
    const provider = models.resolve(speech);
    const type = recording.mimeType.split(';')[0]!.trim().toLowerCase();
    const form = new FormData();
    form.set('model', speech.model);
    form.set(
      'file',
      new Blob([recording.bytes], { type }),
      `recording.${ENDINGS[type] ?? 'ogg'}`,
    );
    const response = await provider.fetch(
      `${provider.baseURL}/audio/transcriptions`,
      {
        method: 'POST',
        headers: {
          ...provider.defaultHeaders,
          Authorization: `Bearer ${provider.apiKey}`,
        },
        body: form,
        signal: limit,
      },
    );
    if (!response.ok) throw new Error(await httpErrorText(response));
    const { text } = (await response.json()) as { text?: unknown };
    if (typeof text !== 'string')
      throw new Error('The server answered without a text.');
    if (!text.trim())
      throw new SpeechError('I could not hear any words in that recording.');
    return text.trim();
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof SpeechError) throw error;
    const reason = limit.aborted
      ? 'It took too long.'
      : error instanceof Error
        ? error.message
        : 'The provider could not be reached.';
    throw new SpeechError(
      `I could not turn that into text. ${models.redact(reason)}`,
      { cause: error },
    );
  }
}
