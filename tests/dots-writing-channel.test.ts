// The owner writes in Slack or Telegram: it is the owner, but no place to change FullDots.
import { expect, it, vi } from 'vitest';
import { chatPreview } from '../src/server/chat-preview.js';
import { exportMessages } from '../src/server/conversation-export.js';
import { dotTurnsInARow } from '../src/server/group-chat.js';
import { visibleMessageText } from '../src/server/search.js';
import { turnSource } from '../src/client/chat-turns.js';
import type { ChannelProvider } from '../src/shared/channels.js';
import { channelTurn, fakeChannels } from './fixtures/fake-channel.js';
import { talkingDots } from './fixtures/talking-dots.js';

async function fromChannel(provider: ChannelProvider = 'telegram') {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  const t = talkingDots();
  const transport = fakeChannels();
  t.platform.channels.setTransportFactory(transport.factory);
  await t.platform.channels.configure(provider, {
    enabled: true,
    dotId: t.dot('Lead').id,
    ownerUserIds: [provider === 'slack' ? 'U123' : '111'],
    workspaceId: 'T123',
    chatId: '',
    botToken: 'fixture-bot',
    appToken: 'fixture-app',
  });
  await t.platform.channels.start();
  await vi.waitFor(() => expect(transport.sinks.has(provider)).toBe(true));
  const write = async (userText: string) => {
    await transport.sinks
      .get(provider)!
      .onTurn(channelTurn(provider, { userText }));
    await t.platform.channels.tick();
  };
  const command = (name: string) =>
    transport.sinks
      .get(provider)!
      .onCommand({ ...channelTurn(provider), command: name, text: '' });
  const chat = () =>
    t.workspace
      .conversations()
      .find(({ title }) => /^(Slack|Telegram): /.test(title))!.id;
  const posted = async () => {
    await t.platform.channels.tick();
    return transport.posts.map(({ nodes }) => JSON.stringify(nodes));
  };
  return { ...t, write, command, chat, posted };
}

it.each(['slack', 'telegram'] as const)(
  'changes nothing in FullDots from %s, and says where that can be asked',
  async (provider) => {
    const t = await fromChannel(provider);
    t.says('Lead', 'Good morning.');
    await t.write('Make a routine that runs every hour.');
    const [request] = t.asked('Lead');
    for (const tool of [
      'change_dot',
      'change_team',
      'set_up_in_fulldots',
      'ask_owner',
      'propose_schedule',
    ])
      expect(request!.tools).not.toContain(tool);
    // In FullDots the same Dot has them.
    await t.say('Hello.');
    expect(t.asked('Lead')[1]!.tools).toContain('change_dot');
    expect(request!.tools).toContain('message_dot');
    expect(request!.system).toContain('a chat in FullDots');
    // The answer goes out as before.
    expect(await posted(t)).toContain('Good morning.');
  },
);
const posted = async (t: Awaited<ReturnType<typeof fromChannel>>) =>
  (await t.posted()).join('\n');

it('brings the answer of another Dot to the channel, and goes on with it in the same chat', async () => {
  const t = await fromChannel();
  t.workspace.team.setDelegates(t.dot('Lead').id, [t.dot('Writer').id]);
  t.says(
    'Lead',
    ['message_dot', { dot: 'Writer', message: 'Which date?' }],
    'I asked Writer.',
    'Writer says Monday.',
    ['message_dot', { dot: 'Writer', message: 'Are you sure?' }],
    'I asked again.',
    'It is sure.',
  );
  t.says('Writer', 'Monday.', 'Yes.');
  await t.write('Ask Writer for the date.');
  await t.quiet();
  expect(await posted(t)).toContain('Writer says Monday.');
  // The turn that reads the answer asks in its reply, and changes nothing either.
  const { tools } = t.asked('Lead').at(-1)!;
  expect(tools).not.toContain('ask_owner');
  expect(tools).not.toContain('change_dot');
  await t.write('Ask if it is sure.');
  await t.quiet();
  expect(await posted(t)).toContain('It is sure.');
  const rows = t.rows(t.chat());
  expect(rows).toHaveLength(2);
  expect(rows[1]!.childThreadId).toBe(rows[0]!.childThreadId);
});

it('ends the turn that reads an answer with /stop, and it does not start again', async () => {
  const t = await fromChannel();
  t.workspace.team.setDelegates(t.dot('Lead').id, [t.dot('Writer').id]);
  let answer = (_: string) => {};
  t.says(
    'Lead',
    ['message_dot', { dot: 'Writer', message: 'Which date?' }],
    'I asked Writer.',
    () => new Promise<string>((resolve) => (answer = resolve)),
    'I started again by myself.',
  );
  t.says('Writer', 'Monday.');
  await t.write('Ask Writer for the date.');
  await vi.waitFor(() => expect(t.asked('Lead')).toHaveLength(3), 8000);
  await t.command('/stop');
  answer('Too late.');
  await vi.waitFor(() => expect(t.platform.turns.running()).toEqual([]));
  await new Promise((resolve) => setTimeout(resolve, 30));
  expect(t.workspace.resumes.all()).toEqual([]);
  t.platform.resumes.wake();
  await t.quiet();
  expect(t.asked('Lead')).toHaveLength(3);
  const all = await posted(t);
  expect(all).toContain('Stopped.');
  expect(all).not.toContain('failed');
  expect(all).not.toContain('by myself');
});

it('shows what the owner wrote there as theirs everywhere', async () => {
  const t = await fromChannel();
  t.says('Lead', 'I look.');
  await t.write('Please look for a hotel.');
  const messages = t.platform.runner.getThreadMessages(t.chat());
  const mine = messages.find(({ role }) => role === 'user')!;
  expect(mine).toMatchObject({ metadata: { source: 'channel' } });
  expect(turnSource(mine)).toBeUndefined();
  expect(visibleMessageText(mine)).toBe('Please look for a hotel.');
  expect(chatPreview([mine])).toContain('Please look for a hotel.');
  expect(exportMessages({ messages: [mine] } as never)).toEqual([
    { role: 'owner', text: 'Please look for a hotel.' },
  ]);
  // It is a new word of the owner, so the Dots of a group chat may go on.
  const relay = { id: 'r', role: 'user', metadata: { source: 'relay' } };
  expect(dotTurnsInARow([relay, relay, mine] as never)).toBe(1);
});
