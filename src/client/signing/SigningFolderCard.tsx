// The signing folder of one run: what a Dot wants to send or change, ready to be read, changed, signed
// or thrown away. Nothing in it has been done.
import { useState, type FormEvent, type ReactNode } from 'react';
import { Check, ChevronRight, PenLine, RefreshCw, Trash2 } from 'lucide-react';
import type {
  HeldAction,
  HeldField,
  SigningFolder,
} from '../../shared/signing';
import { whatsNewTag } from '../../shared/whats-new';
import { UnseenFacts } from '../ApprovalCard';
import { api } from '../api';
import { OutsideNote } from '../outside-text/OutsideNote';
import { WhatsNew } from '../whats-new/WhatsNew';
import './signing.css';

/** Runs a request, and says what went wrong with it. */
type Run = (
  path: string,
  method: 'POST' | 'PATCH',
  body: unknown,
) => Promise<boolean>;

const ABOUT = /\b(to|recipients?|email|subject|title|name|channel|amount)\b/i;

/** Who or what an action is about, for its one closed line. */
export const aboutText = (fields: readonly HeldField[]) =>
  fields
    .filter(({ label, value }) => value && ABOUT.test(label))
    .slice(0, 2)
    .map(({ value }) => value.replace(/\s+/g, ' ').trim())
    .join(' · ');

const isLong = (value: string) => value.length > 60 || value.includes('\n');

/** Room for the whole text and one more line, within reason. */
const rowsFor = (value: string) =>
  Math.min(
    16,
    value
      .split('\n')
      .reduce(
        (rows, line) => rows + Math.max(1, Math.ceil(line.length / 70)),
        1,
      ),
  );

function Fields({ fields }: { fields: readonly HeldField[] }) {
  return (
    <dl className="signing-fields">
      {fields.map((field) => (
        <div key={field.path}>
          <dt>{field.label}</dt>
          <dd>
            {field.hidden ? <em>A secret, not shown here</em> : field.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function FieldsEditor({
  action,
  onSave,
  onClose,
}: {
  action: HeldAction;
  onSave: (changes: { path: string; value: string }[]) => Promise<boolean>;
  onClose: () => void;
}) {
  const [values, setValues] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const changes = action.fields
    .filter(({ path, value }) => (values[path] ?? value) !== value)
    .map(({ path }) => ({ path, value: values[path] }));
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!changes.length) return onClose();
    setBusy(true);
    const saved = await onSave(changes);
    setBusy(false);
    if (saved) onClose();
  };
  return (
    <form
      className="signing-editor"
      aria-label={`Change: ${action.summary}`}
      onSubmit={(event) => void submit(event)}
    >
      {action.fields
        .filter((field) => field.editable)
        .map(({ path, label, value }) => {
          const input = {
            value: values[path] ?? value,
            disabled: busy,
            onChange: (event: { target: { value: string } }) =>
              setValues({ ...values, [path]: event.target.value }),
          };
          return (
            <label key={path}>
              <span>{label}</span>
              {isLong(value) ? (
                <textarea rows={rowsFor(value)} {...input} />
              ) : (
                <input type="text" {...input} />
              )}
            </label>
          );
        })}
      <div className="signing-buttons">
        <button
          type="button"
          className="approval-btn is-secondary"
          disabled={busy}
          onClick={onClose}
        >
          Cancel
        </button>
        <button
          type="submit"
          className="approval-btn is-primary"
          disabled={busy}
        >
          Save changes
        </button>
      </div>
    </form>
  );
}

function HeldActionRow({
  action,
  open,
  onToggle,
  dotId,
  dotName,
  busy,
  run,
}: {
  action: HeldAction;
  open: boolean;
  onToggle: () => void;
  dotId: string;
  dotName: string;
  busy: boolean;
  run: Run;
}) {
  const [editing, setEditing] = useState(false);
  const { id, summary, fields, expired } = action;
  const about = aboutText(fields);
  const news = whatsNewTag(action.whatsNew);
  const one = { ids: [id] };
  return (
    <li className="signing-action" data-open={open}>
      <button
        type="button"
        className="signing-line"
        aria-expanded={open}
        onClick={onToggle}
      >
        <ChevronRight size={15} aria-hidden="true" />
        <span className="signing-what">
          <strong>{summary}</strong>
          {about && <small>{about}</small>}
        </span>
        {news && <span className="signing-tag">{news}</span>}
        {action.changed && <span className="signing-tag">Changed by you</span>}
        {expired ? (
          <span className="signing-tag is-warning">Too old</span>
        ) : (
          action.hardToUndo && (
            <span className="signing-tag is-warning">Hard to undo</span>
          )
        )}
      </button>
      {open && (
        <div className="signing-detail">
          <WhatsNew facts={action.whatsNew} />
          <OutsideNote sources={action.outside} dotId={dotId} />
          <UnseenFacts facts={action.unseen} />
          {editing ? (
            <FieldsEditor
              action={action}
              onSave={(changes) => run(`/signing/${id}`, 'PATCH', { changes })}
              onClose={() => setEditing(false)}
            />
          ) : (
            <>
              <Fields fields={fields} />
              {expired && (
                <p className="signing-hint">
                  This has waited too long to be signed as it is.
                </p>
              )}
              <div className="signing-buttons">
                <button
                  type="button"
                  className="approval-btn is-secondary"
                  disabled={busy}
                  onClick={() => void run('/signing/discard', 'POST', one)}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  Throw away
                </button>
                {expired ? (
                  <button
                    type="button"
                    className="approval-btn is-primary"
                    disabled={busy}
                    onClick={() => void run('/signing/renew', 'POST', one)}
                  >
                    <RefreshCw size={14} aria-hidden="true" />
                    Let {dotName} check it again
                  </button>
                ) : (
                  <>
                    {fields.some((field) => field.editable) && (
                      <button
                        type="button"
                        className="approval-btn is-secondary"
                        disabled={busy}
                        onClick={() => setEditing(true)}
                      >
                        <PenLine size={14} aria-hidden="true" />
                        Change
                      </button>
                    )}
                    <button
                      type="button"
                      className="approval-btn is-primary"
                      disabled={busy}
                      onClick={() => void run('/signing/sign', 'POST', one)}
                    >
                      <Check size={14} aria-hidden="true" />
                      Sign
                    </button>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </li>
  );
}

export function SigningFolderCard({
  folder,
  dotName,
  who,
  footer,
  onChanged,
}: {
  folder: SigningFolder;
  dotName: string;
  /** Which Dot, where and when. */
  who: ReactNode;
  /** Links at the start of the last line. */
  footer?: ReactNode;
  onChanged: () => Promise<void> | void;
}) {
  const [open, setOpen] = useState<string>();
  /** What the owner has looked at, and in which wording. */
  const [read, setRead] = useState<ReadonlySet<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const { actions } = folder;
  const signable = actions.filter((action) => !action.expired);
  const unread = signable.filter((action) => !read.has(action.id)).length;
  const run: Run = async (path, method, body) => {
    setBusy(true);
    setError('');
    let done = true;
    try {
      await api(path, method, body);
    } catch (failure) {
      done = false;
      setError(
        failure instanceof Error ? failure.message : 'Could not do that.',
      );
    }
    await onChanged();
    setBusy(false);
    return done;
  };
  const toggle = (id: string) => {
    setOpen(open === id ? undefined : id);
    setRead(new Set([...read, id]));
  };
  return (
    <li className="approval-card inbox-card is-signing" aria-busy={busy}>
      {who}
      <p className="signing-hint">
        Nothing here has been done yet. Open an action to read all of it.
      </p>
      <ul className="signing-actions">
        {actions.map((action) => (
          <HeldActionRow
            key={action.id}
            action={action}
            open={open === action.id}
            onToggle={() => toggle(action.id)}
            dotId={folder.dotId}
            dotName={dotName}
            busy={busy}
            run={run}
          />
        ))}
      </ul>
      <div className="approval-footer">
        <div className="approval-footer-start">{footer}</div>
        {signable.length > 1 && (
          <div className="approval-buttons">
            {unread > 0 && (
              <span className="signing-hint" id={`signing-${folder.runId}`}>
                {unread} left to open
              </span>
            )}
            <button
              type="button"
              className="approval-btn is-primary"
              disabled={busy || unread > 0}
              aria-describedby={
                unread > 0 ? `signing-${folder.runId}` : undefined
              }
              onClick={() =>
                void run('/signing/sign', 'POST', {
                  ids: signable.map((action) => action.id),
                })
              }
            >
              <Check size={14} aria-hidden="true" />
              Sign all {signable.length}
            </button>
          </div>
        )}
      </div>
      {error && (
        <p className="approval-error" role="alert">
          {error}
        </p>
      )}
    </li>
  );
}
