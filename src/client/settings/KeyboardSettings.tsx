// Settings → Keyboard: how a message is sent, and every shortcut there is.
import { SEND_WITH_CTRL } from '../chat-composer';
import { shortcutLabel } from '../palette/palette-model';
import { isMac } from '../shortcuts';
import { useStoredFlag } from '../sidebar/hooks';
import { Segments, SettingRow, SettingsGroup } from './parts';

export function KeyboardSettings() {
  const [withCtrl, setWithCtrl] = useStoredFlag(SEND_WITH_CTRL, false);
  const search = shortcutLabel().replace(' ', '+');
  const mac = isMac();
  const ctrl = mac ? '⌘' : 'Ctrl';
  const alt = mac ? '⌥' : 'Alt+';
  // On a Mac these keys write letters in a text field.
  const outside = mac ? ', outside a text field' : '';
  const lists: [string, [string, string][]][] = [
    [
      'Anywhere',
      [
        ['Search everywhere', search],
        [`New chat${outside}`, `${alt}N`],
        [`Next new reply${outside}`, `${alt}U`],
        ['Close what is open', 'Esc'],
      ],
    ],
    [
      'In the message box',
      [
        ['Send', withCtrl ? `${ctrl}+Enter` : 'Enter'],
        ['New line', withCtrl ? 'Enter' : 'Shift+Enter'],
        ['Use a saved prompt', '/'],
      ],
    ],
    ['On a page of a Space', [['Save the page', `${ctrl}+S`]]],
  ];
  return (
    <>
      <SettingsGroup title="Messages">
        <SettingRow
          title="Send with"
          note={`${ctrl}+Enter lets Enter start a new line, for long messages.`}
        >
          <Segments
            label="Send with"
            value={withCtrl ? 'ctrl' : 'enter'}
            options={[
              { value: 'enter', label: 'Enter' },
              { value: 'ctrl', label: `${ctrl}+Enter` },
            ]}
            onChange={(value) => setWithCtrl(value === 'ctrl')}
          />
        </SettingRow>
      </SettingsGroup>
      {lists.map(([title, keys]) => (
        <SettingsGroup key={title} title={title}>
          {keys.map(([what, combo]) => (
            <SettingRow key={what} title={what}>
              <kbd className="set-keys">{combo}</kbd>
            </SettingRow>
          ))}
        </SettingsGroup>
      ))}
    </>
  );
}
