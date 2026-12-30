import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';

export interface RowMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  danger?: boolean;
  /** Quiet text at the end: a time, a shortcut. */
  hint?: string;
  /** The one that is open now. */
  current?: boolean;
  unread?: boolean;
  /** A line above it starts another part of the menu. */
  divider?: boolean;
  /** A switch at the end of the row that leaves the menu open. */
  toggle?: {
    on: boolean;
    label: string;
    icon: ReactNode;
    onToggle: () => void;
  };
  onSelect: () => void;
}

/**
 * A small "..." actions menu. The popup is portalled to <body> so scrolling
 * lists and the mobile drawer's transform can never clip or offset it.
 */
export function RowMenu({
  label,
  items,
  className = '',
  icon = <MoreHorizontal size={16} aria-hidden />,
  beside = false,
  onOpenChange,
}: {
  label: string;
  items: RowMenuItem[];
  className?: string;
  icon?: ReactNode;
  /** Opens at the right of its button instead of below it, as a rail needs. */
  beside?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState({ top: 0, left: 0 });
  const trigger = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const change = useCallback(
    (next: boolean) => {
      setOpen(next);
      onOpenChange?.(next);
    },
    [onOpenChange],
  );
  const close = useCallback(
    (restoreFocus: boolean) => {
      change(false);
      if (restoreFocus) trigger.current?.focus();
    },
    [change],
  );
  useLayoutEffect(() => {
    if (!open || !trigger.current || !menu.current) return;
    const anchor = trigger.current.getBoundingClientRect();
    const { width, height } = menu.current.getBoundingClientRect();
    const left = Math.max(
      8,
      Math.min(
        beside ? anchor.right + 8 : anchor.right - width,
        innerWidth - width - 8,
      ),
    );
    if (beside) {
      const top = Math.min(anchor.top, innerHeight - height - 8);
      setPosition({ top: Math.max(8, top), left });
      menu.current.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
      return;
    }
    const below = anchor.bottom + 4;
    const top =
      below + height > innerHeight - 8
        ? Math.max(8, anchor.top - height - 4)
        : below;
    setPosition({ top, left });
    menu.current.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!menu.current?.contains(target) && !trigger.current?.contains(target))
        change(false);
    };
    const dismiss = (event: Event) => {
      // A long menu scrolls itself.
      if (!menu.current?.contains(event.target as Node)) change(false);
    };
    document.addEventListener('pointerdown', outside);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', dismiss, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', dismiss, true);
    };
  }, [open, change]);
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    const entries = [
      ...(menu.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ??
        []),
    ];
    const index = entries.indexOf(document.activeElement as HTMLElement);
    const move = (to: number) => {
      event.preventDefault();
      entries[(to + entries.length) % entries.length]?.focus();
    };
    if (event.key === 'ArrowDown') move(index + 1);
    else if (event.key === 'ArrowUp') move(index - 1);
    else if (event.key === 'Home') move(0);
    else if (event.key === 'End') move(-1);
    else if (event.key === 'Escape' || event.key === 'Tab') {
      // Claimed here so the mobile drawer's own Escape handler stays out of it.
      event.preventDefault();
      event.stopPropagation();
      close(true);
    }
  };
  return (
    <>
      <button
        ref={trigger}
        type="button"
        className={`sb-icon sb-more ${open ? 'open' : ''} ${className}`}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => (open ? close(false) : change(true))}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            change(true);
          }
        }}
      >
        {icon}
      </button>
      {open &&
        createPortal(
          <div
            ref={menu}
            className="sb-menu"
            role="menu"
            aria-label={label}
            style={{ top: position.top, left: position.left }}
            onKeyDown={keys}
          >
            {items.map((item) => {
              const row = (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  tabIndex={-1}
                  className={`sb-menu-item ${item.danger ? 'danger' : ''} ${item.divider ? 'divided' : ''}`}
                  aria-current={item.current || undefined}
                  onClick={() => {
                    // Back on the trigger first, so a dialog the item opens returns focus there.
                    close(true);
                    item.onSelect();
                  }}
                >
                  {item.icon}
                  <span className="sb-text">{item.label}</span>
                  {item.unread && (
                    <span
                      className="sb-unread"
                      role="img"
                      aria-label="new reply"
                    />
                  )}
                  {item.hint && <small>{item.hint}</small>}
                </button>
              );
              return item.toggle ? (
                <div key={item.id} role="none" className="sb-menu-row">
                  {row}
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    tabIndex={-1}
                    className="sb-menu-toggle"
                    aria-checked={item.toggle.on}
                    aria-label={item.toggle.label}
                    title={item.toggle.label}
                    onClick={item.toggle.onToggle}
                  >
                    {item.toggle.icon}
                  </button>
                </div>
              ) : (
                row
              );
            })}
          </div>,
          document.body,
        )}
    </>
  );
}
