// "Talk it out": what the owner said in a voice message, sorted into things to keep. Nothing in it
// exists yet. A reminder is set and a page is written only when the owner keeps it.

export type VoiceItemKind = 'reminder' | 'note' | 'draft';

export interface VoiceItem {
  id: string;
  kind: VoiceItemKind;
  /** Of the page a note or a draft becomes; empty for a reminder. */
  title: string;
  text: string;
  /** When to remind, in ms; null when nobody said when. */
  at: number | null;
  /** The sentences it was made from, word for word; empty when the model named none. */
  said: string;
}

export interface VoiceNote {
  id: string;
  /** The conversation the voice message belongs to. */
  threadId: string;
  dotId: string;
  /** Everything that was said. */
  text: string;
  /** What the owner has not decided yet. */
  items: VoiceItem[];
  /** Something was kept already, so sorting the text again would bring it back. */
  started: boolean;
  createdAt: number;
}

/** What turns recordings into text: a provider, and one of its speech models. */
export interface SpeechModel {
  providerId: string;
  model: string;
}

/** About what 15 minutes of fast speech come to, with room to spare. */
export const VOICE_TEXT_MAX = 30_000;
export const VOICE_TITLE_MAX = 160;
export const VOICE_ITEM_MAX = 20_000;
