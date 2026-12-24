// Settings → Private names: what a hosted model must not see, and a place to try what it would get.
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import {
  NAME_MAX,
  NAME_MIN,
  StandIns,
  type NameKind,
  type PrivateName,
  type PrivateNameList,
} from '../../shared/private-names';
import { api } from '../api';
import { isComposingKey } from '../composing';
import '../palette/palette.css';
import './private-names.css';

const DOCS_URL =
  'https://github.com/asasemahmed/FullDots/blob/main/docs/PRIVATE-NAMES.md';
const KINDS: Record<NameKind, string> = {
  person: 'Person',
  company: 'Company',
  number: 'Number',
  address: 'Address',
  other: 'Something else',
};
const reason = (error: unknown, otherwise: string) =>
  error instanceof Error ? error.message : otherwise;

function TryIt({ names }: { names: PrivateName[] }) {
  const id = useId();
  const [text, setText] = useState('');
  const standIns = useMemo(() => new StandIns(names), [names]);
  return (
    <div className="pr-form">
      <label htmlFor={id}>Try it</label>
      <textarea
        id={id}
        className="names-try"
        value={text}
        placeholder={`Write to ${names[0].text}`}
        onChange={(event) => setText(event.target.value)}
      />
      {text.trim() && (
        <output className="names-got" htmlFor={id}>
          <strong>A hosted model gets</strong>
          {standIns.hide(text)}
        </output>
      )}
    </div>
  );
}

export function PrivateNamesSettings() {
  const [list, setList] = useState<PrivateNameList>();
  const [text, setText] = useState('');
  const [kind, setKind] = useState<NameKind>('person');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(
    async () => setList(await api<PrivateNameList>('/private-names')),
    [],
  );
  useEffect(() => {
    load().catch((e: unknown) =>
      setError(reason(e, 'Could not load the names.')),
    );
  }, [load]);

  /** Does something with the list and shows it as it is then. */
  const change = async (run: () => Promise<unknown>, otherwise: string) => {
    setBusy(true);
    setError('');
    try {
      await run();
      await load();
      return true;
    } catch (e) {
      setError(reason(e, otherwise));
      return false;
    } finally {
      setBusy(false);
    }
  };
  const ready = !busy && text.trim().length >= NAME_MIN;
  const add = async () => {
    if (!ready) return;
    const added = await change(
      () => api('/private-names', 'POST', { kind, text }),
      'Could not add the name.',
    );
    if (added) setText('');
  };
  const remove = (ids: string[]) =>
    change(
      () => Promise.all(ids.map((id) => api(`/private-names/${id}`, 'DELETE'))),
      'Could not delete it.',
    );

  return (
    <div className="pr">
      <div className="pr-head">
        <div>
          <h3>Private names</h3>
          <p>
            Hosted models do not see what is on this list. They get a stand-in
            such as PersonK4T, and you get the real name back. Models on your
            own computer see everything.{' '}
            <a href={DOCS_URL} target="_blank" rel="noreferrer">
              What this covers
            </a>
          </p>
        </div>
      </div>
      {/* Not a <form>: this sits inside the form of the Settings dialog. */}
      <div className="pr-form names-add" role="group" aria-label="New name">
        <label>
          Name, number or address
          <input
            value={text}
            maxLength={NAME_MAX}
            placeholder="Dr. Haddad"
            autoComplete="off"
            onChange={(event) => {
              setText(event.target.value);
              setError('');
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Enter' || isComposingKey(event)) return;
              event.preventDefault();
              void add();
            }}
          />
        </label>
        <label>
          What it is
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value as NameKind)}
          >
            {Object.entries(KINDS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="pr-add"
          disabled={!ready}
          onClick={() => void add()}
        >
          <Plus size={15} aria-hidden="true" />
          Add
        </button>
      </div>
      {error && (
        <p className="pr-error" role="alert">
          {error}
        </p>
      )}
      {!!list?.unreadable.length && (
        <div className="names-lost" role="alert">
          <p>
            FullDots cannot read {list.unreadable.length} of your names any
            more, because its key has changed. Hosted models get nothing until
            you delete them.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void remove(list.unreadable)}
          >
            Delete them
          </button>
        </div>
      )}
      {!!list?.names.length && (
        <>
          <ul className="pr-list" aria-label="Private names">
            {list.names.map(({ id, text: name, standIn }) => (
              <li className="pr-row names-row" key={id}>
                <div className="pr-row-main">
                  <span className="pr-row-title">
                    <span>{name}</span>
                    <span className="pr-scope">{standIn}</span>
                  </span>
                </div>
                <div className="pr-row-actions">
                  <button
                    type="button"
                    className="pr-icon"
                    aria-label={`Delete ${name}`}
                    title="Delete"
                    disabled={busy}
                    onClick={() => void remove([id])}
                  >
                    <Trash2 size={15} aria-hidden="true" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
          <TryIt names={list.names} />
          <label className="pr-check">
            <input
              type="checkbox"
              checked={list.sendMedia}
              disabled={busy}
              onChange={(event) => {
                const sendMedia = event.target.checked;
                void change(
                  () => api('/private-names/settings', 'PUT', { sendMedia }),
                  'Could not change this.',
                );
              }}
            />
            <span>
              Send pictures and voice messages all the same
              <small>
                FullDots cannot hide a name in them, so hosted models do not get
                them while there are names here. That includes what a Dot sees
                on the screen of its computer. Calls stay off either way.
              </small>
            </span>
          </label>
        </>
      )}
      {list && !list.names.length && !list.unreadable.length && (
        <div className="pr-empty">
          <strong>No private names yet.</strong>
          Add a client, an account number or an address that no AI company
          should read.
        </div>
      )}
    </div>
  );
}
