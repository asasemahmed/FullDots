// A block of code in a message: its language, a copy button and colours. A Mermaid block is drawn.
import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { Token } from './highlight';
import './rich-text.css';

/** Text that still grows is left alone until it has stood still this long. */
const SETTLE_MS = 250;
/** Longer code is shown without colours: they would hold up the page. */
const HIGHLIGHT_MAX = 50_000;

const isDark = () => document.documentElement.dataset.theme === 'dark';

export function CodeBlock({
  code,
  language,
}: {
  code: string;
  /** As written after the fence, in lower case; empty without one. */
  language: string;
}) {
  const [colored, setColored] = useState<{ code: string; lines: Token[][] }>();
  const [diagram, setDiagram] = useState<{ code: string; url: string }>();
  const [asText, setAsText] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!language || code.length > HIGHLIGHT_MAX) return;
    let active = true;
    const timer = setTimeout(async () => {
      // Without colours or a drawing, the code itself is there to read.
      try {
        if (language === 'mermaid') {
          const { drawDiagram } = await import('./diagram');
          const url = await drawDiagram(code, isDark());
          if (active) setDiagram({ code, url });
        } else {
          const { highlight } = await import('./highlight');
          const lines = await highlight(code, language);
          if (active && lines) setColored({ code, lines });
        }
      } catch {
        // see above
      }
    }, SETTLE_MS);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [code, language]);
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1600);
    return () => clearTimeout(timer);
  }, [copied]);

  const drawn = diagram?.code === code ? diagram.url : undefined;
  return (
    <div className="code-block" dir="ltr">
      <div className="code-block-head">
        <span>{language || 'text'}</span>
        {drawn && (
          <button type="button" onClick={() => setAsText(!asText)}>
            {asText ? 'Show diagram' : 'Show code'}
          </button>
        )}
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(code).then(
              () => setCopied(true),
              () => undefined,
            )
          }
        >
          {copied ? (
            <Check size={13} aria-hidden="true" />
          ) : (
            <Copy size={13} aria-hidden="true" />
          )}
          <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      {drawn && !asText ? (
        <img className="code-block-diagram" src={drawn} alt="Diagram" />
      ) : (
        <pre tabIndex={0}>
          <code>
            {colored?.code === code
              ? colored.lines.map((line, index) => (
                  <span key={index}>
                    {line.map((token, at) => (
                      <span key={at} className="code-token" style={token.style}>
                        {token.text}
                      </span>
                    ))}
                    {'\n'}
                  </span>
                ))
              : code}
          </code>
        </pre>
      )}
    </div>
  );
}
