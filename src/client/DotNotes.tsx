// What a Dot remembers about its owner, made visible: one editable note per Dot, its history, and the
// opt-in switch that lets the Dot propose lines (which wait in the Inbox). Used in the Dot form, which saves
// the note with everything else, and in a sheet opened from the chat header, which has a button for it.
// Nothing here saves on its own: every change is the owner's click.
import { useEffect, useId, useRef, useState } from 'react';
import { NotebookPen, X } from 'lucide-react';
import { api } from './api';
import { actsWithFullAccess } from './dot-access';
import { useModalDialog } from './useModalDialog';
import { relativeTime } from './ApprovalsView';
import { DotSwitchRow } from './dot-form';
import { Mascot, dotLook } from './Mascot';
import {
  NOTE_MAX,
  type DotNote,
  type DotNoteVersion,
  type NoteVersionReason,
} from '../shared/notes';
import type { Dot } from '../shared/types';
import './dot-list.css';
import './dot-notes.css';

const REASON_LABELS: Record<NoteVersionReason, string> = {
  edit: 'before you edited it',
  clear: 'before you cleared it',
  proposal: 'before a saved suggestion',
};

/** How full the note is before its length is worth a word. */
const NEARLY_FULL = NOTE_MAX * 0.8;

/** The first part of an older text, on one line, for the history list. */
export function versionPreview(text: string, max = 140): string {
  const flat = Array.from(text.replace(/\s+/g, ' ').trim());
  return flat.length > max
    ? `${flat.slice(0, max - 1).join('')}…`
    : flat.join('');
}

export interface DotNotesViewProps {
  dot: Pick<Dot, 'name' | 'memoryAllowed' | 'fullAccess' | 'agentEndpoint'>;
  loaded: boolean;
  draft: string;
  /** The box differs from what is stored. */
  dirty: boolean;
  versions: DotNoteVersion[];
  proposals: boolean;
  busy?: 'save' | 'clear' | 'restore' | 'switch';
  /** Waiting for the owner to confirm Clear. */
  confirming?: boolean;
  /** A short line after something worked, announced politely. */
  status?: string;
  error?: string;
  onDraft: (text: string) => void;
  /** Left out in the Dot form, whose own button saves the note too. */
  onSave?: () => void;
  onAskClear: () => void;
  onCancelClear: () => void;
  onClear: () => void;
  onRestore: (versionId: string) => void;
  onProposals: (value: boolean) => void;
  /** Current time for "5 min ago"; injectable for tests. */
  now?: number;
  /** Nothing is saved yet: Clear only empties the field, and has nothing to ask. */
  unsaved?: boolean;
}

/** The note over props: the container below holds what is saved and the requests. */
export function DotNotesView(props: DotNotesViewProps) {
  const { dot, versions, busy, confirming, onSave } = props;
  const id = useId();
  const now = props.now ?? Date.now();
  const locked = !props.loaded || !!busy;
  const [history, setHistory] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const question = useRef<HTMLDivElement>(null);
  const asked = useRef(false);
  useEffect(() => {
    if (confirming) question.current?.focus();
    // The button that was pressed is gone, and the focus with it. A locked field cannot take it yet.
    else if (asked.current && !locked) field.current?.focus();
    else return;
    asked.current = !!confirming;
  }, [confirming, locked]);
  const unused = !dot.memoryAllowed && !actsWithFullAccess(dot);
  return (
    <div className="dot-notes" aria-busy={!props.loaded}>
      <label
        className={onSave ? 'dot-vh' : 'dot-notes-label'}
        htmlFor={`${id}-field`}
      >
        Notes about you
      </label>
      <textarea
        id={`${id}-field`}
        ref={field}
        className="dot-notes-field"
        rows={5}
        maxLength={NOTE_MAX}
        value={props.draft}
        disabled={locked}
        aria-describedby={`${id}-hint`}
        placeholder="For example: I like short answers with the summary first. I live in Cairo."
        onChange={(event) => props.onDraft(event.target.value)}
      />
      <div className="dot-notes-foot">
        <p
          className={`dot-list-note ${unused ? 'dot-notes-warn' : ''}`}
          id={`${id}-hint`}
        >
          {unused
            ? `Saved memories are off for ${dot.name}, so this note is not used`
            : `${dot.name} reads this before each reply`}
        </p>
        <span aria-live="polite" className="dot-list-note">
          {props.error ? '' : props.dirty ? 'Not saved yet' : props.status}
        </span>
        {props.draft.length >= NEARLY_FULL && (
          <span className="dot-list-note dot-notes-count">
            {props.draft.length.toLocaleString('en-US')} /{' '}
            {NOTE_MAX.toLocaleString('en-US')}
          </span>
        )}
        <span className="dot-notes-tools">
          {versions.length > 0 && (
            <button
              type="button"
              className="dot-quiet"
              aria-expanded={history}
              aria-controls={`${id}-history`}
              onClick={() => setHistory(!history)}
            >
              History
            </button>
          )}
          {!confirming && (props.draft || props.dirty) && (
            <button
              type="button"
              className="dot-quiet"
              disabled={locked}
              onClick={() => {
                if (!props.unsaved) return props.onAskClear();
                props.onDraft('');
                // This button goes away, and the focus with it.
                field.current?.focus();
              }}
            >
              Clear
            </button>
          )}
        </span>
      </div>
      {props.error && (
        <p className="dot-notes-error" role="alert">
          {props.error}
        </p>
      )}
      {confirming && (
        <div
          className="dot-notes-confirm"
          role="group"
          aria-labelledby={`${id}-question`}
          tabIndex={-1}
          ref={question}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            if (!locked) props.onCancelClear();
          }}
        >
          <p id={`${id}-question`}>
            Clear everything {dot.name} remembers about you? It is gone at once.
            You can bring it back from History.
          </p>
          <div className="dot-notes-actions">
            <button
              type="button"
              className="dot-notes-btn is-danger"
              disabled={locked}
              onClick={props.onClear}
            >
              {busy === 'clear' ? 'Clearing…' : 'Yes, clear it'}
            </button>
            <button
              type="button"
              className="dot-notes-btn"
              disabled={locked}
              onClick={props.onCancelClear}
            >
              Keep it
            </button>
          </div>
        </div>
      )}
      {versions.length > 0 && (
        <ul
          className="dot-list dot-notes-versions"
          id={`${id}-history`}
          aria-label="Earlier versions"
          hidden={!history}
        >
          {versions.map((version) => (
            <li className="dot-row" key={version.id}>
              <span className="dot-row-text">
                <span className="dot-notes-version">
                  {versionPreview(version.text)}
                </span>
                <span className="dot-row-help">
                  <time
                    dateTime={new Date(version.createdAt).toISOString()}
                    title={new Date(version.createdAt).toLocaleString()}
                  >
                    {relativeTime(version.createdAt, now)}
                  </time>
                  , {REASON_LABELS[version.reason]}
                </span>
              </span>
              <button
                type="button"
                className="dot-quiet"
                disabled={locked}
                aria-label={`Restore this version: ${versionPreview(version.text, 60)}`}
                onClick={() => props.onRestore(version.id)}
              >
                Restore
              </button>
            </li>
          ))}
        </ul>
      )}
      {onSave && !confirming && (
        <div className="dot-notes-actions">
          <button
            type="button"
            className="dot-notes-btn is-primary"
            disabled={locked || !props.dirty}
            onClick={onSave}
          >
            {busy === 'save' ? 'Saving…' : 'Save note'}
          </button>
        </div>
      )}
      <div className="dot-list">
        <DotSwitchRow
          title={`Let ${dot.name} propose notes`}
          description="They wait in your Inbox until you save them. This switch is saved at once."
          checked={props.proposals}
          disabled={!!busy}
          onChange={props.onProposals}
        />
      </div>
    </div>
  );
}

/** Saves the Dot's "may propose notes" switch through the ordinary Dot update. */
export async function setNotesProposals(
  dot: Pick<
    Dot,
    'id' | 'name' | 'instructions' | 'researchAllowed' | 'memoryAllowed'
  >,
  value: boolean,
): Promise<void> {
  await api(`/dots/${dot.id}`, 'PUT', {
    name: dot.name,
    instructions: dot.instructions,
    researchAllowed: dot.researchAllowed,
    memoryAllowed: dot.memoryAllowed,
    notesProposals: value,
  });
}

/** The note wired to the API. With `onTyped` it is part of the Dot form. */
export function DotNotes({
  dot,
  onTyped,
}: {
  dot: Dot;
  /** Gets a way to save what is typed but not saved yet, and null when there is nothing. */
  onTyped?: (save: (() => Promise<boolean>) | null) => void;
}) {
  const [saved, setSaved] = useState('');
  const [draft, setDraft] = useState('');
  const [versions, setVersions] = useState<DotNoteVersion[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [proposals, setProposals] = useState(!!dot.notesProposals);
  const [busy, setBusy] = useState<DotNotesViewProps['busy']>();
  const [confirming, setConfirming] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => setProposals(!!dot.notesProposals), [dot.notesProposals]);

  const loadVersions = async () => {
    const result = await api<{ versions: DotNoteVersion[] }>(
      `/dots/${dot.id}/notes/versions`,
    );
    setVersions(result.versions);
  };

  useEffect(() => {
    let active = true;
    setLoaded(false);
    void Promise.all([
      api<DotNote>(`/dots/${dot.id}/notes`),
      api<{ versions: DotNoteVersion[] }>(`/dots/${dot.id}/notes/versions`),
    ])
      .then(([note, history]) => {
        if (!active) return;
        setSaved(note.text);
        setDraft(note.text);
        setVersions(history.versions);
        setLoaded(true);
      })
      .catch((e: unknown) => {
        if (active)
          setError(
            `Could not load the note.${e instanceof Error ? ` ${e.message}` : ''}`,
          );
      });
    return () => {
      active = false;
    };
  }, [dot.id]);

  const act = async (
    kind: NonNullable<DotNotesViewProps['busy']>,
    run: () => Promise<string | undefined>,
  ) => {
    setBusy(kind);
    setError('');
    setStatus('');
    try {
      const message = await run();
      if (message) setStatus(message);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
      return false;
    } finally {
      setBusy(undefined);
    }
  };

  const adopt = (note: DotNote) => {
    setSaved(note.text);
    setDraft(note.text);
  };
  const save = () =>
    act('save', async () => {
      adopt(
        await api<DotNote>(`/dots/${dot.id}/notes`, 'PUT', { text: draft }),
      );
      await loadVersions();
      return 'Saved';
    });
  const dirty = draft.trim() !== saved;
  useEffect(() => onTyped?.(dirty ? save : null), [dirty, draft, onTyped]);

  return (
    <DotNotesView
      dot={dot}
      loaded={loaded}
      draft={draft}
      dirty={dirty}
      versions={versions}
      proposals={proposals}
      busy={busy}
      confirming={confirming}
      status={status}
      error={error}
      onDraft={(text) => {
        setDraft(text);
        setStatus('');
      }}
      {...(onTyped ? {} : { onSave: () => void save() })}
      unsaved={loaded && !saved}
      onAskClear={() => setConfirming(true)}
      onCancelClear={() => setConfirming(false)}
      onClear={() =>
        void act('clear', async () => {
          adopt(await api<DotNote>(`/dots/${dot.id}/notes/clear`, 'POST', {}));
          setConfirming(false);
          await loadVersions();
          return 'Cleared. The old note is in History.';
        })
      }
      onRestore={(versionId) =>
        void act('restore', async () => {
          // What is typed goes to History first, so that it is not lost.
          if (dirty) await api(`/dots/${dot.id}/notes`, 'PUT', { text: draft });
          adopt(
            await api<DotNote>(
              `/dots/${dot.id}/notes/restore/${encodeURIComponent(versionId)}`,
              'POST',
              {},
            ),
          );
          await loadVersions();
          return 'Restored and saved';
        })
      }
      onProposals={(value) =>
        void act('switch', async () => {
          await setNotesProposals(dot, value);
          setProposals(value);
          return value
            ? `${dot.name} can now suggest notes. They wait in your Inbox.`
            : `${dot.name} will not suggest notes`;
        })
      }
    />
  );
}

/** The chat header's Notes button and the sheet it opens. */
export function DotNotesButton({ dot }: { dot: Dot }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="icon-button"
        aria-label={`Notes: what ${dot.name} remembers about you`}
        aria-haspopup="dialog"
        title="Notes"
        onClick={() => setOpen(true)}
      >
        <NotebookPen size={18} />
      </button>
      {open && <DotNotesSheet dot={dot} onClose={() => setOpen(false)} />}
    </>
  );
}

/** A side sheet with the note: Escape and the backdrop close it, and Tab stays inside. */
export function DotNotesSheet({
  dot,
  onClose,
}: {
  dot: Dot;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const titleId = useId().replace(/:/g, '');
  const modal = useModalDialog(sheet, { onClose, initialFocus: 'first' });
  return (
    <div className="dot-notes-backdrop" onClick={onClose}>
      <aside
        ref={sheet}
        // The panel beside the chat gives its look to the rows with a switch.
        className="dot-notes-sheet dot-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={modal.onKeyDown}
      >
        <header className="dot-notes-sheet-head">
          <span className="dot-notes-face">
            <Mascot
              small
              decorative
              identity={dot.id}
              {...dotLook(dot)}
              name={dot.name}
            />
          </span>
          <h3 id={titleId}>What {dot.name} remembers about you</h3>
          <button
            type="button"
            className="dot-notes-close"
            aria-label="Close notes"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="dot-notes-sheet-body">
          <DotNotes dot={dot} />
        </div>
      </aside>
    </div>
  );
}
