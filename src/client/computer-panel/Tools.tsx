import { useEffect, useRef, useState } from 'react';
import {
  CornerDownLeft,
  Hand,
  Power,
  Settings2,
  type LucideIcon,
} from 'lucide-react';
import type {
  ComputerAction,
  ComputerAudit,
} from '../../shared/computer-types';
import { computerStepIcon } from '../ComputerToolCard';
import { auditLabel, commandOutput, groupedAudit } from './model';

/** Runs a computer action. Resolves the result, or undefined when it failed (the panel shows why). */
export type Act = (action: ComputerAction, input: unknown) => Promise<unknown>;

/** Why a tool cannot be used right now, with a way to fix it when settings can. */
export type Blocked = { message: string; settings: boolean };

export function BlockedNote({
  blocked,
  onOpenSettings,
}: {
  blocked: Blocked;
  onOpenSettings: () => void;
}) {
  return (
    <p className="cp-blocked" role="status">
      {blocked.message}
      {blocked.settings && (
        <>
          {' '}
          <button type="button" className="cp-link" onClick={onOpenSettings}>
            Open settings
          </button>
        </>
      )}
    </p>
  );
}

export function TerminalTool({
  dotName,
  blocked,
  busy,
  commandChars,
  act,
  onOpenSettings,
}: {
  dotName: string;
  blocked?: Blocked;
  busy: boolean;
  commandChars: number;
  act: Act;
  onOpenSettings: () => void;
}) {
  const [command, setCommand] = useState('');
  const [lines, setLines] = useState<
    { id: number; command: string; output: string; failed: boolean }[]
  >([]);
  const [running, setRunning] = useState('');
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const box = end.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [lines, running]);
  const disabled = !!blocked || busy;
  return (
    <form
      className="cp-tool"
      onSubmit={(event) => {
        event.preventDefault();
        const asked = command;
        setRunning(asked);
        void act('exec', { command: asked, timeoutMs: 30000 }).then(
          (result) => {
            setRunning('');
            if (result === undefined) return;
            setCommand('');
            setLines((before) => [
              ...before.slice(-49),
              {
                id: (before.at(-1)?.id ?? 0) + 1,
                command: asked,
                output: commandOutput(result),
                failed: !!(result as { exitCode?: number } | null)?.exitCode,
              },
            ]);
          },
        );
      }}
    >
      {blocked && (
        <BlockedNote blocked={blocked} onOpenSettings={onOpenSettings} />
      )}
      <div className="cp-term">
        <div className="cp-term-lines" ref={end} role="log" tabIndex={0}>
          <p>
            Runs inside {dotName}’s computer, not on your device. Commands stop
            after 30 seconds.
          </p>
          {lines.map((line) => (
            <div key={line.id} data-failed={line.failed || undefined}>
              <code>
                <b aria-hidden="true">$</b> {line.command}
              </code>
              {line.output && <pre>{line.output}</pre>}
            </div>
          ))}
          {running && (
            <div>
              <code>
                <b aria-hidden="true">$</b> {running}
              </code>
              <p>Running…</p>
            </div>
          )}
        </div>
        <label className="cp-term-line">
          <b aria-hidden="true">$</b>
          <textarea
            aria-label="Terminal command"
            value={running ? '' : command}
            onChange={(event) => setCommand(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                if (command.trim() && !disabled)
                  event.currentTarget.form?.requestSubmit();
              }
            }}
            maxLength={commandChars}
            rows={1}
            disabled={!!blocked}
            // Not disabled while a command runs: that would take the cursor out of the line.
            readOnly={busy}
            placeholder="ls"
            autoCapitalize="off"
            spellCheck={false}
          />
          <button
            className="cp-icon-btn"
            aria-label="Run command"
            disabled={disabled || !command.trim()}
          >
            <CornerDownLeft size={14} aria-hidden="true" />
          </button>
        </label>
      </div>
    </form>
  );
}

/** The icon of an audited action, whoever did it. */
function auditIcon(action: string): LucideIcon {
  if (action === 'take' || action === 'release' || action === 'request_control')
    return Hand;
  if (action === 'start' || action === 'stop') return Power;
  if (action === 'permissions') return Settings2;
  return computerStepIcon(action.replace(/^(human|desktop)_/, ''));
}

export function ActivityTool({
  dotName,
  audit,
}: {
  dotName: string;
  audit: readonly ComputerAudit[];
}) {
  const groups = groupedAudit(audit);
  if (!groups.length)
    return (
      <p className="cp-hint cp-tool">
        No activity yet. What {dotName} and you do on this computer is listed
        here.
      </p>
    );
  return (
    <ol className="cp-audit" aria-label="Recent activity">
      {groups.map(({ entry, count }) => {
        const Icon = auditIcon(entry.action);
        return (
          <li
            key={entry.id}
            data-outcome={entry.outcome}
            data-actor={entry.actor}
          >
            <i aria-hidden="true">
              <Icon size={13} />
            </i>
            <strong>
              {auditLabel(entry)}
              {count > 1 && <em>×{count}</em>}
            </strong>
            <span>
              {entry.actor === 'agent' ? dotName : 'You'}
              {entry.outcome === 'failed' && ' · failed'}
              {entry.outcome === 'pending' && ' · in progress'}
            </span>
            <time dateTime={new Date(entry.createdAt).toISOString()}>
              {new Date(entry.createdAt).toLocaleTimeString([], {
                hour: '2-digit',
                minute: '2-digit',
              })}
            </time>
          </li>
        );
      })}
    </ol>
  );
}

const KEYS = [
  'Enter',
  'Tab',
  'Escape',
  'Backspace',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
];

/** Exact clicks, text and keys, for when pointing at the screen is not precise enough. */
export function KeyboardTool({
  human,
  busy,
  dims,
  typeChars,
  act,
}: {
  human: boolean;
  busy: boolean;
  dims?: { width: number; height: number };
  typeChars: number;
  act: Act;
}) {
  const [point, setPoint] = useState({ x: 0, y: 0 });
  const [text, setText] = useState('');
  const [key, setKey] = useState('Enter');
  const disabled = !human || busy;
  return (
    <div className="cp-tool">
      <p className="cp-hint">
        {human
          ? 'Most of the time you can click and type on the screen itself. These are for exact clicks and for text that goes straight to the computer, not into chat.'
          : 'Take control first. Then you can click exact points, type text and press keys here.'}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void act('human_click', point);
        }}
      >
        <div className="cp-row">
          <label className="cp-field cp-field-inline">
            <span>X</span>
            <input
              type="number"
              min="0"
              max={dims ? dims.width - 1 : undefined}
              value={point.x}
              disabled={disabled}
              onChange={(event) =>
                setPoint({ ...point, x: Number(event.target.value) })
              }
            />
          </label>
          <label className="cp-field cp-field-inline">
            <span>Y</span>
            <input
              type="number"
              min="0"
              max={dims ? dims.height - 1 : undefined}
              value={point.y}
              disabled={disabled}
              onChange={(event) =>
                setPoint({ ...point, y: Number(event.target.value) })
              }
            />
          </label>
          <button className="cp-btn" disabled={disabled || !dims}>
            Click
          </button>
        </div>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const value = text;
          setText('');
          void act('human_type', { text: value });
        }}
      >
        <div className="cp-row">
          <input
            type="password"
            aria-label="Text to type into computer"
            placeholder="Type into the focused field"
            autoComplete="off"
            value={text}
            maxLength={typeChars}
            disabled={disabled}
            onChange={(event) => setText(event.target.value)}
          />
          <button className="cp-btn" disabled={disabled || !text}>
            Type
          </button>
        </div>
      </form>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void act('human_key', { key });
        }}
      >
        <div className="cp-row">
          <select
            aria-label="Key to press"
            value={key}
            disabled={disabled}
            onChange={(event) => setKey(event.target.value)}
          >
            {KEYS.map((name) => (
              <option key={name}>{name}</option>
            ))}
          </select>
          <button className="cp-btn" disabled={disabled}>
            Press key
          </button>
        </div>
      </form>
      <div className="cp-actions">
        <button
          type="button"
          className="cp-btn"
          disabled={disabled}
          onClick={() => void act('human_scroll', { deltaY: -500 })}
        >
          Scroll up
        </button>
        <button
          type="button"
          className="cp-btn"
          disabled={disabled}
          onClick={() => void act('human_scroll', { deltaY: 500 })}
        >
          Scroll down
        </button>
      </div>
    </div>
  );
}
