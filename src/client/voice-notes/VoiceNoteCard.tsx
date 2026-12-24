// A voice message in the Inbox: what it was sorted into, and everything that was said.
import { useId, useState, type FormEvent } from 'react';
import { LoaderCircle, MessageSquare, RotateCw, Trash2 } from 'lucide-react';
import type { Dot } from '../../shared/types';
import {
  VOICE_TEXT_MAX,
  type VoiceItem,
  type VoiceNote,
} from '../../shared/voice-notes';
import { ActionButton, Who, useAttempt } from '../inbox/parts';
import { VoiceItemCard, type VoiceItemEdit } from './VoiceItemCard';
import './voice-notes.css';

export interface VoiceNoteActions {
  /** Sorts the text again, as the owner corrected it. */
  correct: (id: string, text: string) => Promise<void>;
  /** Throws the whole message away. */
  remove: (id: string) => Promise<void>;
  keep: (id: string, itemId: string, edit?: VoiceItemEdit) => Promise<void>;
  discard: (id: string, itemId: string) => Promise<void>;
}

/** The text of the recording, which the owner can correct until something was kept. */
function Transcript({
  text,
  open,
  locked,
  onSort,
}: {
  text: string;
  open: boolean;
  locked: boolean;
  onSort: (text: string) => Promise<void>;
}) {
  const [draft, setDraft] = useState(text);
  const [busy, setBusy] = useState(false);
  const { error, attempt } = useAttempt();
  const field = useId();
  const sort = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !draft.trim()) return;
    setBusy(true);
    await attempt(() => onSort(draft.trim()))();
    setBusy(false);
  };
  return (
    <details className="voice-transcript" open={open}>
      <summary>Everything you said</summary>
      {locked ? (
        <p>{text}</p>
      ) : (
        <form
          className="voice-form"
          aria-busy={busy}
          onSubmit={(event) => void sort(event)}
        >
          <label htmlFor={field}>
            Correct what was misheard, and it is sorted again.
          </label>
          <textarea
            id={field}
            rows={5}
            maxLength={VOICE_TEXT_MAX}
            value={draft}
            disabled={busy}
            onChange={(event) => setDraft(event.target.value)}
          />
          <button
            type="submit"
            className="approval-btn is-secondary"
            disabled={busy || !draft.trim()}
          >
            {busy ? (
              <LoaderCircle
                size={14}
                className="approval-spin"
                aria-hidden="true"
              />
            ) : (
              <RotateCw size={14} aria-hidden="true" />
            )}
            {busy ? 'Sorting…' : 'Sort again'}
          </button>
          {error && (
            <p className="approval-error" role="alert">
              {error}
            </p>
          )}
        </form>
      )}
    </details>
  );
}

export function VoiceNoteCard({
  note: { id, text, items, started, threadId, createdAt },
  dot,
  where,
  actions,
  onOpenThread,
}: {
  note: VoiceNote;
  dot?: Dot;
  where: string;
  actions: VoiceNoteActions;
  onOpenThread: (threadId: string) => void;
}) {
  const { error, attempt } = useAttempt();
  return (
    <li className="approval-card inbox-card">
      <Who dot={dot} where={where} at={createdAt} />
      <p className="voice-intro">
        {items.length
          ? 'This is what I made of your voice message. Nothing is saved or sent until you keep it.'
          : 'I wrote down your voice message, but could not sort it.'}
      </p>
      {items.length > 0 && (
        <ul className="voice-items">
          {items.map((item: VoiceItem) => (
            <VoiceItemCard
              key={item.id}
              item={item}
              onKeep={(edit) => actions.keep(id, item.id, edit)}
              onDiscard={() => actions.discard(id, item.id)}
            />
          ))}
        </ul>
      )}
      <Transcript
        // A corrected text comes back with other cards.
        key={text}
        text={text}
        open={!items.length}
        locked={started}
        onSort={(corrected) => actions.correct(id, corrected)}
      />
      <div className="approval-footer">
        <div className="approval-footer-start">
          <button
            type="button"
            className="approval-link has-icon"
            onClick={() => onOpenThread(threadId)}
          >
            <MessageSquare size={13} aria-hidden="true" />
            Open conversation
          </button>
          <ActionButton
            tone="link"
            label={started ? 'Discard the rest' : 'Discard all'}
            busyLabel="Discarding…"
            icon={<Trash2 size={13} aria-hidden="true" />}
            onAction={attempt(() => actions.remove(id))}
          />
        </div>
      </div>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
