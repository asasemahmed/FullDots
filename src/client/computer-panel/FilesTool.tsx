import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  File,
  FilePlus,
  Folder,
  RefreshCw,
} from 'lucide-react';
import { BlockedNote, type Act, type Blocked } from './Tools';
import { filesIn, workspaceEntries, type WorkspaceEntry } from './model';

const size = (bytes: number) =>
  bytes < 1024
    ? `${bytes} B`
    : bytes < 1024 * 1024
      ? `${Math.round(bytes / 1024)} KB`
      : `${(bytes / 1024 / 1024).toFixed(1)} MB`;

/** The Dot's workspace as folders and files: open one, change it, save it. */
export function FilesTool({
  blocked,
  busy,
  shown,
  fileChars,
  act,
  onOpenSettings,
}: {
  blocked?: Blocked;
  busy: boolean;
  /** Its tab is open: the list loads then, not before. */
  shown: boolean;
  fileChars: number;
  act: Act;
  onOpenSettings: () => void;
}) {
  const [entries, setEntries] = useState<WorkspaceEntry[]>();
  const [cut, setCut] = useState(false);
  const [folder, setFolder] = useState('');
  const [open, setOpen] = useState<{
    path: string;
    contents: string;
    saved: string;
    isNew: boolean;
    /** Only its start was read: saving would lose the rest. */
    partial: boolean;
  }>();
  const disabled = !!blocked || busy;
  const load = async () => {
    const result = await act('files_list', { path: '' });
    if (result === undefined) return;
    const list = workspaceEntries(result);
    setEntries(list.entries);
    setCut(list.truncated);
  };
  const asked = useRef(false);
  useEffect(() => {
    if (!shown || disabled || asked.current) return;
    asked.current = true;
    void load();
  });
  const read = async (path: string) => {
    const result = (await act('files_read', { path })) as
      { text?: unknown; truncated?: unknown } | null | undefined;
    if (typeof result?.text !== 'string') return;
    setOpen({
      path,
      contents: result.text,
      saved: result.text,
      isNew: false,
      partial: result.truncated === true || result.text.length > fileChars,
    });
  };
  const close = () => {
    if (
      open &&
      open.contents !== open.saved &&
      !window.confirm('Leave without saving your changes?')
    )
      return;
    setOpen(undefined);
  };
  if (blocked)
    return (
      <div className="cp-tool">
        <BlockedNote blocked={blocked} onOpenSettings={onOpenSettings} />
      </div>
    );
  if (open) {
    const taken =
      open.isNew && entries?.some((entry) => entry.path === open.path.trim());
    return (
      <form
        className="cp-tool cp-file"
        onSubmit={(event) => {
          event.preventDefault();
          const path = open.path.trim();
          void act('files_write', { path, contents: open.contents }).then(
            (result) => {
              if (result === undefined) return;
              setOpen({ ...open, path, saved: open.contents, isNew: false });
              void load();
            },
          );
        }}
      >
        <div className="cp-file-head">
          <button
            type="button"
            className="cp-icon-btn"
            aria-label="Back to the files"
            onClick={close}
          >
            <ArrowLeft size={15} aria-hidden="true" />
          </button>
          {open.isNew ? (
            <input
              autoFocus
              aria-label="Name of the new file"
              placeholder="notes.txt"
              value={open.path}
              onChange={(event) =>
                setOpen({ ...open, path: event.target.value })
              }
              autoComplete="off"
              spellCheck={false}
            />
          ) : (
            <strong title={open.path}>{open.path}</strong>
          )}
          <button
            className="cp-btn cp-btn-primary"
            disabled={
              disabled ||
              open.partial ||
              taken ||
              !open.path.trim() ||
              (!open.isNew && open.contents === open.saved)
            }
          >
            Save
          </button>
        </div>
        {(open.partial || taken || (open.isNew && cut)) && (
          <p className="cp-hint" role="status">
            {taken
              ? 'A file with this name exists. Choose another name.'
              : open.isNew
                ? 'Saving replaces a file that already has this name.'
                : 'This file is long: only its start is shown, so it cannot be saved here.'}
          </p>
        )}
        <textarea
          aria-label="File contents"
          value={open.contents}
          readOnly={open.partial}
          onChange={(event) =>
            setOpen({ ...open, contents: event.target.value })
          }
          maxLength={open.partial ? undefined : fileChars}
          spellCheck={false}
        />
      </form>
    );
  }
  const parts = folder ? folder.split('/') : [];
  const rows = filesIn(entries ?? [], folder);
  return (
    <div className="cp-tool">
      <div className="cp-file-head">
        <nav className="cp-crumbs" aria-label="Folder">
          <button type="button" onClick={() => setFolder('')}>
            Workspace
          </button>
          {parts.map((part, index) => (
            <span key={index}>
              <ChevronRight size={12} aria-hidden="true" />
              <button
                type="button"
                onClick={() => setFolder(parts.slice(0, index + 1).join('/'))}
              >
                {part}
              </button>
            </span>
          ))}
        </nav>
        <button
          type="button"
          className="cp-icon-btn"
          aria-label="New file"
          title="New file"
          disabled={disabled}
          onClick={() =>
            setOpen({
              path: folder && `${folder}/`,
              contents: '',
              saved: '',
              isNew: true,
              partial: false,
            })
          }
        >
          <FilePlus size={15} aria-hidden="true" />
        </button>
        <button
          type="button"
          className="cp-icon-btn"
          aria-label="Refresh files"
          title="Refresh files"
          disabled={disabled}
          onClick={() => void load()}
        >
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      </div>
      {rows.length ? (
        <ul className="cp-files">
          {rows.map((entry) => (
            <li key={entry.path}>
              <button
                type="button"
                disabled={busy && entry.kind === 'file'}
                onClick={() =>
                  entry.kind === 'folder'
                    ? setFolder(entry.path)
                    : void read(entry.path)
                }
              >
                {entry.kind === 'folder' ? (
                  <Folder size={15} aria-hidden="true" />
                ) : (
                  <File size={15} aria-hidden="true" />
                )}
                <span>{entry.path.split('/').at(-1)}</span>
                {entry.bytes !== undefined && (
                  <small>{size(entry.bytes)}</small>
                )}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="cp-hint">
          {entries
            ? 'Nothing here yet. Files the Dot saves show up here.'
            : 'Loading files…'}
        </p>
      )}
      {cut && (
        <p className="cp-hint">There are more files than this list can show.</p>
      )}
    </div>
  );
}
