// One thing from a voice message: keep it as it is, change it first, or discard it.
import { useId, useState, type FormEvent } from 'react';
import {
  AlarmClock,
  Check,
  Copy,
  FileText,
  LoaderCircle,
  PenLine,
} from 'lucide-react';
import {
  VOICE_ITEM_MAX,
  VOICE_TITLE_MAX,
  type VoiceItem,
} from '../../shared/voice-notes';
import { ActionButton, useAttempt } from '../inbox/parts';
import { ReminderForm, whenText } from '../reminders/ReminderForm';

export type VoiceItemEdit = { title?: string; text?: string; at?: number };

const KINDS = {
  reminder: { label: 'Reminder', Icon: AlarmClock },
  note: { label: 'Note', Icon: FileText },
  draft: { label: 'Draft', Icon: PenLine },
};

/** Changes a note or a draft before it becomes a page. */
function PageForm({
  item,
  onSave,
  onClose,
}: {
  item: VoiceItem;
  onSave: (edit: VoiceItemEdit) => Promise<void>;
  onClose: () => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [text, setText] = useState(item.text);
  const [busy, setBusy] = useState(false);
  const { error, attempt } = useAttempt();
  const field = useId();
  const complete = !!title.trim() && !!text.trim();
  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !complete) return;
    setBusy(true);
    await attempt(() => onSave({ title: title.trim(), text: text.trim() }))();
    setBusy(false);
  };
  return (
    <form
      className="voice-form"
      aria-busy={busy}
      onSubmit={(event) => void save(event)}
    >
      <label htmlFor={`${field}-title`}>Title</label>
      <input
        id={`${field}-title`}
        type="text"
        maxLength={VOICE_TITLE_MAX}
        value={title}
        disabled={busy}
        autoFocus
        onChange={(event) => setTitle(event.target.value)}
      />
      <label htmlFor={`${field}-text`}>Text</label>
      <textarea
        id={`${field}-text`}
        rows={6}
        maxLength={VOICE_ITEM_MAX}
        value={text}
        disabled={busy}
        onChange={(event) => setText(event.target.value)}
      />
      <div className="approval-buttons">
        <button
          type="button"
          className="approval-btn is-secondary"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="approval-btn is-primary"
          disabled={busy || !complete}
        >
          {busy ? (
            <LoaderCircle
              size={14}
              className="approval-spin"
              aria-hidden="true"
            />
          ) : (
            <Check size={14} aria-hidden="true" />
          )}
          {busy ? 'Saving…' : 'Keep'}
        </button>
      </div>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </form>
  );
}

function CopyButton({ text }: { text: string }) {
  const [said, setSaid] = useState('');
  return (
    <button
      type="button"
      className="approval-btn is-secondary"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(
          () => setSaid('Copied'),
          () => setSaid('Could not copy'),
        );
      }}
    >
      <Copy size={14} aria-hidden="true" />
      <span aria-live="polite">{said || 'Copy'}</span>
    </button>
  );
}

export function VoiceItemCard({
  item,
  onKeep,
  onDiscard,
}: {
  item: VoiceItem;
  onKeep: (edit?: VoiceItemEdit) => Promise<void>;
  onDiscard: () => Promise<void>;
}) {
  const { kind, title, text, at, said } = item;
  const [changing, setChanging] = useState(false);
  const { error, attempt } = useAttempt();
  const { label, Icon } = KINDS[kind];
  const close = () => setChanging(false);
  const needsTime = kind === 'reminder' && at === null;
  return (
    <li className="voice-item">
      <p className="voice-kind">
        <Icon size={15} aria-hidden="true" />
        <strong>{label}</strong>
        {kind === 'reminder' &&
          (at === null ? (
            <span>no day yet</span>
          ) : (
            <time dateTime={new Date(at).toISOString()}>{whenText(at)}</time>
          ))}
      </p>
      {changing ? (
        kind === 'reminder' ? (
          <ReminderForm
            text={text}
            at={at ?? undefined}
            label="Keep"
            onSave={onKeep}
            onClose={close}
          />
        ) : (
          <PageForm item={item} onSave={onKeep} onClose={close} />
        )
      ) : (
        <>
          {title && <h3 className="voice-title">{title}</h3>}
          <p className="voice-text">{text}</p>
          <div className="approval-buttons voice-buttons">
            <ActionButton
              label="Discard"
              busyLabel="Discarding…"
              onAction={attempt(onDiscard)}
            />
            {kind === 'draft' && <CopyButton text={text} />}
            <button
              type="button"
              className={`approval-btn is-${needsTime ? 'primary' : 'secondary'}`}
              onClick={() => setChanging(true)}
            >
              {needsTime ? 'Choose a day…' : 'Change…'}
            </button>
            {!needsTime && (
              <ActionButton
                tone="primary"
                label="Keep"
                busyLabel="Saving…"
                icon={<Check size={14} aria-hidden="true" />}
                onAction={attempt(() => onKeep())}
              />
            )}
          </div>
        </>
      )}
      {said && (
        <p className="voice-said">
          You said: <q>{said}</q>
        </p>
      )}
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
