// Turns what the owner said into things to keep, and creates each one only when they keep it.
import { dayAndTime } from '../../shared/clock-schedule.js';
import type { Dot } from '../../shared/types.js';
import type { VoiceItem, VoiceNote } from '../../shared/voice-notes.js';
import type { Pages } from '../pages.js';
import type { Writer } from '../practice-writer.js';
import type { ReminderService } from '../reminders/service.js';
import { numbered, readItems, sentencesOf, sortPrompt } from './sort.js';
import type { VoiceNoteStore } from './store.js';

const TIMEOUT_MS = 90_000;

export interface VoiceNotesDeps {
  notes: VoiceNoteStore;
  dot: (dotId: string) => Dot | undefined;
  /** One model call without tools. */
  write: Writer;
  reminders: Pick<ReminderService, 'set'>;
  pages: Pick<Pages, 'create'>;
  /** The owner's time zone now. */
  timeZone: () => string;
  /** Called after every change; the platform emits `inbox.changed`. */
  changed?: () => void;
  now?: () => number;
}

export class VoiceNoteError extends Error {
  constructor(
    message: string,
    readonly status: 400 | 404 | 409 | 502,
  ) {
    super(message);
    this.name = 'VoiceNoteError';
  }
}

/** What the owner changed on a card before keeping it. */
export interface ItemEdit {
  title?: string;
  text?: string;
  at?: number;
}

export class VoiceNotes {
  private readonly now: () => number;

  constructor(private deps: VoiceNotesDeps) {
    this.now = deps.now ?? Date.now;
  }

  /**
   * Sorts a voice message and puts it in the Inbox. Undefined when there is nothing in it to keep:
   * then it is a message to the Dot like any other. When the model fails, the text is there to try
   * again.
   */
  async take(input: {
    threadId: string;
    dotId: string;
    text: string;
    signal: AbortSignal;
  }): Promise<VoiceNote | undefined> {
    const { threadId, dotId, text, signal } = input;
    let items: VoiceItem[] = [];
    try {
      items = await this.sort(dotId, text, signal);
      if (!items.length) return undefined;
    } catch {
      signal.throwIfAborted();
    }
    const note = this.deps.notes.create({
      threadId,
      dotId,
      text,
      items,
      createdAt: this.now(),
    });
    this.deps.changed?.();
    return note;
  }

  /** What the Dot answers to a voice message it sorted. */
  summary({ items }: VoiceNote): string {
    if (!items.length)
      return 'I wrote down what you said, but could not sort it. The text is in your Inbox, where you can try again.';
    const names = { reminder: 'Reminder', note: 'Note', draft: 'Draft' };
    return [
      'I put this in your Inbox:',
      ...items.map(({ kind, title, text, at }) => {
        const when =
          kind !== 'reminder'
            ? ''
            : at === null
              ? ', no day yet'
              : `, ${dayAndTime(at, this.deps.timeZone(), this.now())}`;
        return `- ${names[kind]}${when}: ${title || text}`;
      }),
      '',
      'Nothing is saved or sent until you keep it.',
    ].join('\n');
  }

  /** Sorts the text again after the owner corrected it. */
  async correct(id: string, text: string): Promise<VoiceNote> {
    const { dotId } = this.requireUntouched(id);
    let items: VoiceItem[];
    try {
      items = await this.sort(dotId, text, AbortSignal.timeout(TIMEOUT_MS));
    } catch (error) {
      throw new VoiceNoteError(
        `The text could not be sorted. ${error instanceof Error ? error.message : ''}`.trim(),
        502,
      );
    }
    // The owner may have kept something while the model was working.
    const note = { ...this.requireUntouched(id), text, items };
    this.deps.notes.save(note);
    this.deps.changed?.();
    return note;
  }

  /** Creates the thing on a card: a reminder, or a page in the Space of the Dot. */
  keep(id: string, itemId: string, edit: ItemEdit = {}) {
    const { note, item } = this.find(id, itemId);
    const { threadId, dotId } = note;
    const { title, text, at } = { ...item, ...edit };
    if (item.kind === 'reminder') {
      if (at === null) throw new VoiceNoteError('Choose a day and time.', 400);
      this.deps.reminders.set({ text, at, dotId, threadId });
    } else {
      const dot = this.deps.dot(dotId);
      if (!dot) throw new VoiceNoteError('Its Dot no longer exists.', 404);
      this.deps.pages.create(dot.spaceId, { title, content: text }, threadId);
    }
    this.settle(note, itemId, true);
  }

  /** Keeps every card that is complete, for the button in Telegram. */
  keepAll(id: string): { kept: number; left: number } {
    const items = this.deps.notes.get(id)?.items ?? [];
    let kept = 0;
    for (const item of items)
      try {
        this.keep(id, item.id);
        kept++;
      } catch {
        // Without a day, or its time has passed by now: it stays in the Inbox.
      }
    return { kept, left: items.length - kept };
  }

  discard(id: string, itemId: string) {
    const { note } = this.find(id, itemId);
    this.settle(note, itemId, note.started);
  }

  remove(id: string) {
    if (!this.deps.notes.delete(id)) this.require(id);
    this.deps.changed?.();
  }

  private async sort(dotId: string, text: string, signal: AbortSignal) {
    const dot = this.deps.dot(dotId);
    if (!dot) throw new Error('Its Dot no longer exists.');
    const clock = { now: this.now(), timeZone: this.deps.timeZone() };
    const sentences = sentencesOf(text);
    const answer = await this.deps.write({
      dot,
      system: sortPrompt(clock),
      prompt: numbered(sentences),
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    const items = readItems(answer, sentences, clock);
    if (!items) throw new Error('The model answered with something else.');
    return items;
  }

  /** Takes a decided card away, and the voice message with the last one. */
  private settle(note: VoiceNote, itemId: string, started: boolean) {
    const items = note.items.filter((item) => item.id !== itemId);
    if (items.length) this.deps.notes.save({ ...note, items, started });
    else this.deps.notes.delete(note.id);
    this.deps.changed?.();
  }

  private require(id: string): VoiceNote {
    const note = this.deps.notes.get(id);
    if (!note) throw new VoiceNoteError('Voice message not found.', 404);
    return note;
  }

  private requireUntouched(id: string): VoiceNote {
    const note = this.require(id);
    if (note.started)
      throw new VoiceNoteError(
        'You kept something from this message already. Change the cards that are left instead.',
        409,
      );
    return note;
  }

  private find(id: string, itemId: string) {
    const note = this.require(id);
    const item = note.items.find((one) => one.id === itemId);
    if (!item) throw new VoiceNoteError('That was decided already.', 404);
    return { note, item };
  }
}
