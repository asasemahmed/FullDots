// Settings → Notifications: whether this browser may show them, and for what.
import { useStoredIds } from '../sidebar/hooks';
import { NotificationSwitch } from '../inbox/InboxView';
import {
  MUTED_KEY,
  notificationPermission,
  type NeedsYouKind,
} from '../inbox/notifications';
import { SettingRow, SettingsGroup, SwitchRow } from './parts';

const KINDS: { kind: NeedsYouKind; title: string; note: string }[] = [
  {
    kind: 'approval',
    title: 'Approvals',
    note: 'A Dot asks before it does something.',
  },
  {
    kind: 'signing',
    title: 'Something to sign',
    note: 'What a Dot wants to send or change is ready for your signature.',
  },
  {
    kind: 'question',
    title: 'Questions',
    note: 'A Dot needs an answer to go on.',
  },
  {
    kind: 'handoff',
    title: 'Your turn on the computer',
    note: 'A Dot is at a step only you can do, such as a sign-in.',
  },
  { kind: 'reminder', title: 'Reminders', note: 'A reminder is due.' },
  {
    kind: 'news',
    title: 'News from a check',
    note: 'Something a Dot watches for you has changed, or a Dot for one job is done.',
  },
  {
    kind: 'brief',
    title: 'Morning brief',
    note: 'It is ready. You choose its time in the Inbox.',
  },
];

export function NotificationSettings() {
  const [muted, mute] = useStoredIds(MUTED_KEY);
  return (
    <>
      <SettingsGroup title="On this device">
        <SettingRow
          title="Desktop notifications"
          note={
            notificationPermission() === 'unsupported'
              ? 'This browser cannot show notifications.'
              : 'They name the Dot and what it needs, never what is in the chat. FullDots has to be open.'
          }
        >
          <NotificationSwitch />
        </SettingRow>
      </SettingsGroup>
      <SettingsGroup
        title="Tell me about"
        note="What you turn off still waits in your Inbox."
      >
        {KINDS.map(({ kind, title, note }) => (
          <SwitchRow
            key={kind}
            title={title}
            note={note}
            checked={!muted.has(kind)}
            onChange={(on) => mute(kind, !on)}
          />
        ))}
      </SettingsGroup>
    </>
  );
}
