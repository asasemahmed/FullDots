import { useCallback, useEffect, useState } from 'react';
import { Archive, Pencil, Plus } from 'lucide-react';
import {
  PROMPT_BODY_MAX,
  PROMPT_TITLE_MAX,
  type Prompt,
} from '../../shared/prompts';
import { deriveTitle } from '../../shared/conversation-title';
import type { Dot } from '../../shared/types';
import { api } from '../api';
import { isComposingKey } from '../composing';
import { RepeatedRequests } from '../handover/RepeatedRequests';
import './palette.css';

interface Draft {
  /** Missing for a new prompt. */
  id?: string;
  title: string;
  body: string;
  /** Empty means every Dot. */
  dotId: string;
}
const blank: Draft = { title: '', body: '', dotId: '' };

/** Store > Prompts: write, edit and archive the prompts offered across the app. */
export function PromptsSettings({
  dots,
  initial,
  onTask,
}: {
  dots: Dot[];
  /** Opens the form for a task with this text, in this chat. */
  onTask?: (text: string, threadId: string) => void;
  /** Prompts for the first render (tests, or a parent that already fetched them). */
  initial?: Prompt[];
}) {
  const [prompts, setPrompts] = useState<Prompt[] | undefined>(initial);
  const [loadError, setLoadError] = useState('');
  const [draft, setDraft] = useState<Draft>();
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [archived, setArchived] = useState<Prompt>();
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPrompts((await api<{ prompts: Prompt[] }>('/prompts')).prompts);
      setLoadError('');
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not load prompts.');
    }
  }, []);
  useEffect(() => {
    if (!initial) void load();
  }, [initial, load]);

  const dotName = (id: string | null) =>
    id ? (dots.find((dot) => dot.id === id)?.name ?? 'A removed Dot') : '';
  const edit = (next: Draft | undefined) => {
    setDraft(next);
    setError('');
    setNote('');
  };
  const ready = !busy && !!draft?.title.trim() && !!draft.body.trim();
  const save = async () => {
    if (!draft || !ready) return;
    setBusy(true);
    setError('');
    try {
      const body = {
        title: draft.title,
        body: draft.body,
        scope: draft.dotId ? 'dot' : 'global',
        dotId: draft.dotId || null,
      };
      if (draft.id) await api(`/prompts/${draft.id}`, 'PATCH', body);
      else await api('/prompts', 'POST', body);
      setDraft(undefined);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the prompt.');
    } finally {
      setBusy(false);
    }
  };
  const undo = async ({ title, body, scope, dotId, teamId }: Prompt) => {
    setArchived(undefined);
    setNote('');
    try {
      await api('/prompts', 'POST', { title, body, scope, dotId, teamId });
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not bring it back.');
    }
  };
  const archive = async (prompt: Prompt) => {
    setError('');
    try {
      await api(`/prompts/${prompt.id}`, 'DELETE', {});
      setNote(`Archived “${prompt.title}”. It no longer shows up anywhere.`);
      setArchived(prompt);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not archive it.');
    }
  };

  return (
    <div className="pr">
      <div className="pr-head">
        <div>
          <h3>Saved prompts</h3>
          <p>
            Messages you reuse. Find them with Ctrl+K and start a chat from one.
          </p>
        </div>
        {!draft && (
          <button type="button" className="pr-add" onClick={() => edit(blank)}>
            <Plus size={15} aria-hidden="true" />
            New prompt
          </button>
        )}
      </div>

      {draft && (
        // Not a <form>: this sits inside the Settings dialog's form, and a nested form's submit
        // would save and close Settings too.
        <div className="pr-form" role="group" aria-label="Prompt">
          <label>
            Title
            <input
              value={draft.title}
              // The form opens above the list, out of sight when the owner has scrolled down.
              autoFocus
              maxLength={PROMPT_TITLE_MAX}
              placeholder="Weekly review"
              autoComplete="off"
              aria-required="true"
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || isComposingKey(event)) return;
                event.preventDefault();
                void save();
              }}
            />
            <span className="pr-count">
              {draft.title.length}/{PROMPT_TITLE_MAX}
            </span>
          </label>
          <label>
            Prompt
            <textarea
              value={draft.body}
              maxLength={PROMPT_BODY_MAX}
              placeholder="Summarise what changed this week and what is next."
              aria-required="true"
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
            <span className="pr-count">
              {draft.body.length}/{PROMPT_BODY_MAX}
            </span>
          </label>
          <label>
            Offered to
            <select
              value={draft.dotId}
              onChange={(e) => setDraft({ ...draft, dotId: e.target.value })}
            >
              <option value="">Every Dot</option>
              {dots.map((dot) => (
                <option key={dot.id} value={dot.id}>
                  Only {dot.name}
                </option>
              ))}
            </select>
          </label>
          {error && (
            <p className="pr-error" role="alert">
              {error}
            </p>
          )}
          <div className="pr-form-actions">
            <button type="button" onClick={() => edit(undefined)}>
              Cancel
            </button>
            <button
              type="button"
              className="pr-add"
              disabled={!ready}
              onClick={() => void save()}
            >
              {busy ? 'Saving…' : draft.id ? 'Save changes' : 'Save prompt'}
            </button>
          </div>
        </div>
      )}

      {!draft && error && (
        <p className="pr-error" role="alert">
          {error}
        </p>
      )}
      {note && (
        <p className="pr-hint" role="status">
          {note}{' '}
          {archived && (
            <button type="button" onClick={() => void undo(archived)}>
              Undo
            </button>
          )}
        </p>
      )}
      {loadError && (
        <p className="pr-error" role="alert">
          {loadError}
        </p>
      )}

      {prompts && prompts.length > 0 && (
        <ul className="pr-list" aria-label="Saved prompts">
          {prompts.map((prompt) => (
            <li className="pr-row" key={prompt.id}>
              <div className="pr-row-main">
                <span className="pr-row-title">
                  {prompt.title}
                  <span className="pr-scope">
                    {prompt.dotId ? dotName(prompt.dotId) : 'Every Dot'}
                  </span>
                </span>
                <span className="pr-body">{prompt.body}</span>
              </div>
              <div className="pr-row-actions">
                <button
                  type="button"
                  className="pr-icon"
                  aria-label={`Edit ${prompt.title}`}
                  title="Edit"
                  onClick={() =>
                    edit({
                      id: prompt.id,
                      title: prompt.title,
                      body: prompt.body,
                      dotId: prompt.dotId ?? '',
                    })
                  }
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="pr-icon"
                  aria-label={`Archive ${prompt.title}`}
                  title="Archive"
                  onClick={() => void archive(prompt)}
                >
                  <Archive size={15} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {prompts && !prompts.length && !draft && (
        <div className="pr-empty">
          <strong>No saved prompts yet.</strong>
          Save the messages you keep retyping, and find them in a keystroke.
        </div>
      )}
      <RepeatedRequests
        prompts={prompts?.length}
        onPrompt={(text) =>
          edit({
            title: deriveTitle(text, ''),
            body: text.slice(0, PROMPT_BODY_MAX),
            dotId: '',
          })
        }
        onTask={onTask}
      />
    </div>
  );
}
