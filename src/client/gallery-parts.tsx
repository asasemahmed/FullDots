// The two kinds of line on Store → Connectors and Settings → Models: a row for each thing the owner
// has, and an item for each thing they can add. The name is the one real button of both; its
// `::after` in connectors.css stretches over the whole line.
import { useId, type ReactNode } from 'react';
import { Check, ChevronRight, LoaderCircle, Search } from 'lucide-react';

export type Tone = 'ok' | 'warn' | 'bad' | 'neutral';
type Data = Record<`data-${string}`, string | undefined>;

export function GallerySearch({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="cg-search">
      <Search size={16} strokeWidth={1.5} aria-hidden="true" />
      <input
        id={id}
        type="search"
        value={value}
        placeholder={label}
        aria-label={label}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

export function GalleryRow({
  logo,
  name,
  mark,
  note,
  problem = false,
  count,
  state,
  tone,
  busy = false,
  action,
  onOpen,
  data,
}: {
  logo: ReactNode;
  name: string;
  /** Next to the name: that this one is the default. */
  mark?: ReactNode;
  note: ReactNode;
  /** The note says what is wrong, so it takes the colour of the state. */
  problem?: boolean;
  count?: string;
  state: string;
  tone: Tone;
  busy?: boolean;
  /** A button for the next step; without one the row ends in an arrow. */
  action?: ReactNode;
  onOpen: () => void;
  data: Data;
}) {
  return (
    <li className="cg-row" data-tone={tone} {...data}>
      {logo}
      <div className="cg-id">
        <span className="cg-name">
          <button
            type="button"
            className="cg-open"
            onClick={onOpen}
            aria-label={`${name}, ${state}. Open details`}
          >
            {name}
          </button>
          {mark}
        </span>
        <span
          className={problem ? 'cg-note-line cg-problem' : 'cg-note-line'}
          title={typeof note === 'string' ? note : undefined}
        >
          {note}
        </span>
      </div>
      {count && <span className="cg-count">{count}</span>}
      <span className="cg-state">
        {tone === 'ok' && (
          <Check size={14} strokeWidth={2} aria-hidden="true" />
        )}
        {busy && (
          <LoaderCircle
            size={14}
            strokeWidth={2}
            className="cx-spin"
            aria-hidden="true"
          />
        )}
        {state}
      </span>
      {action ?? (
        <ChevronRight
          size={16}
          strokeWidth={1.5}
          className="cg-chevron"
          aria-hidden="true"
        />
      )}
    </li>
  );
}

export function GalleryItem({
  logo,
  name,
  text,
  added,
  tag,
  blocked = false,
  onOpen,
  data,
}: {
  logo: ReactNode;
  name: string;
  text: string;
  /** "Added", once the owner has it. */
  added?: string | undefined;
  /** What is unusual about adding it. */
  tag?: string | undefined;
  blocked?: boolean;
  onOpen: () => void;
  data: Data;
}) {
  const id = useId();
  return (
    <li
      className="cg-item"
      data-added={added ? 'true' : undefined}
      data-blocked={blocked ? 'true' : undefined}
      {...data}
    >
      {logo}
      <div className="cg-id">
        <span className="cg-name">
          <button
            type="button"
            className="cg-open"
            disabled={blocked}
            aria-describedby={added || tag ? `${id} ${id}-tag` : id}
            onClick={onOpen}
          >
            {name}
          </button>
          {added ? (
            <span className="cg-tag cg-added" id={`${id}-tag`}>
              <Check size={14} strokeWidth={2} aria-hidden="true" />
              {added}
            </span>
          ) : (
            tag && (
              <span className="cg-tag" id={`${id}-tag`}>
                {tag}
              </span>
            )
          )}
        </span>
        <p className="cg-desc" id={id}>
          {text}
        </p>
      </div>
    </li>
  );
}
