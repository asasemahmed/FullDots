// Settings → Appearance: the theme, the accent, and how a chat reads, with a chat to see it on.
import { useState } from 'react';
import type { Dot } from '../../shared/types';
import { LOOKS, readLook, saveLook, type Look } from '../look';
import { Mascot, dotLook } from '../Mascot';
import { useThemePreference, type ThemePreference } from '../theme';
import { Segments, SettingRow, SettingsGroup } from './parts';

const name = (id: string) => id[0]!.toUpperCase() + id.slice(1);
const THEMES: readonly { value: ThemePreference; note: string }[] = [
  { value: 'dark', note: 'Easy on the eyes' },
  { value: 'light', note: 'Bright and clear' },
  { value: 'system', note: 'Follows your device' },
];

export function AppearanceSettings({ dot }: { dot?: Dot }) {
  const { preference, theme, setPreference } = useThemePreference();
  const [look, setLook] = useState(readLook);
  const change = (next: Partial<Look>) => {
    const changed = { ...look, ...next };
    setLook(changed);
    saveLook(changed);
  };
  return (
    <>
      <SettingsGroup
        title="Theme"
        note={<span role="status">Using the {theme} theme.</span>}
      >
        <div className="set-themes" role="radiogroup" aria-label="Theme">
          {THEMES.map(({ value, note }) => (
            <label key={value}>
              <input
                type="radio"
                name="theme"
                value={value}
                checked={preference === value}
                onChange={() => setPreference(value)}
              />
              <span className="set-theme-art" data-look={value} aria-hidden>
                <i />
                <i />
                <i />
              </span>
              <strong>{name(value)}</strong>
              <small>{note}</small>
            </label>
          ))}
        </div>
      </SettingsGroup>
      <SettingsGroup title="Colour and motion">
        <SettingRow
          title="Accent"
          note="New replies, main buttons and what is selected. Amber always means that something waits for you."
        >
          <div className="set-accents" role="radiogroup" aria-label="Accent">
            {LOOKS.accent.map((accent) => (
              <label key={accent} title={name(accent)}>
                <input
                  type="radio"
                  name="accent"
                  aria-label={name(accent)}
                  checked={look.accent === accent}
                  onChange={() => change({ accent })}
                />
                <span data-swatch={accent} aria-hidden />
              </label>
            ))}
          </div>
        </SettingRow>
        <SettingRow
          title="Motion"
          note="Calm keeps Dots, loaders and pages still. FullDots also does this when your system asks for less motion."
        >
          <Segments
            label="Motion"
            value={look.motion}
            options={[
              { value: 'full', label: 'Full' },
              { value: 'calm', label: 'Calm' },
            ]}
            onChange={(motion) => change({ motion })}
          />
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup title="Chats">
        <SettingRow title="Text size">
          <Segments
            label="Text size"
            value={look.chatText}
            options={[
              { value: 'small', label: 'Small' },
              { value: 'normal', label: 'Normal' },
              { value: 'large', label: 'Large' },
              { value: 'larger', label: 'Larger' },
            ]}
            onChange={(chatText) => change({ chatText })}
          />
        </SettingRow>
        <SettingRow
          title="Width"
          note="Wide gives tables and code more room on a large screen."
        >
          <Segments
            label="Width"
            value={look.chatWidth}
            options={[
              { value: 'normal', label: 'Normal' },
              { value: 'wide', label: 'Wide' },
            ]}
            onChange={(chatWidth) => change({ chatWidth })}
          />
        </SettingRow>
        <div className="set-sample" aria-hidden>
          <p className="is-mine">How does this look?</p>
          <div>
            {dot && (
              <Mascot
                identity={dot.id}
                {...dotLook(dot)}
                name={dot.name}
                small
                decorative
              />
            )}
            <p>
              Like this. Your chats read the same way, with{' '}
              <b>links and marks in your accent</b>.
            </p>
          </div>
        </div>
      </SettingsGroup>
    </>
  );
}
