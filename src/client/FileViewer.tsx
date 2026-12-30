import { useEffect, useMemo, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  Copy,
  Download,
  ExternalLink,
  FolderOpen,
  LoaderCircle,
  Pencil,
  Trash2,
} from 'lucide-react';
import { api } from './api';
import {
  CSV_ROW_LIMIT,
  delimiterOf,
  isNumber,
  parseCsv,
  sortRows,
  type ParsedCsv,
} from './csv';
import { readWorkbook } from './office/sheet';
import { readWord } from './office/WordPage';
import { fetchSpaceFile, fileHash, saveBlob } from './space-files-api';
import { TEXT_KINDS, formatBytes, type SpaceFile } from '../shared/space-files';

type Loaded =
  | { state: 'loading' }
  | { state: 'error'; message: string }
  | { state: 'ready'; blob: Blob; text?: string };

/** A text file's contents, capped so a huge one cannot freeze the page. */
const TEXT_PREVIEW_CHARS = 2_000_000;

/** Fetches a file's bytes, and its text for the kinds that are shown as text. */
function useFileContent(file: SpaceFile): Loaded {
  const [loaded, setLoaded] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    setLoaded({ state: 'loading' });
    fetchSpaceFile(file.spaceId, file.id, controller.signal)
      .then(async (blob) => {
        const text = TEXT_KINDS.includes(file.kind)
          ? await blob.slice(0, TEXT_PREVIEW_CHARS).text()
          : undefined;
        if (!controller.signal.aborted)
          setLoaded({
            state: 'ready',
            blob,
            ...(text === undefined ? {} : { text }),
          });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted)
          setLoaded({
            state: 'error',
            message:
              error instanceof Error
                ? error.message
                : 'Could not load the file.',
          });
      });
    return () => controller.abort();
    // A rename or move does not change the bytes, so only the file itself and its content matter.
  }, [file.spaceId, file.id, file.sha256, file.kind]);
  return loaded;
}

/** A blob address for an image or PDF, released when the viewer goes away. */
function useObjectUrl(blob: Blob | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!blob) return;
    const next = URL.createObjectURL(blob);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [blob]);
  return url;
}

/** Rows as a table: click a column to sort it, type to keep only the rows that hold the words. */
function DataTable({ rows, omitted }: ParsedCsv) {
  const [sort, setSort] = useState<{
    column: number;
    direction: 'asc' | 'desc';
  }>();
  const [query, setQuery] = useState('');
  const [header = [], ...all] = rows;
  const body = useMemo(() => {
    const [, ...rest] = rows;
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const found = words.length
      ? rest.filter((line) => {
          const text = line.join(' ').toLowerCase();
          return words.every((word) => text.includes(word));
        })
      : rest;
    return sort ? sortRows(found, sort.column, sort.direction) : found;
  }, [rows, sort, query]);
  const numeric = useMemo(
    () =>
      header.map((_, column) => {
        const filled = all
          .slice(0, 200)
          .map((line) => line[column]!)
          .filter((value) => value.trim());
        return filled.length > 0 && filled.every(isNumber);
      }),
    // The header and the lines come from these rows.
    [rows],
  );
  if (!rows.length) return <p className="file-empty">This file is empty.</p>;
  return (
    <>
      <input
        type="search"
        className="file-filter"
        aria-label="Find rows"
        placeholder="Find rows…"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      <div
        className="file-table-wrap"
        tabIndex={0}
        role="region"
        aria-label="Table"
      >
        <table className="file-table">
          <thead>
            <tr>
              {header.map((cell, column) => (
                <th
                  key={column}
                  className={numeric[column] ? 'is-number' : undefined}
                  aria-sort={
                    sort?.column === column
                      ? sort.direction === 'asc'
                        ? 'ascending'
                        : 'descending'
                      : undefined
                  }
                >
                  <button
                    type="button"
                    onClick={() =>
                      setSort(
                        sort?.column === column && sort.direction === 'asc'
                          ? { column, direction: 'desc' }
                          : { column, direction: 'asc' },
                      )
                    }
                  >
                    {cell || `Column ${column + 1}`}
                    <ArrowUpDown size={12} aria-hidden="true" />
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {body.map((line, index) => (
              <tr key={index}>
                {line.map((cell, column) => (
                  <td
                    key={column}
                    className={numeric[column] ? 'is-number' : undefined}
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="file-note" role="status">
        {query.trim() ? `${body.length.toLocaleString()} of ` : ''}
        {all.length.toLocaleString()} {all.length === 1 ? 'row' : 'rows'}
        {omitted > 0 &&
          `, and ${omitted.toLocaleString()} more not shown (the first ${CSV_ROW_LIMIT.toLocaleString()} are). Download the file to see them all.`}
      </p>
    </>
  );
}

function CsvTable({ text, tab }: { text: string; tab: boolean }) {
  const parsed = useMemo(
    () => parseCsv(text, tab ? '\t' : delimiterOf(text)),
    [text, tab],
  );
  return <DataTable {...parsed} />;
}

/** A small row of choices above a preview. */
function Choices({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly string[];
  value: number;
  onChange: (index: number) => void;
}) {
  return (
    <div className="file-tabs" role="group" aria-label={label}>
      {options.map((option, index) => (
        <button
          key={index}
          type="button"
          aria-pressed={index === value}
          onClick={() => onChange(index)}
        >
          {option}
        </button>
      ))}
    </div>
  );
}

/**
 * A stored HTML page, running live. The server sends it to a sandboxed frame with an origin of its
 * own (file-previews.ts): its scripts work, but they cannot reach FullDots, its token or its data.
 * What the page loads from the web stays off until the owner turns it on.
 */
function HtmlPreview({ file, text }: { file: SpaceFile; text: string }) {
  const [source, setSource] = useState(0);
  const [web, setWeb] = useState(false);
  const [page, setPage] = useState<{ url?: string; error?: string }>({});
  useEffect(() => {
    const controller = new AbortController();
    api<{ url: string }>(
      `/spaces/${file.spaceId}/files/${file.id}/preview`,
      'POST',
      { web },
      controller.signal,
    ).then(setPage, (error: unknown) => {
      if (!controller.signal.aborted)
        setPage({
          error:
            error instanceof Error ? error.message : 'Could not show the page.',
        });
    });
    return () => controller.abort();
  }, [file.spaceId, file.id, file.sha256, web]);
  const outside =
    /(?:src|href)\s*=\s*["']?(?:https:)?\/\/|url\(["']?https:/i.test(text);
  return (
    <>
      <div className="file-bar">
        <Choices
          label="HTML view"
          options={['Page', 'Source']}
          value={source}
          onChange={setSource}
        />
        {outside && !source && (
          <label className="file-check">
            <input
              type="checkbox"
              checked={web}
              onChange={(event) => setWeb(event.target.checked)}
            />
            Load styles, scripts and pictures from the web
          </label>
        )}
      </div>
      {source ? (
        <pre className="file-text">{text}</pre>
      ) : page.error ? (
        <div className="file-state" role="alert">
          {page.error}
        </div>
      ) : (
        <iframe
          key={page.url}
          className="file-html"
          sandbox="allow-scripts"
          src={page.url}
          title={`${file.name} (preview)`}
        />
      )}
      <p className="file-note">
        The page runs on its own. It cannot see your chats, files or sign-ins.
      </p>
    </>
  );
}

/** Word and Excel files are read in the browser; nothing is sent anywhere. */
function useOffice<T>(
  blob: Blob | undefined,
  read: (bytes: Uint8Array<ArrayBuffer>) => Promise<T>,
) {
  const [result, setResult] = useState<{ value?: T; error?: string }>({});
  useEffect(() => {
    if (!blob) return;
    let active = true;
    setResult({});
    blob
      .arrayBuffer()
      .then((buffer) => read(new Uint8Array(buffer)))
      .then(
        (value) => active && setResult({ value }),
        (error: unknown) =>
          active &&
          setResult({
            error:
              error instanceof Error
                ? error.message
                : 'Could not read the file.',
          }),
      );
    return () => {
      active = false;
    };
  }, [blob, read]);
  return result;
}

function OfficeState({ error }: { error?: string }) {
  return (
    <div className="file-state" role={error ? 'alert' : 'status'}>
      {error ?? 'Opening…'}
    </div>
  );
}

function WordPreview({ blob }: { blob?: Blob }) {
  const { value, error } = useOffice(blob, readWord);
  if (value === undefined) return <OfficeState error={error} />;
  return (
    <>
      <article className="file-word">{value}</article>
      <p className="file-note">
        Shown without headers, footers and page breaks. Download the file to see
        it in Word.
      </p>
    </>
  );
}

function SheetPreview({ blob }: { blob?: Blob }) {
  const { value: sheets, error } = useOffice(blob, readWorkbook);
  const [index, setIndex] = useState(0);
  if (!sheets) return <OfficeState error={error} />;
  const sheet = sheets[Math.min(index, sheets.length - 1)];
  if (!sheet) return <p className="file-empty">This file is empty.</p>;
  return (
    <>
      {sheets.length > 1 && (
        <Choices
          label="Sheets"
          options={sheets.map(({ name }) => name)}
          value={index}
          onChange={setIndex}
        />
      )}
      <DataTable key={index} rows={sheet.rows} omitted={sheet.omitted} />
    </>
  );
}

function Preview({ file, loaded }: { file: SpaceFile; loaded: Loaded }) {
  const blob = loaded.state === 'ready' ? loaded.blob : undefined;
  const url = useObjectUrl(
    file.kind === 'image' || file.kind === 'pdf' ? blob : undefined,
  );
  if (loaded.state === 'loading')
    return (
      <div className="file-state" role="status">
        <LoaderCircle className="cp-spin" size={20} aria-hidden="true" />{' '}
        Loading…
      </div>
    );
  if (loaded.state === 'error')
    return (
      <div className="file-state" role="alert">
        {loaded.message}
      </div>
    );
  const text = loaded.text ?? '';
  const truncated = (blob?.size ?? 0) > TEXT_PREVIEW_CHARS;
  switch (file.kind) {
    case 'html':
      return <HtmlPreview file={file} text={text} />;
    case 'csv':
      return <CsvTable text={text} tab={file.mediaType.includes('tab')} />;
    case 'markdown':
      return (
        <article className="file-markdown">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              img: ({ alt }) => <span>{alt}</span>,
              a: ({ href, children }) => (
                <a href={href} target="_blank" rel="noreferrer">
                  {children}
                </a>
              ),
            }}
          >
            {text}
          </ReactMarkdown>
        </article>
      );
    case 'json': {
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text), null, 2);
      } catch {
        // Not valid JSON: shown as it is.
      }
      return (
        <>
          <pre className="file-text">{pretty}</pre>
          {truncated && (
            <p className="file-note">Showing the start of a large file.</p>
          )}
        </>
      );
    }
    case 'text':
      return (
        <>
          <pre className="file-text">{text}</pre>
          {truncated && (
            <p className="file-note">Showing the start of a large file.</p>
          )}
        </>
      );
    case 'image':
      return url ? (
        <div className="file-image">
          <img src={url} alt={file.name} />
        </div>
      ) : null;
    case 'word':
      return <WordPreview blob={blob} />;
    case 'sheet':
      return <SheetPreview blob={blob} />;
    case 'pdf':
      return url ? (
        <iframe className="file-pdf" src={url} title={file.name} />
      ) : null;
    default:
      return (
        <div className="file-state">
          There is no preview for this kind of file. Download it to open it.
        </div>
      );
  }
}

/**
 * One file of a Space, shown by what it is: a table for CSV and Excel, a page for Word, Markdown and
 * HTML, text, an image or a PDF. Anything else is a download. The bytes are fetched with the owner
 * token and shown from a blob, so nothing but an HTML page, in its own sandbox, ever runs.
 */
export function FileViewer({
  file,
  variant = 'page',
  onBack,
  onChanged,
  onDeleted,
  onOpenInSpace,
}: {
  file: SpaceFile;
  /** `pane` is the compact view beside a chat: no rename or delete, and a way into the Space. */
  variant?: 'page' | 'pane';
  onBack?: () => void;
  onChanged?: (file: SpaceFile) => void;
  onDeleted?: (id: string) => void;
  onOpenInSpace?: () => void;
}) {
  const pane = variant === 'pane';
  const loaded = useFileContent(file);
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(file.name);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => setName(file.name), [file.name]);

  const run = async (work: () => Promise<void>) => {
    setError('');
    try {
      await work();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That did not work.');
    }
  };
  const rename = () =>
    run(async () => {
      if (name.trim() && name !== file.name)
        onChanged?.(
          await api<SpaceFile>(
            `/spaces/${file.spaceId}/files/${file.id}`,
            'PATCH',
            { name },
          ),
        );
      setRenaming(false);
    });
  const download = () =>
    run(async () =>
      saveBlob(
        loaded.state === 'ready'
          ? loaded.blob
          : await fetchSpaceFile(file.spaceId, file.id),
        file.name,
      ),
    );
  const remove = () =>
    run(async () => {
      if (!window.confirm(`Delete "${file.name}"? This can't be undone.`))
        return;
      await api(`/spaces/${file.spaceId}/files/${file.id}`, 'DELETE');
      onDeleted?.(file.id);
    });
  const copy = async () => {
    if (loaded.state !== 'ready' || loaded.text === undefined) return;
    await navigator.clipboard?.writeText(loaded.text).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <section
      className={`file-viewer${pane ? ' is-pane' : ''}`}
      aria-label={`File ${file.name}`}
    >
      <header className="file-header">
        {!pane && onBack && (
          <button type="button" className="file-back" onClick={onBack}>
            <ArrowLeft size={16} aria-hidden="true" /> All pages and files
          </button>
        )}
        <div className="file-title">
          {renaming ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                void rename();
              }}
            >
              <input
                aria-label="File name"
                value={name}
                maxLength={200}
                autoFocus
                onChange={(event) => setName(event.target.value)}
              />
              <button type="submit" className="document-primary">
                Save
              </button>
              <button type="button" onClick={() => setRenaming(false)}>
                Cancel
              </button>
            </form>
          ) : (
            <>
              <h1>{file.name}</h1>
              <span className="file-meta">
                {formatBytes(file.size)} ·{' '}
                {new Date(file.updatedAt).toLocaleDateString(undefined, {
                  month: 'short',
                  day: 'numeric',
                  year: 'numeric',
                })}
              </span>
            </>
          )}
        </div>
        <div className="file-actions">
          {TEXT_KINDS.includes(file.kind) && (
            <button
              type="button"
              onClick={() => void copy()}
              disabled={loaded.state !== 'ready'}
            >
              {copied ? (
                <Check size={15} aria-hidden="true" />
              ) : (
                <Copy size={15} aria-hidden="true" />
              )}
              {copied ? 'Copied' : 'Copy'}
            </button>
          )}
          <button type="button" onClick={() => void download()}>
            <Download size={15} aria-hidden="true" /> Download
          </button>
          <a
            className="file-link"
            href={fileHash(file.spaceId, file.id)}
            target="_blank"
            rel="noreferrer"
          >
            <ExternalLink size={15} aria-hidden="true" /> New window
          </a>
          {pane ? (
            onOpenInSpace && (
              <button type="button" onClick={onOpenInSpace}>
                <FolderOpen size={15} aria-hidden="true" /> Open in Space
              </button>
            )
          ) : (
            <>
              <button type="button" onClick={() => setRenaming(true)}>
                <Pencil size={15} aria-hidden="true" /> Rename
              </button>
              <button
                type="button"
                className="file-danger"
                onClick={() => void remove()}
              >
                <Trash2 size={15} aria-hidden="true" /> Delete
              </button>
            </>
          )}
        </div>
      </header>
      {error && (
        <div className="document-load-error" role="alert">
          {error}
        </div>
      )}
      <div className="file-body">
        <Preview file={file} loaded={loaded} />
      </div>
    </section>
  );
}
