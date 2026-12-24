// A panel at the side of the window for one thing, such as the job times of a Space.
import { useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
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
  const modal = useModalDialog(sheet, { onClose });
  return (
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
    </div>
  );
}
