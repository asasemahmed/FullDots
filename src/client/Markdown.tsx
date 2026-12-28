// Text a Dot wrote. Pictures show as their description: loading one would tell its server that the text was read.
import {
  memo,
  use,
  useEffect,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { openPageLink } from './page-navigation';
import { CodeBlock } from './rich-text/CodeBlock';
import { hasMath, mathText } from './rich-text/math-text';
import { isDrawing } from '../shared/reply-parts/parts';
import { ReplyDrawing, ReplyState } from './reply-parts/ReplyDrawing';
import { textDirection } from './reply-parts/direction';

type MathPlugins = typeof import('./rich-text/math-plugins');
/** Kept once loaded, so that the next message has its formulas at once. */
let mathPlugins: MathPlugins | undefined;

/** Text in Arabic or Hebrew runs from the right, each part by its own first letters. */
const auto = (Tag: 'p' | 'h1' | 'h2' | 'h3' | 'h4') =>
  function Part({
    node: _node,
    ...props
  }: ComponentProps<'p'> & { node?: unknown }) {
    const Any = Tag as 'p';
    return <Any dir="auto" {...props} />;
  };

interface TextNode {
  value?: string;
  children?: readonly unknown[];
}
const textOf = ({ value, children = [] }: TextNode): string =>
  value ?? children.map((child) => textOf(child as TextNode)).join('');
/** For what holds parts with a direction of their own: the browser does not look into those. */
const directionOf = (node: TextNode | undefined) =>
  textDirection(node ? textOf(node) : '');

const components: Components = {
  p: auto('p'),
  blockquote: ({ node, ...props }) => (
    <blockquote dir={directionOf(node)} {...props} />
  ),
  h1: auto('h1'),
  h2: auto('h2'),
  h3: auto('h3'),
  h4: auto('h4'),
  ul: ({ node, ...props }) => <ul dir={directionOf(node)} {...props} />,
  ol: ({ node, ...props }) => <ol dir={directionOf(node)} {...props} />,
  table: ({ node: _node, ...props }) => <table dir="auto" {...props} />,
  img: ({ alt, src }) =>
    alt ? (
      <span>{alt}</span>
    ) : (
      <a href={src} target="_blank" rel="noreferrer">
        Picture
      </a>
    ),
  pre: function Pre({ children }) {
    const writing = use(ReplyState) === 'writing';
    const { className, children: code } = (
      children as { props?: { className?: string; children?: ReactNode } }
    )?.props ?? { children };
    const language =
      /language-([^\s]+)/.exec(className ?? '')?.[1]?.toLowerCase() ?? '';
    // Its name can arrive in pieces, too.
    const begins =
      writing && !!language && !code && 'openui-lang'.startsWith(language);
    const Block = begins || isDrawing(language) ? ReplyDrawing : CodeBlock;
    return (
      <Block code={String(code ?? '').replace(/\n$/, '')} language={language} />
    );
  },
  a: ({ node: _node, href, children, ...props }) => {
    // A footnote: the address of the app itself is no place in the text.
    if (href?.startsWith('#')) return <span {...props}>{children}</span>;
    const own = href?.startsWith('/#/spaces/');
    return (
      <a
        onClick={(event) => {
          if (own) {
            event.preventDefault();
            openPageLink(href!);
          }
        }}
        href={href}
        target={own ? undefined : '_blank'}
        rel="noreferrer"
      >
        {children}
      </a>
    );
  },
};

/** Drawn again only for another text: a long chat would redraw every answer on each key typed. */
export const Markdown = memo(function Markdown({
  content,
}: {
  content: string;
}) {
  const math = hasMath(content);
  const [plugins, setPlugins] = useState(mathPlugins);
  useEffect(() => {
    if (!math || plugins) return;
    let active = true;
    void import('./rich-text/math-plugins').then(
      (loaded) => {
        mathPlugins = loaded;
        if (active) setPlugins(loaded);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [math, plugins]);
  const ready = math ? plugins : undefined;
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm, ...(ready?.mathRemark ?? [])]}
      rehypePlugins={ready?.mathRehype}
      components={components}
    >
      {ready ? mathText(content) : content}
    </ReactMarkdown>
  );
});
