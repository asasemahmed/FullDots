// A panel at the side of the window with one thing of a Space: its job times, or who reads its files.
import { useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { useModalDialog } from '../useModalDialog';
import './space-sheet.css';

export function SpaceSheet({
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
    <div className="space-sheet-backdrop" onClick={onClose}>
      <aside
        ref={sheet}
        className="space-sheet"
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
        <div className="space-sheet-body">{children}</div>
      </aside>
    </div>
  );
}
