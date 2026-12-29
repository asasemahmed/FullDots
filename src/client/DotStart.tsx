// The top of the form for a new Dot: describe it in a sentence, or start from a ready-made one. Both only
// fill in the form. A Dot pack makes the Dot at once, after a look at what is in it.
import { useState } from 'react';
import { DOT_WISH_MAX } from '../shared/dot-draft';
import { TEAM_TEMPLATES, type TemplateDot } from '../shared/team-templates';
import { api } from './api';
import { isComposingKey } from './composing';
import { ImportDotPanel } from './DotPack';
import type { Dot } from '../shared/types';

export type DotStartValue = Pick<TemplateDot, 'name' | 'instructions'> &
  Partial<Pick<TemplateDot, 'color' | 'species' | 'gear'>>;

const READY_MADE = TEAM_TEMPLATES.flatMap(({ name, members }) =>
  members.map((dot) => ({ team: name, dot })),
);

export function DotStart({
  onChoose,
  onImported,
}: {
  onChoose: (start: DotStartValue) => void;
  onImported: (dot: Dot) => void;
}) {
  const [importing, setImporting] = useState(false);
  const [wish, setWish] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const ready = wish.trim().length >= 3;
  const write = async () => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      onChoose(await api<DotStartValue>('/dots/draft', 'POST', { wish }));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not write it.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="dlg-start" aria-label="Start quickly">
      <label className="dlg-label" htmlFor="dot-wish">
        What should this Dot do for you?
      </label>
      <div className="dlg-start-row">
        <input
          id="dot-wish"
          className="dlg-input"
          value={wish}
          maxLength={DOT_WISH_MAX}
          placeholder="Read my invoices and tell me what is due"
          autoComplete="off"
          onChange={(event) => setWish(event.target.value)}
          onKeyDown={(event) => {
            // Enter in this form would create the Dot.
            if (event.key !== 'Enter' || isComposingKey(event)) return;
            event.preventDefault();
            if (ready) void write();
          }}
        />
        <button
          type="button"
          className="dlg-btn"
          disabled={!ready}
          onClick={() => void write()}
        >
          {busy ? 'Writing…' : 'Write the role'}
        </button>
      </div>
      {error && (
        <p className="dlg-error" role="alert">
          {error}
        </p>
      )}
      <div className="dlg-start-more">
        <select
          id="dot-ready-made"
          className="dlg-quiet-select"
          aria-label="Start from a ready-made Dot"
          defaultValue=""
          onChange={(event) => {
            const chosen = READY_MADE[Number(event.target.value)];
            if (event.target.value && chosen) onChoose(chosen.dot);
          }}
        >
          <option value="">Use a ready-made Dot</option>
          {READY_MADE.map(({ dot, team }, index) => (
            <option key={index} value={index}>
              {dot.name}: {dot.role} ({team})
            </option>
          ))}
        </select>
        <button
          type="button"
          className="dlg-quiet-btn"
          aria-expanded={importing}
          onClick={() => setImporting(!importing)}
        >
          Import a file
        </button>
      </div>
      {importing && <ImportDotPanel onImported={onImported} />}
    </section>
  );
}
