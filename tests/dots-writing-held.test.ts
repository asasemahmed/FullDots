// Messages between Dots that cannot be read at once: the chat of the two is still in use, research is off, or
// the owner is in a call.
import { describe, expect, it, vi } from 'vitest';
import { laneView } from '../src/client/lanes/lane-model.js';
import { VoiceService } from '../src/server/voice.js';
import type { LaneProgress } from '../src/shared/lanes.js';
import { talkingDots, type Args } from './fixtures/talking-dots.js';

type Dots = ReturnType<typeof talkingDots>;
const to = (message: string): [string, Args] => [
  'message_dot',
  { dot: 'Writer', message },
];
const hand: [string, Args] = [
  'delegate_to_dot',
  { dot: 'Writer', brief: 'Work for Writer.', deliverable: 'A list.' },
];
function pair(options: Parameters<typeof talkingDots>[0] = {}) {
  const t = talkingDots(options);
  t.workspace.team.setDelegates(t.dot('Lead').id, [t.dot('Writer').id]);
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

describe('a task that comes when a turn has just ended in the same chat', () => {
  it('waits for it: the next message is read after the turn of the owner', async () => {
    const t = pair();
    t.says('Lead', to('One?'), 'Asked.', 'Thanks.');
    t.says('Writer', 'First.');
    await t.say('Ask Writer.');
    await t.quiet();
    const child = t.rows()[0]!.childThreadId;
    const own = later();
    t.says('Writer', own.reply, 'Second.');
    const turn = t.say('Something of mine.', {}, child);
    await until(() => expect(t.asked('Writer')).toHaveLength(2));
    t.says('Lead', to('Two?'), 'Asked again.', 'Thanks again.');
    await t.say('Ask once more.');
    own.answer('For you.');
    await turn;
    await t.quiet();
    expect(t.rows()[1]).toMatchObject({ status: 'done', result: 'Second.' });
    expect(t.texts(child).join('\n')).toContain('Two?');
    expect(t.texts().at(-1)).toBe('assistant: Thanks again.');
  });

  it('waits for it: a routine runs after the answer that is read there', async () => {
    const t = pair();
    const lead = later();
    t.says('Lead', to('One?'), 'Asked.', lead.reply, 'The routine.');
    await t.say('Ask Writer.');
    await until(() => expect(t.asked('Lead')).toHaveLength(3));
    const task = t.store.createTask('Look around.');
    t.workspace.bindTask(task.id, 'chat');
    lead.answer('Thanks.');
    await t.quiet();
    expect(t.store.task(task.id)).toMatchObject({
      status: 'completed',
      error: null,
    });
    expect(t.texts().at(-1)).toBe('assistant: The routine.');
  });
});

describe('with research switched off in Settings', () => {
  const OFF =
    'Research is switched off in Settings, and work between Dots needs it. Tell the owner.';
  const lane = async (t: Dots) =>
    (
      (await t.request('/conversations/chat/delegations/progress'))
        .body as unknown as { lanes: LaneProgress[] }
    ).lanes[0]!;

  it.each([
    ['message_dot', to('One?'), `Not sent. ${OFF}`],
    ['delegate_to_dot', hand, `Not handed over. ${OFF}`],
  ])('%s says that nothing goes out, and why', async (tool, call, error) => {
    const t = pair({ work: false });
    t.store.updateSettings({ researchAllowed: false });
    t.says('Lead', call, 'I tell the owner.');
    await t.say('Ask Writer.');
    expect(t.results(tool)).toEqual([{ started: false, error }]);
    expect(t.rows()).toEqual([]);
  });

  it('what was sent before says what it waits for, and goes on after that', async () => {
    const t = pair({ work: false });
    t.says('Lead', to('One?'), 'Asked.');
    await t.say('Ask Writer.');
    t.store.updateSettings({ researchAllowed: false });
    const shown = await lane(t);
    expect(shown).toMatchObject({
      status: 'waiting',
      wait: { kind: 'research' },
    });
    expect(laneView(shown, 'Writer').line).toBe(
      'Waiting: Public-page research is off in Settings',
    );
    const [row] = t.rows();
    t.says('Lead', ['check_delegation', { id: row!.id }], 'It waits.');
    await t.say('How is it going?');
    expect(t.results('check_delegation')).toEqual([
      { status: 'running', waitsFor: OFF },
    ]);
    t.store.updateSettings({ researchAllowed: true });
    expect(await lane(t)).toMatchObject({ status: 'queued', wait: null });
  });

  it('Try again says it too', async () => {
    const t = pair({ work: false });
    t.says('Lead', to('One?'), 'Asked.');
    await t.say('Ask Writer.');
    const [row] = t.rows();
    t.platform.team.failed(row!.taskId, 'No model.');
    t.store.updateSettings({ researchAllowed: false });
    expect(
      await t.request(`/delegations/${row!.id}/retry`, 'POST', {}),
    ).toEqual({
      status: 409,
      body: {
        error:
          'Public-page research is off in Settings, and work between Dots needs it. Switch it on first.',
      },
    });
    expect(t.rows()).toHaveLength(1);
  });
});

describe('in a call', () => {
  const OFFER = 'v=0\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111';
  /** The owner calls Lead, who writes to Writer for them. */
  async function calling() {
    const t = pair({
      config: { voiceKey: 'fixture', voiceModel: 'voice-model' },
    });
    const voice = new VoiceService(t.platform, async (url) =>
      String(url).endsWith('/hangup')
        ? new Response(null, { status: 200 })
        : new Response(OFFER, {
            headers: { location: '/v1/realtime/calls/rtc_test' },
          }),
    );
    const { id } = await voice.begin(
      'chat',
      OFFER,
      new AbortController().signal,
    );
    voice.activate(id);
    t.says('Lead', to('Three ideas?'), 'I asked Writer.');
    t.says('Writer', 'Red, green, blue.');
    await voice.compute(id, 'one', 'Ask Writer for three ideas.');
    await until(() => expect(t.rows()[0]!.status).toBe('done'));
    await until(() => expect(t.platform.turns.running()).toEqual([]));
    return { ...t, voice, call: id };
  }

  it('the answer comes after the call, as the owner was told', async () => {
    const t = await calling();
    expect(t.results('message_dot')[0]!.note).toContain(
      'The answer comes in the chat after the call',
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(t.asked('Lead')).toHaveLength(2);
    t.says('Lead', 'It is noon.', 'We spoke.', 'Three ideas are here.');
    expect(await t.voice.compute(t.call, 'two', 'What time is it?')).toBe(
      'It is noon.',
    );
    const ended = await t.voice.end(t.call, 'You: ideas, please.');
    expect(ended.error).toBeNull();
    await t.quiet();
    expect(t.texts().slice(-4)).toEqual([
      expect.stringContaining('You: ideas, please.'),
      'assistant: We spoke.',
      expect.stringContaining('Red, green, blue.'),
      'assistant: Three ideas are here.',
    ]);
  });

  it('the note about the call comes first, also when the owner hangs up while Lead works', async () => {
    const t = await calling();
    const lead = later();
    t.says('Lead', lead.reply, 'We spoke.', 'Three ideas are here.');
    const two = t.voice
      .compute(t.call, 'two', 'What time is it?')
      .catch(() => {});
    await until(() => expect(t.asked('Lead')).toHaveLength(3));
    const end = t.voice.end(t.call, 'You: ideas, please.');
    lead.answer('Too late.');
    expect((await end).error).toBeNull();
    await two;
    await t.quiet();
    expect(t.texts().slice(-4)).toEqual([
      expect.stringContaining('You: ideas, please.'),
      'assistant: We spoke.',
      expect.stringContaining('Red, green, blue.'),
      'assistant: Three ideas are here.',
    ]);
  });

  it('a card that the owner answers goes on, and does not wait behind the answer', async () => {
    const t = await calling();
    expect(t.workspace.resumes.all()).toMatchObject([{ kind: 'delegation' }]);
    const card = t.platform.approvals.request({
      threadId: 'chat',
      dotId: t.dot('Lead').id,
      toolCallId: 'c',
      tool: 'request_approval',
      argsHash: null,
      summary: 'Go on',
      argsRedacted: '',
    });
    t.says('Lead', 'I go on.');
    t.platform.approvals.decide(card.id, 'approve');
    await until(() => expect(t.texts().at(-1)).toBe('assistant: I go on.'));
    expect(t.workspace.resumes.all()).toMatchObject([{ kind: 'delegation' }]);
    await t.voice.end(t.call, '');
    await t.quiet();
  });

  it('that a crash cut off, nothing waits for it after the next start', async () => {
    const t = pair({ work: false });
    const { id } = t.workspace.createCall('chat');
    t.workspace.setCall(id, 'active', '');
    expect(t.workspace.hasLiveCall('chat')).toBe(true);
    await t.platform.start();
    expect(t.workspace.hasLiveCall('chat')).toBe(false);
    expect(t.workspace.call(id)).toMatchObject({
      status: 'failed',
      error: 'FullDots stopped during this call.',
      endedAt: expect.any(Number),
    });
  });
});
