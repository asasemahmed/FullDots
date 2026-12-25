// A panel at the side of the window for one thing, such as the job times of a Space.
import { useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useShown } from '../pages/shown';
import { useModalDialog } from '../useModalDialog';
import './side-sheet.css';

export function SideSheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const sheet = useRef<HTMLElement>(null);
  const heading = useId();
  const shown = useShown();
  const modal = useModalDialog(sheet, { onClose });
  // While its page is behind another one it waits, and is there again when the owner comes back.
  if (!shown) return null;
  // On top of everything: the messages of a chat are a layer below its header and message box.
  return createPortal(
    <div className="side-sheet-backdrop" onClick={onClose}>
      <aside
        ref={sheet}
        className="side-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={heading}
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={modal.onKeyDown}
      >
        <header>
          <h3 id={heading}>{title}</h3>
          <button
            type="button"
            className="document-icon"
            aria-label={`Close ${title.toLowerCase()}`}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>
        <div className="side-sheet-body">{children}</div>
      </aside>
    </div>,
    document.body,
  );
}
