// The owner ends the work that one Dot does for another one: with a Stop button, by switching off Full access,
// by deleting the Dot or by pausing it.
import { describe, expect, it, vi } from 'vitest';
import { talkingDots, type Args, type Reply } from './fixtures/talking-dots.js';

type Dots = ReturnType<typeof talkingDots>;
const to = (dot: string, message = `Hello ${dot}.`): [string, Args] => [
  'message_dot',
  { dot, message },
];
const handTo = (dot: string): [string, Args] => [
  'delegate_to_dot',
  { dot, brief: `Work for ${dot}.`, deliverable: 'A list.' },
];
function friends(options: Parameters<typeof talkingDots>[0] = {}) {
  const t = talkingDots({ others: ['Writer', 'Scout'], ...options });
  for (const { id } of t.workspace.dots())
    t.workspace.team.setDelegates(
      id,
      t.workspace
        .dots()
        .map((dot) => dot.id)
        .filter((other) => other !== id),
    );
  return t;
}
/** A model that answers when the test says so. */
function later() {
  let answer = (_: string) => {};
  const reply = new Promise<string>((resolve) => (answer = resolve));
  return { reply: () => reply, answer };
}
const until = (check: () => void) =>
  vi.waitFor(check, { timeout: 8000, interval: 10 });
const lastRead = (t: Dots, name: string) =>
  t.asked(name).at(-1)!.messages.at(-1)!.content;

/** The two buttons: on the Dot in Mission control, and in the chat it works in. */
const BUTTONS: [string, (t: Dots) => string][] = [
  ['of the Dot', (t) => `/dots/${t.dot('Writer').id}/turn/stop`],
  ['of its chat', (t) => `/conversations/${t.rows()[0]!.childThreadId}/stop`],
];

describe.each(BUTTONS)('the Stop %s that works for Lead', (_, path) => {
  /**
   * Lead has written to Writer, whose model says all of this and is then stopped while it thinks. `goOn` is
   * what the owner does in between.
   */
  async function stopped(replies: Reply[], goOn?: (t: Dots) => void) {
    const t = friends();
    const [writer, scout] = [later(), later()];
    t.workspace.rules.set(t.dot('Writer').id, { hand_off_work: 'ask' });
    t.says('Lead', to('Writer'), 'Asked.');
    t.says('Writer', ...replies, writer.reply);
    t.says('Scout', scout.reply);
    await t.say('Ask Writer.');
    if (goOn) {
      const { childThreadId } = t.rows()[0]!;
      await until(() =>
        expect(t.platform.waitsForOwner(childThreadId)).toBe(true),
      );
      await until(() => expect(t.platform.turns.running()).toEqual([]));
      goOn(t);
    }
    await until(() =>
      expect(t.asked('Writer')).toHaveLength(replies.length + 1),
    );
    const { body } = await t.request(path(t), 'POST', {});
    expect(body).toEqual({ stopped: true });
    writer.answer('Too late.');
    scout.answer('Too late.');
    await t.quiet();
    await new Promise((resolve) => setTimeout(resolve, 30));
    // As with the Stop of the lane: Lead is not asked to go on.
    expect(t.rows()).toMatchObject([
      { status: 'stopped', result: 'Stopped by you.' },
    ]);
    expect(t.asked('Lead')).toHaveLength(2);
    expect(t.workspace.inbox.list('result')).toEqual([]);
    return t;
  }

  it('ends the message like the Stop of the lane', async () => {
    const t = await stopped([]);
    expect(t.store.task(t.rows()[0]!.taskId)!.status).toBe('cancelled');
  });

  it('does so too when it had written half of a text', async () => {
    await stopped([
      { text: 'I will look first.', calls: [['read_page', { id: 'none' }]] },
    ]);
  });

  it('does so too when its turn followed a card, with everything below it', async () => {
    const t = await stopped([to('Scout'), 'I need your yes.'], (t) =>
      t.platform.approvals.decide(t.waiting()[0]!.id, 'approve'),
    );
    expect(t.rows(t.rows()[0]!.childThreadId)).toMatchObject([
      { status: 'stopped' },
    ]);
  });

  it('does so too when its turn followed an answer of the owner, and half a text is no result', async () => {
    await stopped(
      [
        ['ask_owner', { question: 'Which colour?' }],
        'I asked the owner.',
        { text: 'I will look first.', calls: [['read_page', { id: 'none' }]] },
      ],
      (t) => {
        const { childThreadId } = t.rows()[0]!;
        const { id } = t.workspace.inbox.openQuestion(childThreadId)!;
        t.platform.inbox.answer(id, 'Blue.');
      },
    );
  });
});

describe('what the owner has stopped', () => {
  it.each([
    ['message_dot', to('Writer', 'Do it all the same.'), 'sent to Writer'],
    ['delegate_to_dot', handTo('Writer'), 'gave Writer'],
  ])(
    'is not sent again with %s before they write',
    async (tool, again, said) => {
      const t = friends({ config: { backgroundConcurrency: 2 } });
      const [writer, scout] = [later(), later()];
      t.says('Lead', [to('Writer'), to('Scout')], 'Asked both.');
      t.says('Writer', writer.reply);
      t.says('Scout', scout.reply);
      await t.say('Ask both.');
      await until(() => expect(t.asked('Writer')).toHaveLength(1));
      await until(() => expect(t.asked('Scout')).toHaveLength(1));
      await t.request(`/dots/${t.dot('Writer').id}/turn/stop`, 'POST', {});
      writer.answer('Too late.');
      t.says('Lead', again, 'Then without Writer.');
      scout.answer('From Scout.');
      await t.quiet();
      expect(t.asked('Writer')).toHaveLength(1);
      expect(t.results(tool).at(-1)).toEqual({
        started: false,
        error: expect.stringContaining(`The owner stopped what you ${said}`),
      });
      expect(t.rows()).toHaveLength(2);
      // Their next words are a new start.
      t.says('Lead', again, 'Asked again.', 'Here it is.');
      t.says('Writer', 'Done now.');
      await t.say('Ask Writer now.');
      await t.quiet();
      expect(t.rows().at(-1)).toMatchObject({
        status: 'done',
        result: 'Done now.',
      });
    },
  );

  it('is not the work of Lead when it was the turn of the owner themselves in the same chat', async () => {
    const t = friends();
    t.says('Lead', to('Writer', 'One?'), 'Asked.', 'Thanks.');
    t.says('Writer', 'First.');
    await t.say('Ask Writer.');
    await t.quiet();
    const child = t.rows()[0]!.childThreadId;
    const own = later();
    t.says('Writer', own.reply, 'Second.');
    const turn = t.say('Something of mine.', {}, child).catch(() => {});
    await until(() => expect(t.asked('Writer')).toHaveLength(2));
    t.says('Lead', to('Writer', 'Two?'), 'Asked again.', 'Thanks again.');
    await t.say('Ask once more.');
    await t.request(`/conversations/${child}/stop`, 'POST', {});
    own.answer('Too late.');
    await turn;
    await t.quiet();
    expect(t.rows()[1]).toMatchObject({ status: 'done', result: 'Second.' });
  });

  it('is not a message that was not read yet, when it was an answer to a question of the owner there', async () => {
    const t = friends({ config: { backgroundConcurrency: 2 } });
    t.says('Lead', to('Writer', 'One?'), 'Asked.', 'Thanks.');
    t.says('Writer', 'First.');
    await t.say('Ask Writer.');
    await t.quiet();
    const child = t.rows()[0]!.childThreadId;
    const reading = later();
    t.says('Writer', to('Scout'), 'I asked Scout.', reading.reply, 'Second.');
    await t.say('Ask Scout for me.', {}, child);
    await until(() => expect(t.asked('Writer')).toHaveLength(4));
    t.says('Lead', to('Writer', 'Two?'), 'Asked again.', 'Thanks again.');
    await t.say('Ask once more.');
    await t.request(`/conversations/${child}/stop`, 'POST', {});
    reading.answer('Too late.');
    await t.quiet();
    expect(t.rows()[1]).toMatchObject({ status: 'done', result: 'Second.' });
    expect(t.texts().at(-1)).toBe('assistant: Thanks again.');
  });

  it.each([
    [
      'the turn of the owner themselves',
      (t: Dots, child: string) =>
        void t.say('Something of mine.', {}, child).catch(() => {}),
    ],
    [
      'a routine',
      (t: Dots, child: string) =>
        t.workspace.bindTask(t.store.createTask('Look around.').id, child),
    ],
  ])(
    'is not a message that waits for another Dot, when it was %s in the same chat',
    async (_, begin) => {
      const t = friends({ config: { backgroundConcurrency: 2 } });
      const [scout, other] = [later(), later()];
      t.says('Lead', to('Writer'), 'Asked.', 'Thanks.');
      t.says('Writer', to('Scout'), 'I asked Scout.', other.reply);
      t.says('Writer', 'With Scout.');
      t.says('Scout', scout.reply);
      await t.say('Ask Writer.');
      await until(() => expect(t.asked('Scout')).toHaveLength(1));
      await until(() => expect(t.platform.turns.running()).toHaveLength(1));
      begin(t, t.rows()[0]!.childThreadId);
      await until(() => expect(t.asked('Writer')).toHaveLength(3));
      await t.request(`/dots/${t.dot('Writer').id}/turn/stop`, 'POST', {});
      other.answer('Too late.');
      scout.answer('From Scout.');
      await t.quiet();
      expect(t.rows()).toMatchObject([
        { status: 'done', result: 'With Scout.' },
      ]);
      expect(t.texts().at(-1)).toBe('assistant: Thanks.');
    },
  );
});

it('ends what Full access had allowed all the way down when it is switched off', async () => {
  const t = talkingDots({ others: ['Writer', 'Scout'] });
  const { id: writer } = t.dot('Writer');
  t.workspace.team.setDelegates(t.dot('Lead').id, [writer]);
  t.workspace.setFullAccess(writer, true);
  t.says('Lead', to('Writer'), 'Asked.', 'Writer has only asked.');
  t.says('Writer', to('Scout'), 'I asked Scout.');
  t.says('Scout', ['ask_owner', { question: 'Which colour?' }], 'I wait.');
  await t.say('Ask Writer.');
  await until(() => expect(t.asked('Scout')).toHaveLength(2));
  await until(() => expect(t.platform.turns.running()).toEqual([]));
  const [row] = t.rows();
  const [below] = t.rows(row!.childThreadId);
  expect(t.platform.waitsForOwner(below!.childThreadId)).toBe(true);
  expect(t.workspace.team.get(row!.id)!.status).toBe('running');

  await t.request(`/dots/${writer}`, 'PUT', { fullAccess: false });
  expect(t.workspace.team.get(below!.id)).toMatchObject({
    status: 'stopped',
    result: 'Cancelled: Full access was switched off.',
  });
  expect(t.platform.waitsForOwner(below!.childThreadId)).toBe(false);
  // Lead has what there is now, and not at the sweep in ten minutes.
  expect(t.workspace.team.get(row!.id)).toMatchObject({
    status: 'done',
    result: 'I asked Scout.',
  });
  await t.quiet();
  expect(t.texts().at(-1)).toBe('assistant: Writer has only asked.');
});

it.each([
  ['deleted', (t: Dots) => t.request(`/dots/${t.dot('Writer').id}`, 'DELETE')],
  [
    'paused',
    (t: Dots) =>
      t.request(`/dots/${t.dot('Writer').id}/pause`, 'POST', { paused: true }),
  ],
])('tells Lead by name that the Dot was %s', async (what, end) => {
  const t = friends();
  const writer = later();
  t.says('Lead', to('Writer'), 'Asked.', 'I tell the owner.');
  t.says('Writer', writer.reply);
  await t.say('Ask Writer.');
  await until(() => expect(t.asked('Writer')).toHaveLength(1));
  expect((await end(t)).status).toBe(200);
  writer.answer('Too late.');
  await t.quiet();
  expect(lastRead(t, 'Lead')).toContain(
    `Writer could not answer (Interrupted because the Dot was ${what}.).`,
  );
});
