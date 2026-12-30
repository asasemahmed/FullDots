// The pages of the workspace. A page that was opened stays loaded behind the one on screen, so going
// back to it is instant and it is as the owner left it; what it polls stops until then.
import {
  Activity,
  createContext,
  useContext,
  useLayoutEffect,
  useRef,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import type { NavView } from '../app-hash';
import { ShownContext } from './shown';
import './pages.css';

/** The views that fill the sidebar's column with something of their own. */
export type ColumnView = 'tasks' | 'library' | 'usage' | 'store' | 'settings';

export const columnOf = (view: NavView): ColumnView | undefined =>
  view === 'space'
    ? 'library'
    : view === 'tasks' ||
        view === 'library' ||
        view === 'usage' ||
        view === 'store' ||
        view === 'settings'
      ? view
      : undefined;

const Slot = createContext<HTMLElement | null>(null);

export function PageView({
  shown,
  slot = null,
  children,
}: {
  shown: boolean;
  slot?: HTMLElement | null;
  children: ReactNode;
}) {
  const seen = useRef(false);
  if (shown) seen.current = true;
  if (!seen.current) return null;
  return (
    <Activity mode={shown ? 'visible' : 'hidden'}>
      <div className="page-view">
        <ShownContext.Provider value={shown}>
          <Slot.Provider value={slot}>{children}</Slot.Provider>
        </ShownContext.Provider>
      </div>
    </Activity>
  );
}

/** A page's own navigation: in the sidebar's column, or on the page while that column is closed. */
export function SideColumn({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  const slot = useContext(Slot);
  if (!slot) return <div className="side-inline">{children}</div>;
  return createPortal(
    <>
      <h2 className="side-title">{title}</h2>
      {children}
    </>,
    slot,
  );
}

/** Where one view's `SideColumn` lands. */
export function ColumnSlot({
  view,
  shown,
  onSlot,
}: {
  view: ColumnView;
  shown: boolean;
  onSlot: (view: ColumnView, element: HTMLElement | null) => void;
}) {
  const holder = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    onSlot(view, holder.current);
    return () => onSlot(view, null);
  }, [view, onSlot]);
  return <div ref={holder} className="side-column" hidden={!shown} />;
}

/** One choice in a page's column. */
export function SideItem({
  icon,
  label,
  count,
  active,
  onClick,
}: {
  icon?: ReactNode;
  label: string;
  count?: ReactNode;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="side-item"
      aria-pressed={active}
      onClick={onClick}
    >
      {icon && <span className="side-icon">{icon}</span>}
      <span className="side-label">{label}</span>
      {count !== undefined && <span className="side-count">{count}</span>}
    </button>
  );
}
