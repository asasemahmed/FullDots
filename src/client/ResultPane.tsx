import { useEffect, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpRight,
  BookOpen,
  ExternalLink,
  FileText,
  X,
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import type { Result } from '../shared/types';
import { FilePane } from './FilePane';
import { PagePane } from './PagePane';
import type { PaneItem } from './chat-turns';

/** What stands beside the chat: a file or page opened from it, or what the Dot last read for it. */
export function ResultPane({
  latest,
  item,
  onClose,
}: {
  /** A file or page the owner opened from the chat; it is shown first. */
  item?: PaneItem;
  latest?: Result | null;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<'Item' | 'Brief'>(item ? 'Item' : 'Brief');
  // Opening another file or page from the chat brings its tab forward.
  useEffect(() => {
    if (item) setTab('Item');
  }, [item]);
  return (
    <aside className="result-pane">
      <div className="pane-header">
        <div className="pane-tabs">
          {item && (
            <button
              className={tab === 'Item' ? 'selected' : ''}
              onClick={() => setTab('Item')}
            >
              <FileText size={15} /> {item.type === 'page' ? 'Page' : 'File'}
            </button>
          )}
          {latest && (
            <button
              className={tab === 'Brief' ? 'selected' : ''}
              onClick={() => setTab('Brief')}
            >
              <BookOpen size={15} />
              Brief
            </button>
          )}
        </div>
        <button
          className="icon-button"
          aria-label="Close result panel"
          onClick={() => onClose()}
        >
          <X size={16} />
        </button>
      </div>
      {tab === 'Item' && item ? (
        item.type === 'page' ? (
          <PagePane spaceId={item.spaceId} pageId={item.id} />
        ) : (
          <FilePane spaceId={item.spaceId} fileId={item.id} />
        )
      ) : latest ? (
        <div className="result-content">
          <div className="result-meta">
            <span className="eyebrow">
              {latest.sample ? 'FICTIONAL SAMPLE BRIEF' : 'RESEARCH BRIEF'}
            </span>
            <button
              className="icon-button"
              aria-label="Download brief"
              onClick={() => {
                const blob = new Blob(
                  [
                    latest.text +
                      '\n\nSources\n' +
                      latest.sources
                        .map((s) => `${s.title}: ${s.url}`)
                        .join('\n'),
                  ],
                  { type: 'text/plain' },
                );
                const url = URL.createObjectURL(blob);
                const anchor = document.createElement('a');
                anchor.href = url;
                anchor.download = 'opendots-brief.txt';
                anchor.click();
                URL.revokeObjectURL(url);
              }}
            >
              <ArrowDownToLine size={16} />
            </button>
          </div>
          {latest.sample && (
            <div className="sample-note">
              An example of what Dot can do. The findings and sources below are
              invented.
            </div>
          )}
          <article className="brief">
            <ReactMarkdown
              remarkPlugins={[remarkGfm]}
              components={{
                img: ({ alt }) => (
                  <span>{alt ? `[Image: ${alt}]` : '[Image omitted]'}</span>
                ),
                a: ({ children, href }) => (
                  <a href={href} target="_blank" rel="noreferrer">
                    {children}
                  </a>
                ),
              }}
            >
              {latest.text}
            </ReactMarkdown>
          </article>
          <section className="sources">
            <h3>
              Source notes <span>{latest.sources.length}</span>
            </h3>
            {latest.sources.map((source) =>
              latest.sample ? (
                <div className="source-card" key={source.url}>
                  <span className="source-icon">
                    <BookOpen size={15} />
                  </span>
                  <div>
                    <strong>{source.title}</strong>
                    <p>{source.excerpt}</p>
                    <small>Fictional source · not a live link</small>
                  </div>
                </div>
              ) : (
                <a
                  className="source-card"
                  href={source.url}
                  key={source.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="source-icon">
                    <ExternalLink size={15} />
                  </span>
                  <div>
                    <strong>{source.title}</strong>
                    <p>{source.excerpt}</p>
                    <small>{new URL(source.url).hostname}</small>
                  </div>
                  <ArrowUpRight size={15} />
                </a>
              ),
            )}
          </section>
        </div>
      ) : null}
    </aside>
  );
}
