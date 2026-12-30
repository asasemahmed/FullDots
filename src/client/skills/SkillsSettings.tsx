// Store → Skills: write down how a job is done, or open a SKILL.md file, and turn it on for Dots.
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ClipboardEvent,
  type ReactNode,
} from 'react';
import { FileText, Pencil, Plus, Trash2 } from 'lucide-react';
import {
  SKILL_DESCRIPTION_MAX,
  SKILL_NAME_MAX,
  SKILL_TEXT_MAX,
  readSkillFile,
  type Skill,
  type SkillDraft,
  type SkillInput,
} from '../../shared/skills';
import { sourcesText } from '../../shared/outside-text';
import type { Conversation, Dot } from '../../shared/types';
import { api } from '../api';
import { WorkingLine } from '../thinking/Thinking';
import { ReadyMadeSkills } from './ReadyMadeSkills';
import { guide } from '../../shared/links';
import '../palette/palette.css';
import './skills.css';

const DOCS_URL = guide('skills');
const BLANK: SkillInput = {
  name: '',
  description: '',
  text: '',
  fromOthers: false,
  dotIds: [],
};

/** The conversation to write a skill from. */
export type SkillChat = Pick<Conversation, 'id' | 'title'>;
/** Where the text in the form came from, when that was a conversation. */
type Origin = Pick<SkillDraft, 'outside' | 'shortened'> & { title: string };

const reason = (error: unknown, otherwise: string) =>
  error instanceof Error ? error.message : otherwise;

function SkillForm({
  skill,
  from,
  dots,
  onSave,
  onClose,
}: {
  skill: SkillInput;
  from?: Origin;
  /** The Dots that can read skills. */
  dots: Dot[];
  onSave: (skill: SkillInput) => Promise<void>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(skill);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = (patch: Partial<SkillInput>) => setDraft({ ...draft, ...patch });
  const complete = [draft.name, draft.description, draft.text].every((value) =>
    value.trim(),
  );
  const save = async () => {
    setBusy(true);
    setError('');
    try {
      await onSave(draft);
    } catch (e) {
      setError(reason(e, 'Could not save the skill.'));
      setBusy(false);
    }
  };
  /** A whole SKILL.md in the clipboard fills the form. */
  const paste = (event: ClipboardEvent) => {
    const file = readSkillFile(event.clipboardData.getData('text/plain'));
    if (draft.text || !file.description) return;
    event.preventDefault();
    set({ ...file, fromOthers: true });
  };
  const count = (value: string, max: number) => (
    <span className="pr-count">
      {value.length.toLocaleString()}/{max.toLocaleString()}
    </span>
  );
  // Not a <form>: this sits inside the form of the Settings dialog.
  return (
    <div className="pr-form" role="group" aria-label="Skill">
      {from && (
        <p className="pr-hint">
          Written from the chat “{from.title}”
          {from.shortened && ', which is long, so parts of it were left out'}.
          Read it and change what you like. It is stored when you save it.
        </p>
      )}
      <label>
        Name
        <input
          value={draft.name}
          autoFocus
          maxLength={SKILL_NAME_MAX}
          placeholder="Release notes"
          autoComplete="off"
          aria-required="true"
          onChange={(event) => set({ name: event.target.value })}
        />
      </label>
      <label>
        When to use it
        <textarea
          className="skill-when"
          value={draft.description}
          maxLength={SKILL_DESCRIPTION_MAX}
          placeholder="When I ask for release notes or a summary of what changed."
          aria-required="true"
          onChange={(event) => set({ description: event.target.value })}
        />
        {count(draft.description, SKILL_DESCRIPTION_MAX)}
      </label>
      <label>
        Instructions
        <textarea
          className="skill-text"
          value={draft.text}
          maxLength={SKILL_TEXT_MAX}
          placeholder={
            '1. Read the page “Changes”.\n2. Group the changes by who they matter to.\n3. Write at most ten lines, the most useful first.'
          }
          aria-required="true"
          onPaste={paste}
          onChange={(event) => set({ text: event.target.value })}
        />
        {count(draft.text, SKILL_TEXT_MAX)}
      </label>
      <label className="pr-check">
        <input
          type="checkbox"
          checked={draft.fromOthers}
          onChange={(event) => set({ fromOthers: event.target.checked })}
        />
        <span>
          Somebody else wrote this
          {!!from?.outside.length && (
            <small className="skill-outside">
              The chat holds text from outside: {sourcesText(from.outside)}.
              Some of it can be in here.
            </small>
          )}
          <small>
            Read all of it first: it can hold words that steer a Dot. A Dot with
            this skill asks you before it sends anything out, until you trust
            the skill.
          </small>
        </span>
      </label>
      <fieldset className="skill-dots">
        <legend>Turned on for</legend>
        {dots.map(({ id, name }) => (
          <label key={id} className="pr-check">
            <input
              type="checkbox"
              checked={draft.dotIds.includes(id)}
              onChange={(event) =>
                set({
                  dotIds: event.target.checked
                    ? [...draft.dotIds, id]
                    : draft.dotIds.filter((item) => item !== id),
                })
              }
            />
            {name}
          </label>
        ))}
      </fieldset>
      {error && (
        <p className="pr-error" role="alert">
          {error}
        </p>
      )}
      <div className="pr-form-actions">
        <button type="button" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="pr-add"
          disabled={busy || !complete}
          onClick={() => void save()}
        >
          {busy ? 'Saving…' : 'Save skill'}
        </button>
      </div>
    </div>
  );
}

export function SkillsSettings({
  dots,
  chat,
}: {
  dots: Dot[];
  /** A new object for each time the owner asks for a skill from a conversation. */
  chat?: SkillChat;
}) {
  const [skills, setSkills] = useState<Skill[]>();
  const [editing, setEditing] = useState<{
    id?: string;
    skill: SkillInput;
    from?: Origin;
  }>();
  /** The conversation that a Dot reads now, or could not make a skill from. */
  const [source, setSource] = useState<{
    chat: SkillChat;
    /** Missing once it failed. */
    stop?: AbortController;
  }>();
  const [error, setError] = useState('');
  const [link, setLink] = useState('');
  const [fetching, setFetching] = useState(false);
  const readers = dots.filter((dot) => !dot.agentEndpoint);

  const load = useCallback(async () => {
    try {
      setSkills((await api<{ skills: Skill[] }>('/skills')).skills);
    } catch (e) {
      setError(reason(e, 'Could not load the skills.'));
    }
  }, []);
  useEffect(() => void load(), [load]);

  const stopWriting = () => {
    source?.stop?.abort();
    setSource(undefined);
  };
  const open = (skill: SkillInput, id?: string) => {
    setError('');
    // A late answer must not take the place of what the owner opened meanwhile.
    stopWriting();
    setEditing({ id, skill });
  };
  const writeFrom = async (chat: SkillChat) => {
    const stop = new AbortController();
    setError('');
    setEditing(undefined);
    setSource({ chat, stop });
    try {
      const { skill, ...found } = await api<SkillDraft>(
        `/conversations/${encodeURIComponent(chat.id)}/skill`,
        'POST',
        undefined,
        stop.signal,
      );
      if (stop.signal.aborted) return;
      setSource(undefined);
      setEditing({ skill, from: { ...found, title: chat.title } });
    } catch (e) {
      if (stop.signal.aborted) return;
      setSource({ chat });
      setError(reason(e, 'Could not write a skill from this chat.'));
    }
  };
  // The page stays loaded, and effects run again each time it is shown. Each wish counts once, and its Dot goes on
  // reading while the owner looks at something else.
  const taken = useRef<SkillChat>(undefined);
  useEffect(() => {
    if (!chat || taken.current === chat) return;
    taken.current = chat;
    if (
      editing &&
      !window.confirm(
        'Close the skill that is open? What you changed in it is not saved.',
      )
    )
      return;
    source?.stop?.abort();
    void writeFrom(chat);
  }, [chat]);
  const openFile = async (file: File | undefined) => {
    if (!file) return;
    // Four bytes for a character at most, and some room for what stands at the top.
    if (file.size > 5 * SKILL_TEXT_MAX) {
      setError('This file is too long for a skill.');
      return;
    }
    const skill = readSkillFile(await file.text());
    if (skill.text.length > SKILL_TEXT_MAX)
      setError(
        `Instructions are at most ${SKILL_TEXT_MAX.toLocaleString()} characters.`,
      );
    else open({ ...BLANK, ...skill, fromOthers: true });
  };
  const openLink = async () => {
    setError('');
    setFetching(true);
    try {
      const file = await api<Pick<Skill, 'name' | 'description' | 'text'>>(
        '/skills/from-link',
        'POST',
        { link },
      );
      setLink('');
      open({ ...BLANK, ...file, fromOthers: true });
    } catch (e) {
      setError(reason(e, 'Could not get this skill.'));
    } finally {
      setFetching(false);
    }
  };
  const save = async (skill: SkillInput) => {
    const id = editing?.id;
    await api(id ? `/skills/${id}` : '/skills', id ? 'PUT' : 'POST', skill);
    setEditing(undefined);
    await load();
  };
  const remove = async ({ id, name }: Skill) => {
    if (!window.confirm(`Delete the skill “${name}”? This cannot be undone.`))
      return;
    setError('');
    try {
      await api(`/skills/${id}`, 'DELETE');
      await load();
    } catch (e) {
      setError(reason(e, 'Could not delete the skill.'));
    }
  };
  const usedBy = ({ dotIds }: Skill): ReactNode => {
    const names = dots
      .filter(({ id }) => dotIds.includes(id))
      .map(({ name }) => name);
    return names.length ? names.join(', ') : 'Off';
  };

  return (
    <div className="pr">
      <div className="pr-head">
        <div>
          <h3>Skills</h3>
          <p>
            Write down once how a job is done, and turn it on for the Dots that
            do it. A Dot reads a skill when a job needs it.{' '}
            <a href={DOCS_URL} target="_blank" rel="noreferrer">
              How skills work
            </a>
          </p>
        </div>
      </div>
      {editing ? (
        <SkillForm
          key={editing.id ?? 'new'}
          skill={editing.skill}
          {...(editing.from ? { from: editing.from } : {})}
          dots={readers}
          onSave={save}
          onClose={() => setEditing(undefined)}
        />
      ) : source?.stop ? (
        <div className="skill-reading">
          <WorkingLine label={`Writing a skill from “${source.chat.title}”`} />
          <button
            type="button"
            className="skill-open"
            autoFocus
            onClick={stopWriting}
          >
            Cancel
          </button>
        </div>
      ) : (
        <div className="skill-start">
          <button type="button" className="pr-add" onClick={() => open(BLANK)}>
            <Plus size={15} aria-hidden="true" />
            New skill
          </button>
          <label className="skill-file">
            <FileText size={15} aria-hidden="true" />
            Open a SKILL.md file
            <input
              type="file"
              accept=".md,.markdown,.txt,text/markdown,text/plain"
              onChange={(event) => {
                void openFile(event.target.files?.[0]);
                // The same file can be chosen again.
                event.target.value = '';
              }}
            />
          </label>
          <span className="skill-link">
            <input
              type="url"
              value={link}
              placeholder="Link to a skill on GitHub"
              aria-label="Link to a skill on GitHub"
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setLink(event.target.value)}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                if (link.trim() && !fetching) void openLink();
              }}
            />
            <button
              type="button"
              disabled={fetching || !link.trim()}
              onClick={() => void openLink()}
            >
              {fetching ? 'Getting it…' : 'Get'}
            </button>
          </span>
        </div>
      )}
      {error && (
        <p className="pr-error" role="alert">
          {error}
          {source && !source.stop && (
            <button
              type="button"
              className="skill-again"
              onClick={() => void writeFrom(source.chat)}
            >
              Try again
            </button>
          )}
        </p>
      )}
      {!editing && !!skills?.length && (
        <ul className="pr-list" aria-label="Skills">
          {skills.map((skill) => (
            <li className="pr-row" key={skill.id}>
              <div className="pr-row-main">
                <span className="pr-row-title">
                  {skill.name}
                  <span className="pr-scope">{usedBy(skill)}</span>
                </span>
                <span className="pr-body">{skill.description}</span>
              </div>
              <div className="pr-row-actions">
                <button
                  type="button"
                  className="pr-icon"
                  aria-label={`Edit ${skill.name}`}
                  title="Edit"
                  onClick={() => {
                    const { id, name, description, text } = skill;
                    const { fromOthers } = skill;
                    // A Dot that moved to its own agent since cannot read skills.
                    const dotIds = skill.dotIds.filter((dotId) =>
                      readers.some((dot) => dot.id === dotId),
                    );
                    open({ name, description, text, fromOthers, dotIds }, id);
                  }}
                >
                  <Pencil size={15} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  className="pr-icon"
                  aria-label={`Delete ${skill.name}`}
                  title="Delete"
                  onClick={() => void remove(skill)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {!editing && !source?.stop && skills && !skills.length && (
        <div className="pr-empty">
          <strong>No skills yet.</strong>
          How you write an offer, answer a complaint or check an invoice:
          explain it once, and your Dots do it your way.
        </div>
      )}
      {!editing && skills && (
        <ReadyMadeSkills
          taken={skills.map(({ name }) => name)}
          onOpen={(skill) => open(skill)}
        />
      )}
    </div>
  );
}
