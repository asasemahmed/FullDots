// Settings → Import: chats from ChatGPT or Claude. The file is opened in the browser; only the chats
// the owner ticks are sent to their FullDots.
import { useMemo, useRef, useState } from 'react';
import {
  IMPORT_BATCH_MAX,
  IMPORT_CHAT_CHARS,
  IMPORT_SOURCE_NAMES,
  type ImportChat,
  type ParsedExport,
} from '../../shared/chat-import';
import type { Dot } from '../../shared/types';
import { api } from '../api';
import { actsWithFullAccess } from '../dot-access';
import { BrandLogo, logo } from '../brands/BrandLogo';
import { chatWhen } from '../sidebar/chat-groups';
import { readExport } from './read-export';
import './import.css';

const SOURCE_LOGOS = { chatgpt: 'openai', claude: 'claude' } as const;

/** Chats that fit in one request together, in their order. */
export function batches(chats: readonly ImportChat[]): ImportChat[][] {
  const result: ImportChat[][] = [];
  let chars = 0;
  for (const chat of chats) {
    const size = chat.messages.reduce((sum, item) => sum + item.text.length, 0);
    const last = result.at(-1);
    if (
      last &&
      last.length < IMPORT_BATCH_MAX &&
      chars + size <= IMPORT_CHAT_CHARS / 2
    ) {
      last.push(chat);
      chars += size;
    } else {
      result.push([chat]);
      chars = size;
    }
  }
  return result;
}

const chatCount = (count: number) =>
  `${count.toLocaleString()} ${count === 1 ? 'chat' : 'chats'}`;

export function ImportSettings({ dots }: { dots: readonly Dot[] }) {
  const [found, setFound] = useState<ParsedExport>();
  const [known, setKnown] = useState<ReadonlySet<string>>(new Set());
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [dotId, setDotId] = useState(dots[0]?.id ?? '');
  const [reading, setReading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; of: number }>();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const stop = useRef(false);
  const picked = useRef(0);
  const dot = dots.find((item) => item.id === dotId);
  const importing = !!progress;

  const words = filter.trim().toLowerCase();
  const shown = useMemo(
    () =>
      (found?.chats ?? []).filter((chat) =>
        chat.title.toLowerCase().includes(words),
      ),
    [found, words],
  );
  const open = shown.filter((chat) => !known.has(chat.sourceId));
  const all =
    open.length > 0 && open.every((chat) => chosen.has(chat.sourceId));

  const pick = async (file: File | undefined) => {
    if (!file) return;
    const turn = ++picked.current;
    setFound(undefined);
    setChosen(new Set());
    setFilter('');
    setMessage('');
    setError('');
    setReading(true);
    try {
      const data = await readExport(file);
      const { sourceIds } = await api<{ sourceIds: string[] }>(
        `/import/chats?source=${data.source}`,
      );
      if (turn !== picked.current) return;
      setKnown(new Set(sourceIds));
      setFound(data);
    } catch (e) {
      if (turn === picked.current)
        setError(e instanceof Error ? e.message : 'Could not read this file.');
    } finally {
      if (turn === picked.current) setReading(false);
    }
  };

  const toggle = (chats: readonly ImportChat[], on: boolean) =>
    setChosen((before) => {
      const next = new Set(before);
      for (const { sourceId } of chats)
        if (on) next.add(sourceId);
        else next.delete(sourceId);
      return next;
    });

  const run = async () => {
    if (!found || !dot) return;
    const chats = found.chats.filter((chat) => chosen.has(chat.sourceId));
    stop.current = false;
    setMessage('');
    setError('');
    setProgress({ done: 0, of: chats.length });
    let done = 0;
    try {
      for (const batch of batches(chats)) {
        if (stop.current) break;
        await api('/import/chats', 'POST', {
          dotId,
          source: found.source,
          chats: batch,
        });
        done += batch.length;
        const saved = batch.map((chat) => chat.sourceId);
        setKnown((before) => new Set([...before, ...saved]));
        toggle(batch, false);
        setProgress({ done, of: chats.length });
      }
      setMessage(
        stop.current
          ? `Stopped. ${chatCount(done)} imported, the rest is still ticked.`
          : `Done. ${dot.name} has ${done === 1 ? 'the chat' : `the ${chatCount(done)}`} now; you find ${done === 1 ? 'it' : 'them'} in the sidebar under ${done === 1 ? 'its' : 'their'} own date.`,
      );
    } catch (e) {
      setError(
        `${e instanceof Error ? e.message : 'That did not work.'} ${done ? `${chatCount(done)} imported before that.` : 'Nothing was imported.'}`,
      );
    } finally {
      setProgress(undefined);
    }
  };

  return (
    <div className="import-chats">
      <span className="import-from">
        {Object.values(SOURCE_LOGOS).map((brand) => (
          <BrandLogo key={brand} mark={logo(brand)} size={32} />
        ))}
      </span>
      <p className="import-intro">
        Bring your chats from ChatGPT or Claude. Ask them for an export of your
        data, and choose the ZIP here when it arrives. The file is opened in
        this browser. Only the chats you tick are saved in your FullDots, as
        text, and none of it is sent to a model.
      </p>
      <label className="import-file">
        <span>Export file (ZIP or conversations.json)</span>
        <input
          type="file"
          accept=".zip,.json,application/zip,application/json"
          disabled={reading || importing}
          onChange={(event) => {
            const file = event.target.files?.[0];
            // The same file can be chosen again.
            event.target.value = '';
            void pick(file);
          }}
        />
      </label>
      {reading && <p role="status">Reading the file…</p>}
      {found && (
        <>
          <p className="import-found">
            <BrandLogo
              mark={logo(SOURCE_LOGOS[found.source])}
              size={18}
              plain
            />
            <strong>
              {chatCount(found.chats.length)} from{' '}
              {IMPORT_SOURCE_NAMES[found.source]}
            </strong>
            {found.leftOut > 0 &&
              ` (${chatCount(found.leftOut)} without text, or too long, left out)`}
          </p>
          <div className="import-tools">
            <input
              type="search"
              aria-label="Find a chat by its title"
              placeholder="Find by title"
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
              onKeyDown={(event) => {
                // The settings are one form; Enter must not submit it.
                if (event.key === 'Enter') event.preventDefault();
              }}
            />
            <label>
              <input
                type="checkbox"
                checked={all}
                disabled={!open.length || importing}
                onChange={(event) => toggle(open, event.target.checked)}
              />
              {words ? 'All found' : 'All'}
            </label>
          </div>
          <ul className="import-list" aria-label="Chats in this file">
            {shown.map((chat) => {
              const here = known.has(chat.sourceId);
              return (
                <li key={chat.sourceId}>
                  <label>
                    <input
                      type="checkbox"
                      checked={here || chosen.has(chat.sourceId)}
                      disabled={here || importing}
                      onChange={(event) => toggle([chat], event.target.checked)}
                    />
                    <span>{chat.title}</span>
                    <small>
                      {here
                        ? 'Already here'
                        : `${chat.messages.length.toLocaleString()} ${chat.messages.length === 1 ? 'message' : 'messages'} · ${chatWhen(chat.updatedAt)}`}
                    </small>
                  </label>
                </li>
              );
            })}
            {!shown.length && <li className="import-none">No chat found.</li>}
          </ul>
          <div className="import-actions">
            <label>
              <span>Dot that gets them</span>
              <select
                className="dlg-select"
                value={dotId}
                disabled={importing}
                onChange={(event) => setDotId(event.target.value)}
              >
                {dots.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>
            {importing ? (
              <button
                type="button"
                className="dlg-btn"
                onClick={() => {
                  stop.current = true;
                }}
              >
                Stop
              </button>
            ) : (
              <button
                type="button"
                className="dlg-btn dlg-primary"
                disabled={!chosen.size || !dot}
                onClick={() => void run()}
              >
                {chosen.size ? `Import ${chatCount(chosen.size)}` : 'Import'}
              </button>
            )}
          </div>
          {dot && !dot.historySearch && !actsWithFullAccess(dot) && (
            <p className="import-hint">
              {dot.name} reads an imported chat when you write in it. To let{' '}
              {dot.name} look things up in all of them, turn on{' '}
              <strong>Search past chats</strong> in its settings, under Memory.
            </p>
          )}
        </>
      )}
      {progress && (
        <p role="status">
          Importing… {progress.done} of {progress.of}
        </p>
      )}
      {message && <p role="status">{message}</p>}
      {error && (
        <p className="import-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
