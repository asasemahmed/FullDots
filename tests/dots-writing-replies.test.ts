// What a Dot reads after it wrote to another one: that it is on its way, or why not and what to do instead.
import { describe, expect, it, vi } from 'vitest';
import { SPOKEN } from '../src/server/drawn-replies.js';
import { workOfTurn } from '../src/server/turn-start.js';
import type { Delegation } from '../src/shared/types.js';
import { talkingDots, type Args } from './fixtures/talking-dots.js';

type Dots = ReturnType<typeof talkingDots>;
const others = ['Writer', 'Scout'];

/** Lead may write to everyone, and nothing of what it starts runs. */
function quietDots(options: Parameters<typeof talkingDots>[0] = {}) {
  const t = talkingDots({ others, work: false, ...options });
  t.workspace.setFullAccess(t.dot('Lead').id, true);
  /** What the tool says to one message. */
  const write = async (
    dot: string,
    message = 'Hello.',
    metadata: Args = {},
    threadId = 'chat',
  ) => {
    const from = t.workspace.requireThread(threadId).dotId;
    t.says(
      t.workspace.dot(from)!.name,
      ['message_dot', { dot, message }],
      'Done.',
    );
    await t.say('Go on.', metadata, threadId);
    return t.results('message_dot', threadId).at(-1)!;
  };
  const answer = (text = 'Hi.') => {
    t.platform.team.completed(t.rows().at(-1)!.taskId, text);
    for (const { id } of t.workspace.resumes.all())
      t.workspace.resumes.remove(id);
  };
  return { ...t, write, answer };
}

describe('on its way', () => {
  it('says where it went and that the answer comes by itself', async () => {
    const t = quietDots();
    expect(await t.write('Writer')).toEqual({
      started: true,
      id: t.rows()[0]!.id,
      to: 'Writer',
      chat: 'new',
      left: 19,
      note: 'Sent to Writer. Its answer comes here by itself; do not write to it again before that.',
    });
    t.answer();
    expect(await t.write('Writer', 'And now?')).toMatchObject({
      chat: 'same',
      left: 19,
    });
  });

  it('says that the other one does not remember, when the chat is gone', async () => {
    const t = quietDots();
    await t.write('Writer');
    t.answer();
    t.workspace.deleteThread(t.rows()[0]!.childThreadId);
    expect(await t.write('Writer')).toMatchObject({
      chat: 'new',
      note: expect.stringMatching(
        /This is a new conversation; Writer does not remember the earlier messages, so repeat what it needs\.$/,
      ),
    });
  });

  it('says why the answer will take longer', async () => {
    const t = quietDots();
    const writer = t.dot('Writer').id;
    const release = t.platform.turns.acquire(writer, 'x', 'chat', () => {});
    expect((await t.write('Writer')).note).toMatch(
      /Writer is busy in another chat and reads it after that\.$/,
    );
    release();
    t.answer();
    vi.spyOn(t.workspace.usage, 'overBudgetDots').mockReturnValue([writer]);
    expect((await t.write('Writer')).note).toMatch(
      /Writer has used its tokens for today and answers tomorrow\.$/,
    );
  });

  it('says in a call that the answer comes in the chat', async () => {
    const t = quietDots();
    expect((await t.write('Writer', 'Hello.', SPOKEN)).note).toBe(
      'Sent. The answer comes in the chat after the call; say so to the owner.',
    );
  });
});

describe('not sent', () => {
  const refused = async (
    prepare: (t: ReturnType<typeof quietDots>) => unknown,
    dot = 'Writer',
    metadata: Args = {},
    threadId = 'chat',
  ) => {
    const t = quietDots();
    await prepare(t);
    const before = t.rows(threadId).length;
    const result = await t.write(dot, 'Hello.', metadata, threadId);
    expect(result).toEqual({ started: false, error: expect.any(String) });
    expect(t.rows(threadId)).toHaveLength(before);
    return String(result.error);
  };
  const running = (t: ReturnType<typeof quietDots>) => t.write('Writer');
  /** The first message is being worked on and stopped for the owner. */
  const waits = async (t: ReturnType<typeof quietDots>) => {
    await running(t);
    const claim = t.store.claim()!;
    t.store.finish(claim, { text: '', sources: [], sample: false });
    return t.rows()[0]!;
  };

  it.each<[string, (t: ReturnType<typeof quietDots>) => unknown, RegExp]>([
    [
      'the last message is still worked on',
      running,
      /^Not sent\. Writer still works on your last message\. Its answer comes here by itself/,
    ],
    [
      'a card waits for the owner',
      async (t) => {
        const { childThreadId, childDotId } = await waits(t);
        t.workspace.approvals.create({
          threadId: childThreadId,
          dotId: childDotId,
          toolCallId: 'c',
          tool: 'computer_exec',
          argsHash: 'h',
          summary: 'Run it',
          argsRedacted: 'ls',
          ttlMs: 60_000,
        });
      },
      /Writer waits for the owner to answer a card\. Tell the owner; its answer comes here after that\./,
    ],
    [
      'a takeover waits for the owner',
      async (t) => {
        const { childThreadId, childDotId } = await waits(t);
        t.workspace.handoffs.create({
          threadId: childThreadId,
          dotId: childDotId,
          kind: 'credential',
          reason: 'Sign in',
        });
      },
      /Writer waits for the owner to do a step on its computer\./,
    ],
    [
      'a question waits for the owner',
      async (t) => {
        const { childThreadId, childDotId } = await waits(t);
        t.platform.inbox.ask({
          dotId: childDotId,
          threadId: childThreadId,
          question: 'Which one?',
        });
      },
      /Writer waits for the owner to answer a question\./,
    ],
    [
      'it is paused',
      (t) => t.workspace.setDotPaused(t.dot('Writer').id, true),
      /^Not sent\. Writer is paused\. Tell the owner to resume it\.$/,
    ],
    [
      'its one job is over',
      (t) => {
        const { id } = t.dot('Writer');
        t.workspace.temporary.add(id, { days: 1, tokens: 1000 });
        t.workspace.temporary.end(id, Date.now(), true);
      },
      /Writer was there for one job, and that is over/,
    ],
    [
      'the owner deleted it',
      (t) => t.platform.deleting.delete(t.dot('Writer').id),
      /The owner deleted Writer\. They can bring it back/,
    ],
  ])('while %s', async (_, prepare, error) => {
    expect(await refused(prepare)).toMatch(error);
  });

  it('to a name that is not there, or that two have', async () => {
    expect(await refused(() => {}, 'Painter')).toBe(
      'Not sent. There is no Dot named Painter. There are: Writer, Scout.',
    );
    expect(await refused(() => {}, 'Lead')).toBe('Not sent. That is you.');
    const two = await refused((t) => {
      const { spaceId } = t.dot('Writer');
      t.workspace.createDot(
        spaceId,
        'Writer',
        'Writes ads.\nMore.',
        true,
        true,
      );
    });
    expect(two).toMatch(
      /^Not sent\. 2 Dots have this name\. Give the id: \S+ \(.+\); \S+ \(.+\)\.$/,
    );
    expect(two).toContain('(You are the Writer.)');
    expect(two).toContain('(Writes ads.)');
  });

  it.each(['writer', '@Writer', '“Writer”', '"writer"', 'Writer Dot'])(
    'finds the Dot that %s means',
    async (name) => {
      const t = quietDots();
      expect(await t.write(name)).toMatchObject({ to: 'Writer' });
    },
  );

  it('to a Dot of the same group chat', async () => {
    expect(
      await refused((t) =>
        t.workspace.participants.add('chat', t.dot('Writer').id),
      ),
    ).toBe('Nothing was sent. Writer is in this chat. Use hand_to_dot.');
  });

  it('to the Dot above, which reads the reply anyway', async () => {
    const t = quietDots({
      others: [...others, 'Critic'],
      config: { teamMaxDepth: 3 },
    });
    for (const name of others) t.workspace.setFullAccess(t.dot(name).id, true);
    await t.write('Writer');
    const below = t.rows()[0]!;
    const at = { source: 'delegation', ref: below.id };
    expect(await t.write('Lead', 'Hi.', at, below.childThreadId)).toEqual({
      started: false,
      error:
        'Nothing was sent. You are answering Lead already: write it as your reply here.',
    });
    // It is not among those that can be written to either.
    const [request] = t.asked('Writer');
    expect(request!.system).toContain(
      'You can write to these Dots with message_dot: Scout (',
    );
    await t.write('Scout', 'Hi.', at, below.childThreadId);
    const third = t.rows(below.childThreadId)[0]!;
    expect(
      await t.write(
        'Lead',
        'Hi.',
        { source: 'delegation', ref: third.id },
        third.childThreadId,
      ),
    ).toMatchObject({
      error: expect.stringContaining('comes from Lead, by way of Writer'),
    });
  });

  it('after the owner stopped the last one, before they write again', async () => {
    const t = quietDots();
    t.says(
      'Lead',
      ['message_dot', { dot: 'Writer', message: 'Hello.' }],
      () => {
        t.workspace.team.finish(t.rows()[0]!.id, 'stopped', 'Stopped by you.');
        return ['message_dot', { dot: 'Writer', message: 'Hello again.' }];
      },
      'Done.',
    );
    await t.say('Write to Writer.');
    expect(t.results('message_dot')[1]).toEqual({
      started: false,
      error:
        'Not sent. The owner stopped what you sent to Writer last. Do not write to it again before they ask for it.',
    });
    expect(await t.write('Writer')).toMatchObject({ started: true });
  });

  it('a fourth time in one turn', async () => {
    const t = quietDots({ others: ['A', 'B', 'C', 'D'] });
    t.says(
      'Lead',
      ['A', 'B', 'C', 'D'].map((dot): [string, Args] => [
        'message_dot',
        { dot, message: 'Hello.' },
      ]),
      'Done.',
    );
    await t.say('Write to all of them.');
    expect(t.results('message_dot').map(({ started }) => started)).toEqual([
      true,
      true,
      true,
      false,
    ]);
  });

  it('when the Dot has used its tokens and the owner did not just write', async () => {
    const t = quietDots();
    vi.spyOn(t.workspace.usage, 'overBudgetDots').mockReturnValue([
      t.dot('Lead').id,
    ]);
    expect(await t.write('Writer')).toMatchObject({ started: true });
    t.answer();
    expect(
      await t.write('Writer', 'Hello.', { source: 'channel' }),
    ).toMatchObject({ started: true });
    expect(
      await t.write('Scout', 'Hello.', {
        source: 'delegation',
        ref: t.rows()[0]!.id,
      }),
    ).toEqual({
      started: false,
      error:
        'Not sent. You have used your tokens for today. Sum up for the owner what you have.',
    });
  });

  it('more than so many times without a word of the owner', async () => {
    const t = quietDots({ config: { teamMessagesMax: 2 } });
    expect(await t.write('Writer')).toMatchObject({ left: 1 });
    t.answer();
    const after = () => ({ source: 'delegation', ref: t.rows().at(-1)!.id });
    expect(await t.write('Writer', 'Two.', after())).toMatchObject({ left: 0 });
    t.answer();
    const text =
      'Not sent. You wrote 2 messages without the owner. Sum up for the owner and ask how to go on.';
    expect(await t.write('Writer', 'Three.', after())).toEqual({
      started: false,
      error: text,
    });
    // A hand-off counts too, and is refused in the same way.
    t.workspace.team.setDelegates(t.dot('Lead').id, [t.dot('Scout').id]);
    t.says(
      'Lead',
      [
        'delegate_to_dot',
        { dot: 'Scout', brief: 'Look for prices.', deliverable: 'A list.' },
      ],
      'Done.',
    );
    await t.say('Answer.', after());
    expect(t.results('delegate_to_dot')).toEqual([
      { started: false, error: text },
    ]);
    // The owner writes: it starts again.
    expect(await t.write('Writer', 'Three.')).toMatchObject({ left: 1 });
  });
});

describe('a later run of a routine', () => {
  it('begins a new chat, and goes on in it within the run', async () => {
    const t = quietDots();
    const task = t.store.createTask('Ask Writer.', { intervalSeconds: 3600 });
    t.workspace.bindTask(task.id, 'chat');
    const run = { source: 'task', ref: task.id };
    await t.write('Writer', 'Monday?', run);
    t.answer();
    const [one] = t.rows();
    await t.write('Writer', 'Sure?', { source: 'delegation', ref: one!.id });
    t.answer();
    expect(await t.write('Writer', 'Tuesday?', run)).toMatchObject({
      chat: 'new',
      note: expect.stringContaining('does not remember the earlier messages'),
    });
    const [, two, three] = t.rows();
    expect(two!.childThreadId).toBe(one!.childThreadId);
    expect(two!.work).toBe(one!.work);
    expect(three!.childThreadId).not.toBe(one!.childThreadId);
    expect(three!.work).not.toBe(one!.work);
  });
});

describe('check_delegation', () => {
  it('knows a message, and says what a running one waits for', async () => {
    const t = quietDots();
    await t.write('Writer');
    const [row] = t.rows();
    const look = async () => {
      t.says('Lead', ['check_delegation', { id: row!.id }], 'Done.');
      await t.say('How is it?');
      return t.results('check_delegation').at(-1);
    };
    expect(await look()).toEqual({ status: 'running' });
    t.workspace.setDotPaused(t.dot('Writer').id, true);
    expect(await look()).toEqual({
      status: 'running',
      waitsFor: 'Writer is paused. Tell the owner to resume it.',
    });
    t.answer();
    expect(await look()).toEqual({ status: 'done', result: 'Hi.' });
  });
});

describe('what the model is told', () => {
  const added = async (prepare: (t: Dots) => void, names = others) => {
    const t = talkingDots({ others: names, work: false });
    prepare(t);
    await t.say('Hello.');
    const { system, tools } = t.asked('Lead').at(-1)!;
    const from = system.indexOf(
      system.includes('You can write to these')
        ? 'You can write to these'
        : 'A Dot that you make',
    );
    const last = "Writing a Dot's name in your reply does not reach it.";
    return {
      system,
      tools,
      text: system.slice(from, system.indexOf(last) + last.length),
    };
  };

  it('is short, names who can be written to, and who only after the owner agrees', async () => {
    const { text, system, tools } = await added(
      (t) =>
        t.workspace.team.setDelegates(t.dot('Lead').id, [
          t.dot('Writer').id,
          t.dot('Scout').id,
        ]),
      ['Writer', 'Scout', 'Critic'],
    );
    expect(tools).toContain('message_dot');
    expect(text).toBe(
      "You can write to these Dots with message_dot: Writer (You are the Writer.); Scout (You are the Scout.). To these after the owner agrees: Critic. A bigger piece of work with one result goes to Writer, Scout with delegate_to_dot, with a clear brief and what to deliver. Writing a Dot's name in your reply does not reach it.",
    );
    expect(text.length).toBeLessThan(700);
    // Nothing is said twice.
    expect(system).not.toContain('You can hand work to teammate Dots');
    expect(system).toContain(
      "Do not send messages to people or purchase anything without explicit user authorization; writing to the owner's other Dots with message_dot is not such a message.",
    );
  });

  it('names twelve at most', async () => {
    const names = Array.from({ length: 15 }, (_, at) => `Dot ${at + 1}`);
    const { text } = await added(() => {}, names);
    expect(text).toContain('Dot 12 and 3 more.');
    expect(text).not.toContain('Dot 13');
  });

  it('is there before the first other Dot is, when the turn can make one', async () => {
    const { tools, text } = await added(() => {}, []);
    expect(tools).toContain('message_dot');
    expect(text).toContain('A Dot that you make can be written to');
    const none = await added(
      (t) => t.workspace.setManages(t.dot('Lead').id, []),
      [],
    );
    expect(none.tools).not.toContain('message_dot');
    expect(none.system).toContain(
      'Do not send messages to people or purchase anything without explicit user authorization. ',
    );
  });

  it('is not there at the last level, where nothing can be handed on', async () => {
    const t = quietDots({ config: { teamMaxDepth: 1 } });
    await t.write('Writer');
    const [row] = t.rows();
    await t.say(
      'Answer.',
      { source: 'delegation', ref: row!.id },
      row!.childThreadId,
    );
    expect(t.asked('Writer')[0]!.tools).not.toContain('message_dot');
  });
});

describe('the work that a turn belongs to', () => {
  const of = (
    messages: {
      id: string;
      role: string;
      metadata?: Args;
      toolCalls?: unknown;
    }[],
    rows: Partial<Delegation>[] = [],
    running?: Partial<Delegation>,
  ) =>
    workOfTurn({
      threadId: 't',
      runId: 'run',
      messages: messages as never,
      team: {
        runningIn: () => running as Delegation | undefined,
        get: (id) => rows.find((row) => row.id === id) as Delegation,
      },
      callOf: (ref) => (ref === 'card' ? 'call' : undefined),
    });
  const user = (id: string, metadata?: Args) => ({
    id,
    role: 'user',
    ...(metadata ? { metadata } : {}),
  });
  const asked = {
    id: 'a',
    role: 'assistant',
    toolCalls: [{ id: 'call', function: { name: 'x', arguments: '{}' } }],
  };
  const card = user('c', { source: 'approval', ref: 'card' });
  const rows = [
    { id: 'own', work: 'owner:t:1' },
    { id: 'auto', work: 'auto:t:1' },
    { id: 'old', work: null },
  ];

  it.each<[string, Parameters<typeof of>, string]>([
    ['the words of the owner', [[user('m')]], 'owner:t:run'],
    ['a yes of the owner', [[user('m'), asked, card]], 'owner:t:run'],
    [
      'a yes in a routine',
      [[user('m', { source: 'task' }), asked, card]],
      'auto:t:m',
    ],
    ['a routine', [[user('m', { source: 'task' })]], 'auto:t:m'],
    ['Slack or Telegram', [[user('m', { source: 'channel' })]], 'channel:t:m'],
    [
      'an answer',
      [[user('m', { source: 'delegation', ref: 'own' })], rows],
      'owner:t:1',
    ],
    [
      'an answer in the work of a routine',
      [[user('m', { source: 'delegation', ref: 'auto' })], rows],
      'auto:t:1',
    ],
    [
      'an answer from before messages were counted',
      [[user('m', { source: 'delegation', ref: 'old' })], rows],
      'auto:t:m',
    ],
    [
      'a yes after an answer',
      [[user('m', { source: 'delegation', ref: 'own' }), asked, card], rows],
      'owner:t:run',
    ],
    [
      'a yes to a card that is not known any more',
      [[user('m'), user('c', { source: 'approval', ref: 'gone' })]],
      'auto:t:run',
    ],
    [
      'the note after a call',
      [[user('m', { opendotsSource: 'voice_receipt' })]],
      'auto:t:run',
    ],
    [
      'a chat that works for another Dot',
      [[user('m')], [], { id: 'r', work: 'owner:p:9' }],
      'owner:p:9',
    ],
    [
      'the same, from before messages were counted',
      [[user('m')], [], { id: 'r', work: null }],
      'auto:t:r',
    ],
  ])('is right for %s', (_, input, work) => {
    expect(of(...input)).toBe(work);
  });
});
