// Text a Dot wrote. Pictures show as their description: loading one would tell its server that the text was read.
import { memo } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { openPageLink } from './page-navigation';

/** Drawn again only for another text: a long chat would redraw every answer on each key typed. */
export const Markdown = memo(function Markdown({
  content,
}: {
  content: string;
}) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        img: ({ alt }) => <span>{alt}</span>,
        a: ({ href, children }) => (
          <a
            onClick={(event) => {
              if (href?.startsWith('/#/spaces/')) {
                event.preventDefault();
                openPageLink(href);
              }
            }}
            href={href}
            target={href?.startsWith('/#/spaces/') ? undefined : '_blank'}
            rel="noreferrer"
          >
            {children}
          </a>
        ),
      }}
    >
      {content}
    </ReactMarkdown>
  );
});
