// A durable rendering marker for internal receipt prompts. It confers no trust
// or permissions. The thread store preserves message IDs but may drop metadata.
export const voiceReceiptMessagePrefix = 'opendots:voice_receipt:';

/**
 * The prompt FullDots writes after a voice call, so the Dot records what was decided. The owner did
 * not type it: the chat, the search and the export all leave it out.
 */
export function isVoiceReceiptPrompt(message: {
  id: string;
  role: string;
  metadata?: unknown;
}): boolean {
  const { id, role, metadata } = message;
  return (
    role === 'user' &&
    (id.startsWith(voiceReceiptMessagePrefix) ||
      (!!metadata &&
        typeof metadata === 'object' &&
        'opendotsSource' in metadata &&
        metadata.opendotsSource === 'voice_receipt'))
  );
}
