// Parts of the Dot form that the panel beside a chat uses too.
import {
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type ReactNode,
  type RefObject,
} from 'react';
import { ChevronRight } from 'lucide-react';
import './dot-list.css';

export { DOT_INSTRUCTIONS_MAX } from '../shared/dot-draft';

type TopicId =
  'asks' | 'rules' | 'use' | 'memory' | 'dots' | 'advanced' | 'agent';
export type DotPageId = 'home' | TopicId;

/** The pages behind the first one: the title of each, and the page with the row that opens it. */
export const DOT_PAGES: Readonly<
  Record<TopicId, { title: string; from: DotPageId }>
> = {
  asks: { title: 'When it asks you', from: 'home' },
  rules: { title: 'Rules for single actions', from: 'asks' },
  use: { title: 'What it may use', from: 'home' },
  memory: { title: 'Memory', from: 'home' },
  dots: { title: 'Other Dots', from: 'home' },
  advanced: { title: 'Advanced', from: 'home' },
  agent: { title: 'Your own agent', from: 'advanced' },
};

/** The page a part of the form is on, by the id of its DotSection. Other parts are on the first page. */
export const PAGE_OF: Readonly<Record<string, TopicId>> = {
  approvals: 'asks',
  rules: 'rules',
  connectors: 'use',
  access: 'use',
  memory: 'memory',
  notes: 'memory',
  team: 'dots',
  managing: 'dots',
  fallback: 'advanced',
  replies: 'advanced',
  agent: 'agent',
};

/**
 * Which page of the form is in view. A page opens at its top with the focus on its way back; going back
 * returns to the row that opened it, where the page before was left.
 */
export function useDotPages(
  dialog: RefObject<HTMLElement | null>,
  section: string | undefined,
  /** Something is open on the first page, which scrolls instead of growing under the pointer. */
  held = false,
) {
  const [shown, setShown] = useState<{
    page: DotPageId;
    /** How it came into view; undefined for the page the form starts with. */
    move?: 'in' | 'back';
    /** The id of the element that gets the focus; the way back without one. */
    focus?: string;
    top?: number;
  }>(() => ({ page: (section && PAGE_OF[section]) || 'home' }));
  const { page, move } = shown;
  // The other pages are as high as the first one, so that nothing jumps.
  const [height, setHeight] = useState<number>();
  const hold = () => setHeight(dialog.current?.offsetHeight);
  const body = useRef<HTMLDivElement>(null);
  const backButton = useRef<HTMLButtonElement>(null);
  const tops = useRef<Partial<Record<DotPageId, number>>>({});
  // A page comes with a click on a row. When that was a double click, the rest of it is not meant for
  // what is now under the pointer.
  const justOpened = useRef(true);
  useLayoutEffect(() => {
    if (!shown.move) return;
    if (body.current && shown.top !== undefined)
      body.current.scrollTop = shown.top;
    const target = shown.focus && document.getElementById(shown.focus);
    (target || backButton.current)?.focus();
  }, [shown]);
  return {
    page,
    move,
    height: page === 'home' && !held ? undefined : height,
    hold,
    body,
    backButton,
    onPress: (event: MouseEvent) => {
      if (event.detail > 1 && justOpened.current) {
        event.preventDefault();
        event.stopPropagation();
      } else justOpened.current = false;
    },
    open: (next: DotPageId, focus?: string) => {
      if (page === 'home') hold();
      tops.current[page] = body.current?.scrollTop;
      justOpened.current = true;
      setShown({
        page: next,
        move: 'in',
        focus,
        top: next === page ? undefined : 0,
      });
    },
    back: () => {
      if (page === 'home') return;
      const { from } = DOT_PAGES[page];
      setShown({
        page: from,
        move: 'back',
        focus: `dot-row-${page}`,
        top: tops.current[from] ?? 0,
      });
    },
  };
}

/** A page of the form. It stays mounted while another is in view: parts load or save by themselves. */
export function DotPage({
  id,
  at,
  children,
}: {
  id: DotPageId;
  /** The page in view. */
  at: DotPageId;
  children: ReactNode;
}) {
  return (
    <div className="dlg-page" data-page={id} hidden={at !== id}>
      {children}
    </div>
  );
}

/** The row that opens a page, with what is set there now. */
export function DotPageRow({
  page,
  value,
  onOpen,
}: {
  page: TopicId;
  value: string;
  onOpen: (page: DotPageId) => void;
}) {
  return (
    <button
      type="button"
      id={`dot-row-${page}`}
      className="dlg-row"
      onClick={() => onOpen(page)}
    >
      <span className="dlg-row-title">{DOT_PAGES[page].title}</span>
      <span className="dlg-row-value">{value}</span>
      <ChevronRight size={16} aria-hidden="true" />
    </button>
  );
}

export function DotSwitchRow({
  title,
  description,
  checked,
  disabled = false,
  onChange,
}: {
  title: string;
  /** One short line, or none when the title says it all. */
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="dlg-switch-row">
      <span className="dlg-switch-text">
        <strong>{title}</strong>
        {description && <small>{description}</small>}
      </span>
      <input
        type="checkbox"
        role="switch"
        className="dlg-sr"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="dlg-switch-track" aria-hidden="true" />
    </label>
  );
}

/** A setting with a few choices, and the one that is chosen where other rows have a switch. */
export function DotChoiceRow({
  id,
  title,
  description,
  value,
  onChange,
  disabled = false,
  required = false,
  children,
}: {
  id: string;
  title: string;
  description?: string;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  required?: boolean;
  /** The options. */
  children: ReactNode;
}) {
  return (
    <div className="dlg-switch-row dot-choice-row">
      <label className="dlg-switch-text" htmlFor={id}>
        <strong id={`${id}-title`}>{title}</strong>
        {description && <small id={`${id}-help`}>{description}</small>}
      </label>
      <select
        id={id}
        className="dot-select"
        value={value}
        disabled={disabled}
        required={required}
        aria-labelledby={`${id}-title`}
        aria-describedby={description && `${id}-help`}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </div>
  );
}
