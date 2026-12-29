// The lanes of messages: several of them share one chat, and each lane shows only its own.
import { describe, expect, it, vi } from 'vitest';
import { buildTranscriptItems } from '../src/client/chat-turns.js';
import { handOffCalls, laneView } from '../src/client/lanes/lane-model.js';
import { lineOf } from '../src/server/receipt/lines.js';
import { taskSchedule, taskTitle } from '../src/client/TaskPresentation.js';
import { redactArgs } from '../src/server/approvals.js';
import type { LaneProgress } from '../src/shared/lanes.js';
import { toolStepLabel } from '../src/shared/step-label.js';
import { talkingDots, type Args } from './fixtures/talking-dots.js';

type Dots = ReturnType<typeof talkingDots>;
const to = (message: string): [string, Args] => [
  'message_dot',
  { dot: 'Writer', message },
];
const until = (check: () => void) =>
  vi.waitFor(check, { timeout: 8000, interval: 10 });
const lanes = async (t: Dots) =>
  (
    (await t.request('/conversations/chat/delegations/progress'))
      .body as unknown as { lanes: LaneProgress[] }
  ).lanes;

/** Lead has the answer to its first message, and its second one is stored. */
async function twice(options: Parameters<typeof talkingDots>[0] = {}) {
  const t = talkingDots(options);
  t.workspace.team.setDelegates(t.dot('Lead').id, [t.dot('Writer').id]);
  return t;
}
/** The first message was answered, the second one waits to be worked on. */
async function second() {
  const t = await twice({ work: false });
  t.says('Lead', to('One?'), 'Asked.');
  await t.say('Ask Writer.');
  t.says('Writer', 'The first answer.');
  const [row] = t.rows();
  const claim = t.store.claim()!;
  const text = await t.say(
    claim.prompt,
    { source: 'delegation', ref: row!.id },
    row!.childThreadId,
  );
  t.platform.team.answered(claim.id, text, false);
  t.store.finish(claim, { text, sources: [], sample: false });
  for (const { id } of t.workspace.resumes.all())
    t.workspace.resumes.remove(id);
  t.says('Lead', to('Two?'), 'Asked again.');
  await t.say('Ask once more.');
  return { ...t, child: row!.childThreadId };
}

describe('the lanes of two messages in one chat', () => {
  it('say that they are messages, with what was written and answered', async () => {
    const t = await second();
    const [one, two] = await lanes(t);
    expect(one).toMatchObject({
      origin: 'message',
      brief: 'One?',
      deliverable: '',
      status: 'done',
      result: 'The first answer.',
      preview: ['The first answer.'],
    });
    expect(two).toMatchObject({
      origin: 'message',
      childThreadId: one!.childThreadId,
      brief: 'Two?',
      status: 'queued',
      // Not the words and the tokens of the first one.
      preview: [],
      tokens: null,
      result: null,
      runId: null,
    });
  });

  it('show what runs on the one that runs', async () => {
    const t = await second();
    let answer = (_: string) => {};
    t.says(
      'Writer',
      () => new Promise<string>((resolve) => (answer = resolve)),
    );
    const [, row] = t.rows();
    const claim = t.store.claim()!;
    const turn = t.say(
      claim.prompt,
      { source: 'delegation', ref: row!.id },
      t.child,
    );
    await until(() => expect(t.asked('Writer')).toHaveLength(2));
    const [one, two] = await lanes(t);
    expect(one).toMatchObject({ status: 'done', runId: null });
    expect(two).toMatchObject({
      status: 'working',
      step: 'Thinking',
      runId: expect.any(String),
    });
    answer('The second answer.');
    const text = await turn;
    t.platform.team.answered(claim.id, text, false);
    expect(await lanes(t)).toMatchObject([
      { preview: ['The first answer.'] },
      { status: 'done', preview: ['The second answer.'] },
    ]);
  });
});

describe('Stop on a message', () => {
  it('takes back what the owner was asked there, so that the next one is free', async () => {
    const t = await second();
    const [, row] = t.rows();
    const { childThreadId: threadId, childDotId: dotId } = row!;
    const cancel = vi
      .spyOn(t.platform.computers, 'cancelOwnerControl')
      .mockResolvedValue(undefined as never);
    const card = t.workspace.approvals.create({
      threadId,
      dotId,
      toolCallId: 'c',
      tool: 'computer_exec',
      argsHash: 'h',
      summary: 'Run it',
      argsRedacted: 'ls',
      ttlMs: 60_000,
    });
    t.platform.inbox.ask({ dotId, threadId, question: 'Which one?' });
    const step = t.workspace.handoffs.create({
      threadId,
      dotId,
      kind: 'credential',
      reason: 'Sign in',
    });
    expect(t.platform.waitsForOwner(threadId)).toBe(true);
    await t.request(`/delegations/${row!.id}/stop`, 'POST', {});
    expect(t.platform.waitsForOwner(threadId)).toBe(false);
    expect(t.workspace.approvals.get(card.id)!.status).toBe('expired');
    expect(t.workspace.handoffs.get(step.id)!.status).toBe('dismissed');
    expect(cancel).toHaveBeenCalledWith(dotId);
    // Nothing goes on there, and the old card can do nothing any more.
    expect(t.workspace.resumes.all()).toEqual([]);
    expect(
      (
        await t.request(`/approvals/${card.id}`, 'POST', {
          decision: 'approve',
        })
      ).status,
    ).toBeGreaterThanOrEqual(400);
    t.says('Lead', to('Three?'), 'Asked.');
    await t.say('Ask once more.');
    expect(t.rows()).toHaveLength(3);
    expect(t.rows()[2]!.childThreadId).toBe(threadId);
    expect(t.store.claim()?.id).toBe(t.rows()[2]!.taskId);
  });
});

describe('Try again on a message', () => {
  const retry = (t: Dots, id: string) =>
    t.request(`/delegations/${id}/retry`, 'POST', {});

  it('sends the same words in the same chat', async () => {
    const t = await second();
    const [, row] = t.rows();
    await t.request(`/delegations/${row!.id}/stop`, 'POST', {});
    expect((await retry(t, row!.id)).status).toBe(201);
    const again = t.rows()[2]!;
    expect(again).toMatchObject({
      retryOf: row!.id,
      origin: 'message',
      brief: 'Two?',
      childThreadId: t.child,
      work: row!.work,
      status: 'running',
    });
    expect(t.store.task(again.taskId)!.prompt).toContain(
      'Lead writes to you:\n\nTwo?',
    );
  });

  it('is refused for an old one when a newer one followed', async () => {
    const t = await second();
    const [, row] = t.rows();
    t.platform.team.failed(row!.taskId, 'No model.');
    t.says('Lead', to('Three?'), 'Asked.');
    await t.say('Ask once more.');
    const { status, body } = await retry(t, row!.id);
    expect(status).toBe(409);
    expect(body).toEqual({
      error:
        'A newer message followed in this conversation. Ask for it again in the chat instead.',
    });
  });

  it('needs the yes that is behind it, unless the click is one', async () => {
    const t = await second();
    const lead = t.dot('Lead').id;
    t.workspace.team.setDelegates(lead, []);
    const [, row] = t.rows();
    t.platform.team.failed(row!.taskId, 'No model.');
    expect(await retry(t, row!.id)).toMatchObject({
      status: 409,
      body: { error: expect.stringContaining('Let Lead ask you again') },
    });
    t.workspace.rules.set(lead, { hand_off_work: 'ask' });
    expect((await retry(t, row!.id)).status).toBe(201);
  });

  it('is the only way: the old task does not run again by itself', async () => {
    const t = await second();
    const [one] = t.rows();
    const { status, body } = await t.request(
      `/tasks/${one!.taskId}/actions`,
      'POST',
      { action: 'run' },
    );
    expect(status).toBe(409);
    expect(body).toEqual({
      error:
        'This was work for another Dot, and it is over. Ask for it again in the chat it came from.',
    });
    expect(t.store.task(one!.taskId)!.status).toBe('completed');
  });
});

describe('the words for a message', () => {
  const call = (args: Args) => ({
    id: 'c1',
    type: 'function' as const,
    function: { name: 'message_dot', arguments: JSON.stringify(args) },
  });
  const args = { dot: 'id-1', message: 'Hello.' };

  it('are there on the card, in the receipt, as a step and in the band', () => {
    expect(redactArgs('message_dot', args)).toBe('write to id-1: Hello.');
    expect(toolStepLabel('message_dot')).toBe('Writing to another Dot');
    expect(
      lineOf({
        tool: 'message_dot',
        args,
        result: { started: true, to: 'Writer' },
        ok: true,
      }),
    ).toMatchObject({ text: 'Wrote to “Writer”' });
    expect(
      handOffCalls(
        [call(args)],
        new Map([
          ['c1', JSON.stringify({ started: true, id: 'd1', to: 'Writer' })],
        ]),
      ),
    ).toEqual([
      {
        callId: 'c1',
        to: 'Writer',
        message: true,
        brief: 'Hello.',
        id: 'd1',
        pending: false,
      },
    ]);
    expect(
      laneView(
        {
          status: 'waiting',
          wait: { kind: 'dots', names: ['Scout', 'Critic'] },
        } as LaneProgress,
        'Writer',
      ).line,
    ).toBe('Waits for Scout, Critic');
  });

  it('are what the task list shows', async () => {
    const t = await second();
    const task = t.store.task(t.rows()[1]!.taskId)!;
    expect(taskTitle(task)).toBe('Two?');
    expect(taskSchedule(task)).toBe('Message from Lead');
  });

  it('are only on the card while the owner has not agreed', () => {
    const items = buildTranscriptItems(
      [
        { id: 'u', role: 'user', content: 'Ask Writer.' },
        { id: 'a', role: 'assistant', content: '', toolCalls: [call(args)] },
        {
          id: 't',
          role: 'tool',
          toolCallId: 'c1',
          content: JSON.stringify({
            status: 'pending_approval',
            approvalId: 'ap',
            summary: 'Lead wants to write to Writer',
            exact: 'Hello.',
          }),
        },
      ] as never,
      [],
    );
    const kinds = items.map(({ kind }) => kind);
    expect(kinds).toContain('approval');
    expect(kinds).not.toContain('band');
  });
});
