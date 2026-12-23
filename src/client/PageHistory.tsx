// Earlier versions of a page in a side sheet: who wrote each one, what it said, and a way back to it.
import { useEffect, useId, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';
import type { Page } from '../server/pages';
import {
  OWNER_AUTHOR,
  PAGE_VERSIONS_MAX,
  type PageAuthor,
  type PageVersion,
  type PageVersionText,
} from '../shared/page-versions';
import type { Dot } from '../shared/types';
import { relativeTime } from './ApprovalsView';
import { api } from './api';
import { useModalDialog } from './useModalDialog';
import './page-history.css';

export function authorName(
  author: PageAuthor | undefined,
  dots: Pick<Dot, 'id' | 'name'>[],
): string {
  if (!author) return 'Unknown';
  if (author === OWNER_AUTHOR) return 'You';
  return dots.find((dot) => dot.id === author)?.name ?? 'A deleted Dot';
}

export function PageHistory({
  page,
  dots,
  beforeRestore,
  onRestored,
  onClose,
}: {
  page: Pick<Page, 'id' | 'spaceId' | 'author' | 'updatedAt'>;
  dots: Pick<Dot, 'id' | 'name'>[];
  /** Saves the open draft first. Gives the revision to replace, or undefined when saving failed. */
  beforeRestore: () => Promise<number | undefined>;
  onRestored: (page: Page) => void;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLElement>(null);
  const titleId = useId().replace(/:/g, '');
  const modal = useModalDialog(sheet, { onClose, initialFocus: 'first' });
  const [versions, setVersions] = useState<PageVersion[]>();
  const [opened, setOpened] = useState<PageVersionText>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `/spaces/${page.spaceId}/pages/${page.id}/versions`;
  useEffect(() => {
    let active = true;
    void api<{ versions: PageVersion[] }>(base)
      .then((result) => active && setVersions(result.versions))
      .catch((e: unknown) => {
        if (active)
          setError(
            e instanceof Error ? e.message : 'Could not load the history.',
          );
      });
    return () => {
      active = false;
    };
  }, [base]);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };
  const show = (version: PageVersion) =>
    opened?.id === version.id
      ? setOpened(undefined)
      : void run(async () =>
          setOpened(await api<PageVersionText>(`${base}/${version.id}`)),
        );
  const restore = (version: PageVersion) =>
    void run(async () => {
      const expectedRevision = await beforeRestore();
      if (!expectedRevision)
        throw new Error(
          'Your latest changes are not saved yet. Save them first, then restore.',
        );
      onRestored(
        await api<Page>(`${base}/${version.id}/restore`, 'POST', {
          expectedRevision,
        }),
      );
      onClose();
    });
  return (
    <div className="page-history-backdrop" onClick={onClose}>
      <aside
        ref={sheet}
        className="page-history"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={modal.onKeyDown}
      >
        <header className="page-history-head">
          <h3 id={titleId}>Page history</h3>
          <button
            type="button"
            className="document-icon"
            aria-label="Close page history"
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="page-history-body">
          <p className="page-history-now">
            The page now: {authorName(page.author, dots)},{' '}
            {relativeTime(page.updatedAt)}
          </p>
          {error && (
            <p className="page-history-error" role="alert">
              {error}
            </p>
          )}
          {!versions ? (
            !error && <p role="status">Loading history…</p>
          ) : versions.length === 0 ? (
            <p className="page-history-empty">
              No earlier versions yet. A version is kept when a Dot changes this
              page, and about every ten minutes while you write.
            </p>
          ) : (
            <ul className="page-history-list">
              {versions.map((version) => {
                const when = relativeTime(version.savedAt);
                const who = authorName(version.author, dots);
                const open = opened?.id === version.id;
                return (
                  <li key={version.id}>
                    <div className="page-history-row">
                      <span>
                        <strong>{who}</strong>{' '}
                        <time
                          dateTime={new Date(version.savedAt).toISOString()}
                          title={new Date(version.savedAt).toLocaleString()}
                        >
                          {when}
                        </time>
                      </span>
                      <span className="page-history-actions">
                        <button
                          type="button"
                          disabled={busy}
                          aria-expanded={open}
                          aria-label={`${open ? 'Hide' : 'Show'} the version by ${who}, ${when}`}
                          onClick={() => show(version)}
                        >
                          {open ? 'Hide' : 'Show'}
                        </button>
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={`Restore the version by ${who}, ${when}`}
                          onClick={() => restore(version)}
                        >
                          <RotateCcw size={12} aria-hidden="true" /> Restore
                        </button>
                      </span>
                    </div>
                    <p className="page-history-title">{version.title}</p>
                    {open ? (
                      <pre className="page-history-text">{opened.content}</pre>
                    ) : (
                      <p className="page-history-preview">{version.preview}</p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {versions?.length === PAGE_VERSIONS_MAX && (
            <p className="page-history-empty">
              Only the last {PAGE_VERSIONS_MAX} versions are kept.
            </p>
          )}
        </div>
      </aside>
    </div>
  );
}
