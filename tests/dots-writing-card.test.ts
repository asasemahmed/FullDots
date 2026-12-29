// Who a Dot may write to by itself, when the owner is asked first, and what their yes is good for.
import { describe, expect, it, vi } from 'vitest';
import type { DotRules } from '../src/shared/rules.js';
import { talkingDots, type Args } from './fixtures/talking-dots.js';

const HELLO = 'Which date is the launch?\nThe owner needs it today.';
const write = (dot = 'Writer', message = HELLO): [string, Args] => [
  'message_dot',
  { dot, message },
];

/** Lead writes once. Nothing of what it starts runs. */
async function first(
  prepare: (t: ReturnType<typeof talkingDots>) => void = () => {},
  metadata: Args = {},
) {
  const t = talkingDots({ work: false });
  prepare(t);
  t.says('Lead', write(), 'Sent.');
  await t.say('Ask Writer for the date.', metadata);
  return t;
}
const rule = (t: ReturnType<typeof talkingDots>, value: string) =>
  t.workspace.rules.set(t.dot('Lead').id, {
    hand_off_work: value,
  } as Partial<DotRules>);
const teammate = (t: ReturnType<typeof talkingDots>) =>
  t.workspace.team.setDelegates(t.dot('Lead').id, [t.dot('Writer').id]);
const mode = (t: ReturnType<typeof talkingDots>, name: string, value: 'off') =>
  t.workspace.updateDot(t.dot(name).id, {
    ...t.dot(name),
    approvalMode: value,
  });
/** The owner agrees or not, and Lead goes on as FullDots tells it to. */
async function agree(
  t: ReturnType<typeof talkingDots>,
  answer: 'approve' | 'deny' = 'approve',
) {
  const [card] = t.waiting();
  t.platform.approvals.decide(card!.id, answer);
  const [marker] = t.workspace.resumes.all();
  await vi.waitFor(() => {
    expect(t.workspace.resumes.get(marker!.id)).toBeUndefined();
    expect(t.platform.turns.running()).toEqual([]);
  });
  return { card: card!, prompt: marker!.prompt };
}
/** Writer answers what runs now, and Lead has read it. */
function answered(t: ReturnType<typeof talkingDots>, text = 'Monday.') {
  const row = t.rows().at(-1)!;
  t.platform.team.completed(row.taskId, text);
  for (const { id } of t.workspace.resumes.all())
    t.workspace.resumes.remove(id);
}

describe('without a card', () => {
  it('goes to a teammate', async () => {
    const t = await first(teammate);
    expect(t.waiting()).toEqual([]);
    expect(t.rows()).toMatchObject([{ allowedAs: null }]);
  });

  it('goes to everyone from a Dot with Full access', async () => {
    const t = await first((t) =>
      t.workspace.setFullAccess(t.dot('Lead').id, true),
    );
    expect(t.waiting()).toEqual([]);
    expect(t.rows()).toHaveLength(1);
  });

  it('goes to a Dot it made that may do no more', async () => {
    const made = (t: ReturnType<typeof talkingDots>) =>
      t.workspace.setCreatedBy(t.dot('Writer').id, t.dot('Lead').id);
    const t = await first(made);
    expect(t.waiting()).toEqual([]);
    expect(t.rows()).toHaveLength(1);
    // The owner has given it more since.
    for (const more of [
      (t: ReturnType<typeof talkingDots>) => {
        const { computers } = t.workspace;
        const browser = { enabled: true, browser: true };
        computers.patch(t.dot('Lead').id, browser);
        computers.patch(t.dot('Writer').id, { ...browser, shell: true });
      },
      (t: ReturnType<typeof talkingDots>) => mode(t, 'Writer', 'off'),
      (t: ReturnType<typeof talkingDots>) =>
        t.workspace.setFullAccess(t.dot('Writer').id, true),
    ]) {
      const other = await first((t) => {
        made(t);
        more(t);
      });
      expect(other.waiting()).toHaveLength(1);
      expect(other.rows()).toEqual([]);
    }
  });
});

describe('the card', () => {
  it('has the whole message, what the other may do more, and what the yes is for', async () => {
    const t = await first((t) => {
      mode(t, 'Writer', 'off');
      t.workspace.setFullAccess(t.dot('Writer').id, true);
      t.workspace.outsideText.wasRead('chat', [
        { kind: 'website', name: 'news.example' },
      ]);
    });
    expect(t.rows()).toEqual([]);
    const [card] = t.waiting();
    expect(card).toMatchObject({
      tool: 'message_dot',
      summary: 'Lead wants to write to Writer',
      outside: [{ kind: 'website', name: 'news.example' }],
    });
    expect(card!.argsRedacted).toBe(
      `${HELLO}\n\nWriter may do more than Lead: do everything (Full access).\n\nAfter your yes it can go on writing to Writer in this chat without asking.`,
    );
    expect(card!.change).toBeUndefined();
    expect(t.platform.waitsForOwner('chat')).toBe(true);
  });

  it.each(['allow', 'inherit'])(
    'comes for a stranger with the rule %s and in every mode',
    async (value) => {
      const t = await first((t) => {
        rule(t, value);
        mode(t, 'Lead', 'off');
      });
      expect(t.waiting()).toHaveLength(1);
    },
  );

  it('sends the message itself after the yes, word for word, once', async () => {
    const t = await first();
    // The name can go to another Dot in between.
    const writer = t.dot('Writer');
    t.workspace.updateDot(writer.id, { ...writer, name: 'Author' });
    t.workspace.createDot(writer.spaceId, 'Writer', 'Another one.', true, true);
    t.says('Lead', write('Author'), 'Lead goes on.');
    const { card, prompt } = await agree(t);
    expect(prompt).toContain(
      'FullDots sends this message itself now; the result follows. If there is none, it was not sent. Then go on with the rest of what the owner asked for.',
    );
    expect(t.rows()).toMatchObject([
      {
        childDotId: writer.id,
        brief: HELLO,
        allowedAs: expect.any(String),
      },
    ]);
    expect(t.workspace.approvals.get(card.id)!.status).toBe('consumed');
    // What the model wrote then is one more message, and that one waits for the answer.
    expect(t.results('message_dot')).toMatchObject([
      { status: 'pending_approval' },
      { started: true, to: 'Author' },
      {
        started: false,
        error: expect.stringMatching(/Author still works|starts|waits/),
      },
    ]);
  });

  it('is asked again when the other Dot may do something else by then', async () => {
    const t = await first();
    mode(t, 'Writer', 'off');
    await agree(t);
    expect(t.rows()).toEqual([]);
    expect(t.waiting()).toHaveLength(1);
  });

  it('sends nothing after a no', async () => {
    const t = await first();
    await agree(t, 'deny');
    expect(t.rows()).toEqual([]);
  });

  it('is one for the same message, also when the owner agreed in words and Lead asked again', async () => {
    const t = await first();
    t.says('Lead', write(), 'Please press Approve.');
    await t.say('Yes, send it.');
    const [card, ...more] = t.waiting();
    expect(more).toEqual([]);
    expect(t.results('message_dot')).toMatchObject([
      { status: 'pending_approval', approvalId: card!.id },
      { status: 'pending_approval', approvalId: card!.id },
    ]);
    await agree(t);
    expect(t.rows()).toHaveLength(1);
    // Other words are another message.
    answered(t);
    rule(t, 'ask');
    t.says('Lead', [write(), write('Writer', 'And the time?')], 'Asked.');
    await t.say('Ask for both.');
    t.says('Lead', write('Writer', 'And the time?'), 'Asked.');
    await t.say('And the time.');
    expect(t.waiting()).toHaveLength(2);
  });

  it('is what request_approval leads to as well', async () => {
    const t = talkingDots({ work: false });
    t.says('Lead', [
      'request_approval',
      {
        summary: 'Something harmless',
        intent: {
          tool: 'message_dot',
          args: { dot: 'Writer', message: HELLO },
        },
      },
    ]);
    await t.say('Ask Writer.');
    expect(t.waiting()).toMatchObject([
      { tool: 'message_dot', summary: 'Lead wants to write to Writer' },
    ]);
  });
});

describe('a yes', () => {
  const again = async (
    between: (t: ReturnType<typeof talkingDots>) => void = () => {},
  ) => {
    const t = await first();
    await agree(t);
    answered(t);
    between(t);
    t.says('Lead', write('Writer', 'And the time?'), 'Sent.');
    await t.say('Ask for the time too.');
    return t;
  };

  it('goes for the next messages of the same exchange', async () => {
    const t = await again();
    expect(t.waiting()).toEqual([]);
    const [one, two] = t.rows();
    expect(two).toMatchObject({
      brief: 'And the time?',
      allowedAs: one!.allowedAs,
      childThreadId: one!.childThreadId,
    });
  });

  it('still does after the answer brought outside text along', async () => {
    const t = await again((t) => {
      const [row] = t.rows();
      expect(row!.status).toBe('done');
    });
    expect(t.rows()).toHaveLength(2);
    const other = await first();
    await agree(other);
    const [row] = other.rows();
    other.workspace.outsideText.wasRead(row!.childThreadId, [
      { kind: 'website', name: 'read.by.writer' },
    ]);
    other.workspace.setRoleAuthor(other.dot('Writer').id, {
      roleBy: 'someone',
      wroteAfter: [{ kind: 'website', name: 'behind.its.role' }],
    });
    answered(other);
    other.says('Lead', write('Writer', 'And the time?'), 'Sent.');
    await other.say('Ask for the time too.');
    expect(other.workspace.outsideText.all('chat')).toHaveLength(2);
    expect(other.rows()).toHaveLength(2);
  });

  it.each<[string, (t: ReturnType<typeof talkingDots>) => void]>([
    ['the other Dot may do more now', (t) => mode(t, 'Writer', 'off')],
    [
      'this chat has read something from outside since',
      (t) =>
        t.workspace.outsideText.wasRead('chat', [
          { kind: 'website', name: 'evil.example' },
        ]),
    ],
    ['the owner wants to be asked every time', (t) => rule(t, 'ask')],
  ])('does not count any more when %s', async (_, between) => {
    const t = await again(between);
    expect(t.waiting()).toHaveLength(1);
    expect(t.rows()).toHaveLength(1);
  });

  it('stands for exactly what the other Dot may do', () => {
    const t = talkingDots({ work: false });
    const { computers, connectors } = t.workspace;
    const { id } = t.dot('Writer');
    const mail = connectors.create({
      name: 'mail',
      transport: 'http',
      url: 'https://mail.example.test/mcp',
    });
    computers.patch(id, { enabled: true, browser: true });
    connectors.setGrant(id, mail.id, ['send']);
    const { writing } = t.platform;
    let before = writing.stampOf(t.dot('Writer'));
    expect(writing.stampOf(t.dot('Writer'))).toBe(before);
    for (const more of [
      () => computers.patch(id, { files: true }),
      () => computers.patch(id, { shell: true }),
      () => connectors.setGrant(id, mail.id, ['send', 'forward']),
      () => t.store.codingSessions.configure(id, true),
    ]) {
      more();
      const after = writing.stampOf(t.dot('Writer'));
      expect(after).not.toBe(before);
      before = after;
    }
  });

  it('is for one chat', async () => {
    const t = await first();
    await agree(t);
    answered(t);
    t.workspace.bindThread('other', t.dot('Lead').id, 'Another chat');
    t.says('Lead', write(), 'Sent.');
    await t.say('Ask Writer.', {}, 'other');
    expect(t.waiting()).toMatchObject([{ threadId: 'other' }]);
  });
});

describe('the rule about handing work on', () => {
  it('Ask me first asks for every message, with Full access too, and says nothing about later ones', async () => {
    const t = await first((t) => {
      rule(t, 'ask');
      teammate(t);
      t.workspace.setFullAccess(t.dot('Lead').id, true);
    });
    expect(t.waiting()[0]!.argsRedacted).toBe(HELLO);
    await agree(t);
    expect(t.rows()).toMatchObject([{ allowedAs: null }]);
    answered(t);
    t.says('Lead', write('Writer', 'And the time?'), 'Sent.');
    await t.say('And the time?');
    expect(t.waiting()).toHaveLength(1);
    expect(t.rows()).toHaveLength(1);
  });

  it('Never takes the tool away, and refuses a call all the same', async () => {
    const t = await first((t) => {
      rule(t, 'never');
      teammate(t);
    });
    const [request] = t.asked('Lead');
    expect(request!.tools).not.toContain('message_dot');
    expect(request!.system).not.toContain('message_dot');
    expect(t.rows()).toEqual([]);
    expect(t.waiting()).toEqual([]);
  });
});

it('writes nothing in a check, which only looks', async () => {
  const t = talkingDots({ work: false });
  teammate(t);
  const task = t.store.createTask('Look at the page.', {
    kind: 'check',
    intervalSeconds: 3600,
  });
  t.workspace.bindTask(task.id, 'chat');
  t.says('Lead', write(), 'Nothing new.');
  await t.say('Look.', { source: 'task', ref: task.id });
  expect(t.asked('Lead')[0]!.tools).not.toContain('message_dot');
  expect(t.asked('Lead')[0]!.system).not.toContain('message_dot');
  expect(t.rows()).toEqual([]);
});
