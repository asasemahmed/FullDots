// Dots that talk to each other, from the first message to the last answer, with the background work and the
// answers running as they do in the server.
import { expect, it } from 'vitest';
import { talkingDots } from './fixtures/talking-dots.js';

const IDEAS = 'Give me three ideas for the launch.';

it('makes a Dot, writes to it in the same turn, and goes on with it until the answer is good', async () => {
  const t = talkingDots({ others: [], manages: ['dots'] });
  t.says(
    'Lead',
    [
      'change_dot',
      { action: 'create', name: 'Poet', role: 'You write ideas.' },
    ],
    'Please say yes.',
  );
  await t.say('Make a Dot that writes ideas and get three ideas from it.');
  const [card] = t.waiting();
  expect(card).toMatchObject({ tool: 'change_dot' });

  t.says(
    'Lead',
    // FullDots makes the Dot itself. Then the model goes on.
    ({ messages }) => {
      const made = JSON.parse(messages.at(-1)!.content) as {
        id: string;
        name: string;
        note: string;
      };
      expect(made).toMatchObject({
        status: 'changed',
        id: t.dot('Poet').id,
        name: 'Poet',
      });
      expect(made.note).toMatch(/go on with it now in this same reply/);
      return ['message_dot', { dot: made.name, message: IDEAS }];
    },
    'I wrote to Poet.',
    ['message_dot', { dot: 'Poet', message: 'Make the second one shorter.' }],
    'I asked for a shorter one.',
    'Here are your three ideas.',
  );
  t.says('Poet', 'One. Two is long. Three.', 'Two.');
  await t.request(`/approvals/${card!.id}`, 'POST', { decision: 'approve' });
  await t.quiet();

  // One card in all, and both messages in one chat of the new Dot.
  expect(t.workspace.approvals.list({})).toHaveLength(1);
  const rows = t.rows();
  expect(rows).toMatchObject([
    { origin: 'message', brief: IDEAS, status: 'done', allowedAs: null },
    { origin: 'message', status: 'done', result: 'Two.' },
  ]);
  expect(rows[1]!.childThreadId).toBe(rows[0]!.childThreadId);
  expect(t.results('message_dot')).toMatchObject([
    { started: true, id: rows[0]!.id, to: 'Poet', chat: 'new', left: 19 },
    { started: true, id: rows[1]!.id, to: 'Poet', chat: 'same', left: 18 },
  ]);
  // The other model sees what was written before.
  const second = t.asked('Poet')[1]!;
  expect(second.messages.map(({ content }) => content).join('\n')).toMatch(
    /three ideas[\s\S]*Two is long[\s\S]*second one shorter/,
  );
  const lead = t.asked('Lead');
  expect(lead.at(-1)!.messages.at(-1)!.content).toContain(
    'Poet answered.\n\nYou wrote: Make the second one shorter.\n\nAnswer:\nTwo.',
  );
  expect(t.texts().at(-1)).toBe('assistant: Here are your three ideas.');
  // One note for the owner at the end, not one for each answer.
  expect(t.workspace.inbox.list('result')).toMatchObject([
    { text: 'Here are your three ideas.' },
  ]);
});

it('answers a question that the new Dot has', async () => {
  const t = talkingDots();
  t.workspace.team.setDelegates(t.dot('Lead').id, [t.dot('Writer').id]);
  t.says(
    'Lead',
    ['message_dot', { dot: 'writer', message: IDEAS }],
    'I asked Writer.',
    ['message_dot', { dot: '@Writer', message: 'For a bakery.' }],
    'I told Writer.',
    'Three ideas for your bakery: ...',
  );
  t.says('Writer', 'What is it for?', 'Bread, cake, tea.');
  await t.say('Get three ideas for the launch of my bakery from Writer.');
  await t.quiet();
  expect(t.rows()).toMatchObject([
    { result: 'What is it for?' },
    { brief: 'For a bakery.', result: 'Bread, cake, tea.' },
  ]);
  expect(new Set(t.rows().map(({ childThreadId }) => childThreadId)).size).toBe(
    1,
  );
  const [first] = t.asked('Writer');
  expect(first!.messages.at(-1)!.content).toContain(
    `Lead writes to you:\n\n${IDEAS}\n\nYour reply in this chat goes to Lead by itself, as you write it: do not use message_dot to answer. If something is missing that Lead can know, ask it in your reply; Lead can write back.`,
  );
  expect(t.texts().at(-1)).toBe('assistant: Three ideas for your bakery: ...');
});
