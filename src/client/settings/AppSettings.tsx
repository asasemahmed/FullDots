// Settings → This app: how the desktop app starts and stays, its updates, where the data is, and what
// FullDots is. The first page is only in the desktop window.
import { useEffect, useState } from 'react';
import { version as VERSION } from '../../../package.json';
import {
  desktopBridge,
  type DesktopBridge,
  type DesktopChoices,
  type DesktopUpdate,
} from '../../shared/desktop-bridge';
import { updateNotice } from '../desktop/DesktopUpdateNotice';
import { SettingRow, SettingsGroup, SwitchRow } from './parts';
import { guide, PROBLEMS, RELEASE_NOTES, REPOSITORY } from '../../shared/links';

const updateText = (update: DesktopUpdate) =>
  updateNotice(update)?.title ??
  (update.status === 'checking'
    ? 'Looking for an update…'
    : update.status === 'current'
      ? 'You have the newest version.'
      : update.status === 'error'
        ? update.message
        : 'FullDots looks for updates by itself.');

export function DesktopSettings({ bridge }: { bridge: DesktopBridge }) {
  const [choices, setChoices] = useState<DesktopChoices>();
  const [update, setUpdate] = useState<DesktopUpdate>({ status: 'idle' });
  const [error, setError] = useState('');
  useEffect(() => {
    void bridge.getUpdate().then(setUpdate, () => {});
    void bridge.getChoices?.().then(setChoices, () => {});
    return bridge.onUpdate(setUpdate);
  }, [bridge]);
  const change = (next: Partial<DesktopChoices>) =>
    void bridge.setChoices?.(next).then(
      (saved) => {
        setChoices(saved);
        setError('');
      },
      () => setError('Could not change that.'),
    );
  const action = updateNotice(update)?.action;
  return (
    <>
      <SettingsGroup title="Updates">
        <SettingRow
          title={`FullDots ${bridge.version}`}
          note={<span role="status">{updateText(update)}</span>}
        >
          <button
            type="button"
            className={action ? 'primary' : ''}
            disabled={
              update.status === 'checking' || update.status === 'downloading'
            }
            onClick={() =>
              void (
                action
                  ? bridge.installUpdate()
                  : bridge.checkForUpdates().then(setUpdate)
              ).catch(() => setError('Could not look for updates.'))
            }
          >
            {action ?? 'Check now'}
          </button>
        </SettingRow>
      </SettingsGroup>
      {choices && (
        <SettingsGroup title="In the background">
          {choices.openAtLogin !== null && (
            <SwitchRow
              title="Open at login"
              note="FullDots starts with your computer, without a window in front of you."
              checked={choices.openAtLogin}
              onChange={(openAtLogin) => change({ openAtLogin })}
            />
          )}
          {choices.keepRunning !== null && (
            <SwitchRow
              title="Keep running when the window is closed"
              note="Your Dots go on with their work. FullDots stays in the tray."
              checked={choices.keepRunning}
              onChange={(keepRunning) => change({ keepRunning })}
            />
          )}
          <SwitchRow
            title="Keep this computer awake"
            note="Flows run on time while FullDots is open. The screen can still turn off, and a battery runs down faster."
            checked={choices.keepAwake}
            onChange={(keepAwake) => change({ keepAwake })}
          />
        </SettingsGroup>
      )}
      {error && (
        <p className="set-error" role="alert">
          {error}
        </p>
      )}
    </>
  );
}

/** What this browser remembers about the look and the lists. Chats, drafts and the sign-in stay. */
const REMEMBERED = [
  'fulldots-theme',
  'fulldots.look',
  'fulldots.rail.unpinned',
  'fulldots.sidebar.hidden-dots',
  'fulldots.sidebar.collapsed',
  'fulldots.notify.muted',
  'fulldots.composer.send-with-ctrl',
];

export function DataSettings({
  counts,
  onImport,
}: {
  counts: [string, number][];
  onImport: () => void;
}) {
  const bridge = desktopBridge();
  return (
    <>
      <SettingsGroup
        title="What is here"
        note={
          bridge
            ? 'Everything is in one folder on this computer. Only what a Dot needs for an answer goes to the model you chose.'
            : 'Everything is on the computer or server that runs FullDots. Only what a Dot needs for an answer goes to the model you chose.'
        }
      >
        <dl className="set-counts">
          {counts.map(([label, count]) => (
            <div key={label}>
              <dd>{count}</dd>
              <dt>{label}</dt>
            </div>
          ))}
        </dl>
        {bridge?.openDataFolder && (
          <SettingRow
            title="Data folder"
            note="Quit FullDots before you copy it, so the copy is complete."
          >
            <button type="button" onClick={() => void bridge.openDataFolder!()}>
              Open
            </button>
          </SettingRow>
        )}
      </SettingsGroup>
      <SettingsGroup title="In and out">
        {!bridge && (
          <SettingRow
            title="Back up"
            note={
              <>
                Run <code>npm run backup</code> where FullDots runs. It copies
                the data and its key together, while FullDots works on.
              </>
            }
          >
            <a
              className="set-link"
              href={guide('update-and-back-up', 'back-up')}
              target="_blank"
              rel="noreferrer"
            >
              Guide ↗
            </a>
          </SettingRow>
        )}
        <SettingRow
          title="Bring chats in"
          note="From an export of ChatGPT or Claude."
        >
          <button type="button" onClick={onImport}>
            Import
          </button>
        </SettingRow>
        <SettingRow
          title="Take a chat out"
          note="The … menu of a chat saves it as Markdown or JSON."
        />
      </SettingsGroup>
      <SettingsGroup title="This browser">
        <SettingRow
          title="Put the look and lists back"
          note="Theme, accent, rail, hidden Dots, notifications and keys go back to how they came. Your chats stay."
        >
          <button
            type="button"
            onClick={() => {
              for (const key of REMEMBERED) localStorage.removeItem(key);
              location.reload();
            }}
          >
            Put back
          </button>
        </SettingRow>
      </SettingsGroup>
    </>
  );
}

const LINKS: [string, string, string][] = [
  ['What’s new', 'What changed in each version.', RELEASE_NOTES],
  ['Guides', 'How everything works.', guide()],
  ['Problems and fixes', 'What to do, and how to report one.', PROBLEMS],
  ['Source code', 'Open source, under the MIT licence.', REPOSITORY],
];

export const AboutSettings = () => (
  <SettingsGroup title={`FullDots ${VERSION}`}>
    {LINKS.map(([title, note, url]) => (
      <SettingRow key={title} title={title} note={note}>
        <a
          className="set-link"
          href={url}
          target="_blank"
          rel="noreferrer"
          aria-label={`Open ${title}`}
        >
          Open ↗
        </a>
      </SettingRow>
    ))}
  </SettingsGroup>
);
