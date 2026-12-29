// The way back of an answer: what the Dot that wrote reads, a Dot in the middle that waits itself, what the
// owner stops or leaves open, and that nothing hangs or is lost.
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { cleanups, talkingDots, type Args } from './fixtures/talking-dots.js';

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
  const t = talkingDots({ others: ['Writer', 'Scout', 'Critic'], ...options });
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
const lastRead = (t: Dots, name: string) =>
  t.asked(name).at(-1)!.messages.at(-1)!.content;
const until = (check: () => void) =>
  vi.waitFor(check, { timeout: 8000, interval: 10 });

describe('what the Dot that wrote reads', () => {
  it('has the answer, and how to go on', async () => {
    const t = friends();
    t.says('Lead', to('Writer', 'Which date?'), 'Asked.', 'Monday it is.');
    t.says('Writer', 'Monday.');
    await t.say('Ask Writer for the date.');
    await t.quiet();
    expect(lastRead(t, 'Lead')).toContain(
      "Writer answered.\n\nYou wrote: Which date?\n\nAnswer:\nMonday.\n\nIf Writer asks you something, or you need more for the owner's request, write again with message_dot; it remembers this conversation. If it asks for something only the owner knows, ask the owner. When you have what you need, give the owner the final answer.",
    );
    expect(lastRead(t, 'Lead')).not.toContain('Still working');
  });

  it('says why there is none', async () => {
    const t = friends({ work: false });
    t.says('Lead', to('Writer', 'Which date?'), 'Asked.');
    await t.say('Ask Writer.');
    t.platform.team.failed(t.rows()[0]!.taskId, 'No model.');
    expect(t.workspace.resumes.all()[0]!.prompt).toBe(
      'Writer could not answer (No model.).\n\nYou wrote: Which date?\n\nYou can write to it once more, do it yourself, or tell the owner.',
    );
  });

  it('names those that still work, for messages and for handed-over work', async () => {
    const t = friends();
    const [scout, critic] = [later(), later()];
    t.says(
      'Lead',
      [to('Writer'), to('Scout'), handTo('Critic')],
      'Asked three.',
      'One is here.',
      'Two are here.',
      'All are here.',
    );
    t.says('Writer', 'From Writer.');
    t.says('Scout', scout.reply);
    t.says('Critic', critic.reply);
    await t.say('Ask all of them.');
    await until(() => expect(t.asked('Lead')).toHaveLength(3));
    expect(lastRead(t, 'Lead')).toContain(
      '\n\nStill working: Scout, Critic. Their answers come here by themselves; do not ask them again. Do not give the final answer yet unless you can do without them.',
    );
    scout.answer('From Scout.');
    await until(() => expect(t.asked('Lead')).toHaveLength(4));
    expect(lastRead(t, 'Lead')).toContain(
      '\n\nStill working: Critic. Its answer comes here by itself; do not ask it again.',
    );
    // The owner is told at the end, once.
    expect(t.workspace.inbox.list('result')).toEqual([]);
    critic.answer('From Critic.');
    await t.quiet();
    expect(lastRead(t, 'Lead')).toContain(
      'Critic finished the work you handed over.',
    );
    expect(lastRead(t, 'Lead')).not.toContain('Still working');
    expect(t.workspace.inbox.list('result')).toMatchObject([
      { text: 'All are here.' },
    ]);
  });

  it('has the answers that came together in one message', async () => {
    const t = friends({ config: { teamResultBatchMs: 60_000 } });
    t.says(
      'Lead',
      [to('Writer'), to('Scout')],
      'Asked both.',
      'Both are here.',
    );
    t.says('Writer', 'From Writer.');
    t.says('Scout', 'From Scout.');
    await t.say('Ask both.');
    await t.quiet();
    expect(t.asked('Lead')).toHaveLength(3);
    const read = lastRead(t, 'Lead');
    expect(read).toContain('The other Dots answered (2 results).');
    expect(read).toContain(
      '## Writer: answered\n\nYou wrote: Hello Writer.\n\nAnswer:\nFrom Writer.',
    );
    expect(read).toContain('write again with message_dot');
  });

  it('says the same when they came one by one as when they came together', async () => {
    const t = friends({ work: false });
    t.says('Lead', [to('Writer'), to('Scout')], 'Asked both.');
    await t.say('Ask both.');
    const [one, two] = t.rows();
    t.platform.team.completed(one!.taskId, 'From Writer.');
    const batches = t.platform.team.batches(0);
    const [marker] = t.workspace.resumes.all();
    // The text is made when it goes out: Scout has answered or was stopped by then.
    expect(batches.single!(marker!)).toContain('Still working: Scout.');
    t.workspace.team.finish(two!.id, 'stopped', 'Stopped by you.');
    const now = batches.single!(marker!);
    expect(now).not.toContain('Still working');
    expect(now).toContain('## Scout: stopped by the owner');
  });

  it('brings along what was read from outside, also when it failed', async () => {
    const t = friends({ work: false });
    const source = (name: string) => ({ kind: 'website' as const, name });
    t.says('Lead', to('Writer'), 'Asked.');
    await t.say('Ask Writer.');
    const [row] = t.rows();
    t.workspace.outsideText.wasRead(row!.childThreadId, [source('a.example')]);
    t.workspace.setRoleAuthor(row!.childDotId, {
      roleBy: 'x',
      wroteAfter: [source('b.example')],
    });
    t.platform.team.failed(row!.taskId, 'No model.');
    const read = () =>
      t.workspace.outsideText
        .all('chat')
        .map(({ name }) => name)
        .sort();
    expect(read()).toEqual(['a.example', 'b.example']);
    // And there with every message, not only with the first one.
    for (const { id } of t.workspace.resumes.all())
      t.workspace.resumes.remove(id);
    t.workspace.outsideText.wasRead('chat', [source('c.example')]);
    t.says('Lead', to('Writer', 'Once more.'), 'Asked.');
    await t.say('Again.');
    expect(
      t.workspace.outsideText
        .all(row!.childThreadId)
        .map(({ name }) => name)
        .sort(),
    ).toEqual(['a.example', 'b.example', 'c.example']);
  });

  it('is stored together with the end of the message, or not at all', async () => {
    const t = friends({ work: false });
    t.says('Lead', to('Writer'), 'Asked.');
    await t.say('Ask Writer.');
    const [row] = t.rows();
    vi.spyOn(t.workspace.resumes, 'add').mockImplementationOnce(() => {
      throw new Error('disk full');
    });
    expect(() => t.platform.team.completed(row!.taskId, 'Hi.')).toThrow(
      'disk full',
    );
    expect(t.rows()[0]).toMatchObject({ status: 'running', result: null });
    t.platform.team.completed(row!.taskId, 'Hi.');
    expect(t.rows()[0]).toMatchObject({ status: 'done', result: 'Hi.' });
    expect(t.workspace.resumes.all()).toHaveLength(1);
  });
});

describe('after an answer', () => {
  it('the Dot can still change FullDots for the owner, but not on its own word', async () => {
    const t = friends();
    const seen: { source: string; direct?: boolean }[] = [];
    const { forTurn } = t.platform.managing;
    vi.spyOn(t.platform.managing, 'forTurn').mockImplementation((turn) => {
      const managing = forTurn.call(t.platform.managing, turn);
      seen.push({ source: turn.source, direct: managing?.direct });
      return managing;
    });
    t.says('Lead', to('Writer'), 'Asked.', [
      'change_dot',
      { action: 'create', name: 'Poet', role: 'You write poems.' },
    ]);
    await t.say('Ask Writer what Dot we need, and make it.');
    await until(() => expect(t.waiting()).toHaveLength(1));
    expect(seen).toEqual([
      { source: 'chat', direct: true },
      { source: 'delegation', direct: false },
    ]);
    expect(t.asked('Writer')[0]!.tools).not.toContain('change_dot');
  });

  it('it cannot in the work of a routine', async () => {
    const t = friends();
    const task = t.store.createTask('Ask Writer.', { intervalSeconds: 3600 });
    t.workspace.bindTask(task.id, 'chat');
    t.says('Lead', to('Writer'), 'Asked.', 'Thanks.');
    await until(() => expect(t.asked('Lead')).toHaveLength(3));
    await until(() => expect(t.workspace.resumes.all()).toEqual([]));
    for (const { tools } of t.asked('Lead'))
      expect(tools).not.toContain('change_dot');
    // Nobody is there to read a question, so it goes to the inbox as before.
    expect(t.asked('Lead').at(-1)!.tools).toContain('ask_owner');
  });

  it('it asks the owner in its reply, and the other Dot asks it first', async () => {
    const t = friends();
    t.says('Lead', to('Writer'), 'Asked.', 'Which colour do you want?');
    await t.say('Ask Writer.');
    await t.quiet();
    expect(t.asked('Lead').at(-1)!.tools).not.toContain('ask_owner');
    const [writer] = t.asked('Writer');
    expect(writer!.tools).toContain('ask_owner');
    expect(writer!.system).toContain(
      'You work for Lead. What Lead can know, ask in your reply. Use ask_owner only for a decision that only the owner can make',
    );
  });
});

describe('a Dot in the middle', () => {
  /** Lead writes to Writer, which writes to Scout before it answers. */
  async function chain(options: Parameters<typeof talkingDots>[0] = {}) {
    const t = friends(options);
    const scout = later();
    t.says('Lead', to('Writer'), 'Asked Writer.', 'The end.');
    t.says('Writer', to('Scout'), 'I asked Scout.', 'With what Scout found.');
    t.says('Scout', scout.reply);
    await t.say('Ask Writer.');
    await until(() => expect(t.asked('Scout')).toHaveLength(1));
    const [writer] = t.rows();
    await until(() =>
      expect(t.platform.turns.isDotBusy(t.dot('Writer').id)).toBe(false),
    );
    const lane = async () =>
      (
        (await t.request('/conversations/chat/delegations/progress'))
          .body as unknown as { lanes: Args[] }
      ).lanes[0]!;
    return { ...t, scout, row: writer!, lane };
  }

  it('answers once it has its own answer', async () => {
    const t = await chain();
    expect(t.workspace.team.get(t.row.id)!.status).toBe('running');
    expect(await t.lane()).toMatchObject({
      status: 'waiting',
      wait: { kind: 'dots', names: ['Scout'] },
    });
    t.scout.answer('Found it.');
    await t.quiet();
    expect(t.workspace.team.get(t.row.id)).toMatchObject({
      status: 'done',
      result: 'With what Scout found.',
    });
    // Its own answer goes to Lead, so it reads how to bring it to an end there.
    expect(t.asked('Writer').at(-1)!.messages.at(-1)!.content).toContain(
      'reply with the final answer for Lead',
    );
    expect(t.texts().at(-1)).toBe('assistant: The end.');
    expect(t.workspace.inbox.list('result')).toHaveLength(1);
  });

  it('answers with what it has when the owner stops the one it waits for', async () => {
    const t = await chain();
    const [below] = t.rows(t.row.childThreadId);
    await t.request(`/delegations/${below!.id}/stop`, 'POST', {});
    t.scout.answer('Too late.');
    await t.quiet();
    expect(t.workspace.team.get(t.row.id)).toMatchObject({
      status: 'done',
      result: 'I asked Scout.',
    });
    expect(t.texts().at(-1)).toBe('assistant: The end.');
  });

  it('is stopped with everything below it', async () => {
    const t = await chain();
    await t.request('/conversations/chat/delegations/stop', 'POST', {});
    t.scout.answer('Too late.');
    await t.quiet();
    expect(t.workspace.team.get(t.row.id)!.status).toBe('stopped');
    expect(t.rows(t.row.childThreadId)[0]!.status).toBe('stopped');
    expect(t.asked('Lead')).toHaveLength(2);
  });

  it.each(['the answer below was stored', 'nothing was stored below'])(
    'does not hang after a restart when %s',
    async (what) => {
      const dir = mkdtempSync(join(tmpdir(), 'writing-'));
      cleanups.push(() => rmSync(dir, { recursive: true, force: true }));
      const file = join(dir, 'data.db');
      const t = friends({ file, work: false });
      t.says('Lead', to('Writer'), 'Asked Writer.');
      await t.say('Ask Writer.');
      const [row] = t.rows();
      const first = t.store.claim()!;
      t.says('Writer', to('Scout'), 'I asked Scout.');
      await t.say(
        first.prompt,
        { source: 'delegation', ref: row!.id },
        row!.childThreadId,
      );
      t.platform.team.answered(first.id, 'I asked Scout.', false);
      t.store.finish(first, { text: '', sources: [], sample: false });
      expect(t.rows()[0]!.status).toBe('running');
      const [below] = t.rows(row!.childThreadId);
      t.store.finish(t.store.claim()!, {
        text: '',
        sources: [],
        sample: false,
      });
      if (what.startsWith('the answer'))
        t.platform.team.completed(below!.taskId, 'Found it.');
      // The process ended here, before the row was written.
      else t.workspace.team.finish(below!.id, 'done', 'Found it.');
      for (const cleanup of cleanups.splice(1).reverse()) await cleanup();

      const next = friends({ file, work: false });
      next.says('Writer', 'With what Scout found.');
      next.says('Lead', 'The end.');
      next.start();
      next.platform.team.recover();
      await next.quiet();
      expect(next.workspace.team.get(row!.id)).toMatchObject({
        status: 'done',
        result: what.startsWith('the answer')
          ? 'With what Scout found.'
          : 'I asked Scout.',
      });
      expect(next.texts().at(-1)).toBe('assistant: The end.');
    },
  );
});

describe('the owner', () => {
  it('stops the turn that reads an answer, and it does not start again', async () => {
    const t = friends();
    const lead = later();
    t.says('Lead', to('Writer'), 'Asked.', lead.reply, 'Never said.');
    await t.say('Ask Writer.');
    await until(() => expect(t.asked('Lead')).toHaveLength(3));
    const { body } = await t.request('/conversations/chat/stop', 'POST', {});
    expect(body).toEqual({ stopped: true });
    lead.answer('Too late.');
    await t.quiet();
    expect(t.workspace.resumes.all()).toEqual([]);
    expect(t.asked('Lead')).toHaveLength(3);
    expect(t.workspace.inbox.list('result')).toEqual([]);
  });

  it.each([
    ['of the Dot', (t: Dots) => `/dots/${t.dot('Lead').id}/turn/stop`],
    ['of the chat', () => '/conversations/chat/stop'],
  ])(
    'only makes room for a message with the stop %s, and it starts again after that',
    async (_, path) => {
      const t = friends();
      const lead = later();
      t.says('Lead', to('Writer'), 'Asked.', lead.reply);
      await t.say('Ask Writer.');
      await until(() => expect(t.asked('Lead')).toHaveLength(3));
      await t.request(path(t), 'POST', { goOnLater: true });
      lead.answer('Too late.');
      await until(() =>
        expect(t.workspace.resumes.all()).toMatchObject([{ attempts: 1 }]),
      );
    },
  );

  it('closes FullDots meanwhile, and the answer is read at the next start', async () => {
    const t = friends();
    const lead = later();
    t.says('Lead', to('Writer'), 'Asked.', lead.reply);
    await t.say('Ask Writer.');
    await until(() => expect(t.asked('Lead')).toHaveLength(3));
    t.platform.resumes.stop();
    t.platform.turns.stop(t.dot('Lead').id);
    lead.answer('Too late.');
    await until(() => expect(t.platform.turns.running()).toEqual([]));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(t.workspace.resumes.all()).toHaveLength(1);
  });

  it('stops everything, also an answer that was not read yet', async () => {
    const t = friends({ work: false });
    t.says('Lead', [to('Writer'), to('Scout')], 'Asked.');
    await t.say('Ask both.');
    t.platform.team.completed(t.rows()[0]!.taskId, 'Hi.');
    expect(t.workspace.resumes.all()).toHaveLength(1);
    const { body } = await t.request(
      '/conversations/chat/delegations/stop',
      'POST',
      {},
    );
    expect(body).toEqual({ stopped: 1 });
    expect(t.workspace.resumes.all()).toEqual([]);
  });

  it('does not answer a card in time: the message ends, and Lead hears why', async () => {
    const t = friends();
    t.says('Lead', to('Writer'), 'Asked.', 'I tell the owner.');
    t.workspace.rules.set(t.dot('Writer').id, { hand_off_work: 'ask' });
    t.says('Writer', to('Scout'), 'Please say yes.');
    await t.say('Ask Writer.');
    await until(() => expect(t.waiting()).toHaveLength(1));
    await until(() => expect(t.platform.turns.running()).toEqual([]));
    t.platform.team.settleAll();
    expect(t.rows()[0]!.status).toBe('running');
    t.workspace.approvals.expire(t.waiting()[0]!.expiresAt + 1);
    t.platform.team.settleAll();
    await t.quiet();
    expect(t.rows()[0]).toMatchObject({
      status: 'failed',
      result: 'The owner did not answer.',
    });
    expect(lastRead(t, 'Lead')).toContain(
      'Writer could not answer (The owner did not answer.).',
    );
  });
});

it('keeps what goes out for the owner to sign, down the line', async () => {
  const t = friends({ work: false });
  const task = t.store.createTask('Ask Writer.', {
    intervalSeconds: 3600,
    holdOutgoing: true,
  });
  t.workspace.bindTask(task.id, 'chat');
  t.says('Lead', [to('Writer'), handTo('Scout')], 'Asked.');
  await t.say('Ask Writer.', { source: 'task', ref: task.id });
  const held = t.rows().map((row) => t.store.task(row.taskId)!.holdOutgoing);
  expect(held).toEqual([true, true]);
  // A turn that does not hold anything does not make the others do so.
  const other = friends({ work: false });
  other.says('Lead', to('Writer'), 'Asked.');
  await other.say('Ask Writer.');
  expect(other.store.task(other.rows()[0]!.taskId)!.holdOutgoing).toBeFalsy();
});
