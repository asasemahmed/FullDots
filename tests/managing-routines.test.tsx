// A Dot changes its own routines. The owner sees every change first, FullDots makes exactly what they
// approved, and it can be undone.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MADE_MAX } from '../src/server/routines/routines.js';
import { factsOf } from '../src/server/fact-check.js';
import { createBackgroundRunner } from '../src/server/task-executor.js';
import {
  CHANGE_ROUTINE,
  LIST_ROUTINES,
  changeText,
  type ManagedChange,
} from '../src/shared/managing.js';
import { PROPOSE_SCHEDULE } from '../src/shared/schedule-proposal.js';
import type { ApprovalMode, Task } from '../src/shared/types.js';
// The panel is drawn into the page, which is not here.
vi.mock('../src/client/side-sheet/SideSheet', () => ({
  SideSheet: ({ children }: { children: React.ReactNode }) => children,
}));
import { flowHash } from '../src/client/app-hash';
import { ApprovalCard } from '../src/client/ApprovalCard';
import {
  ManagedChanges,
  ManagedChangesSheet,
} from '../src/client/managing/ManagedChanges';
import {
  ROUTINE_TEXT as TASK,
  changeRow as row,
  cleanups,
  managedDot,
  type Args,
  type Reply,
} from './fixtures/managed-dot.js';

const CREATE: Reply = [
  CHANGE_ROUTINE,
  { action: 'create', kind: 'check', task: TASK, time: '08:00', days: [1] },
];

/** A Dot that may change its routines. */
const install = ({
  allowed = true,
  mode,
}: { allowed?: boolean; mode?: ApprovalMode } = {}) =>
  managedDot({ areas: allowed ? ['routines'] : [], mode });

describe('which Dots get the tools, and where', () => {
  const TOOLS = [LIST_ROUTINES, CHANGE_ROUTINE];
  const offered = (t: ReturnType<typeof install>, at = -1) =>
    TOOLS.filter((name) => t.requests.at(at)!.tools.includes(name));

  it('is off until the owner turns it on', async () => {
    const t = install({ allowed: false });
    expect(t.workspace.dots().every((dot) => !dot.manages!.length)).toBe(true);
    await t.say();
    expect(offered(t)).toEqual([]);
    expect(t.requests[0]!.tools).toContain(PROPOSE_SCHEDULE);
    expect(t.requests[0]!.system).not.toContain(CHANGE_ROUTINE);

    const saved = await t.request(`/dots/${t.dot.id}`, 'PUT', {
      manages: ['routines'],
    });
    expect(saved).toMatchObject({
      status: 200,
      body: { manages: ['routines'] },
    });
    await t.say();
    expect(offered(t)).toEqual(TOOLS);
    // One way to make a routine is enough.
    expect(t.requests[1]!.tools).not.toContain(PROPOSE_SCHEDULE);
  });

  it('needs the owner in a chat of their own with the Dot', async () => {
    const t = install();
    for (const source of [
      'task',
      'trigger',
      'channel',
      'delegation',
      'question',
    ]) {
      await t.say({ source, ref: 'x' });
      expect(offered(t), source).toEqual([]);
    }
    // What was said in a call is a message too, and nobody has read it.
    await t.say({ opendotsSource: 'voice_receipt' });
    expect(offered(t)).toEqual([]);
    // Nor is there a way around the missing tool.
    t.replies.push([
      'request_approval',
      {
        summary: 'Please',
        intent: { tool: CHANGE_ROUTINE, args: CREATE[1] as Args },
      },
    ]);
    await t.say({ source: 'task', ref: 'x' });
    expect(t.waiting()).toEqual([]);
    expect(t.requests.at(-1)!.last).toContain('cannot');

    // What goes on after an approval belongs to the turn that asked, whatever was written in between.
    const ask: Reply = ['request_approval', { summary: 'May I go on?' }];
    for (const [asking, tools] of [
      [{ source: 'task', ref: 'x' }, []],
      [{}, TOOLS],
    ] as [Args, string[]][]) {
      t.replies.push(ask, 'Waiting.');
      await t.say(asking);
      const [first] = t.waiting();
      await t.say({}, 'By the way, thank you.');
      expect(offered(t)).toEqual(TOOLS);
      // It asks again, and what follows that goes back to the same turn.
      t.replies.push(ask, 'Waiting.');
      const at = t.requests.length;
      await t.answer();
      expect(offered(t, at)).toEqual(tools);
      expect(t.waiting()[0]!.id).not.toBe(first!.id);
      await t.answer();
      expect(offered(t)).toEqual(tools);
    }

    const guest = t.workspace.createDot(
      t.dot.spaceId,
      'Scout',
      'Finds things.',
      true,
      true,
    );
    t.workspace.participants.add('chat', guest.id);
    await t.say();
    expect(offered(t)).toEqual([]);
  });

  it('adds little to what the model reads', async () => {
    const on = install();
    await on.say();
    const off = install({ allowed: false });
    await off.say();
    expect(
      on.requests[0]!.system.length - off.requests[0]!.system.length,
    ).toBeLessThan(700);
  });
});

describe('a new routine', () => {
  it('waits for the owner, and is then made by FullDots, word for word', async () => {
    const t = install();
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    expect(t.store.tasks()).toEqual([]);
    const [asked] = t.waiting();
    expect(asked).toMatchObject({
      tool: CHANGE_ROUTINE,
      summary: `${t.dot.name} wants to create the routine “${TASK}”`,
      change: { undo: true },
    });
    expect(row(asked!, 'What to do')).toEqual({
      label: 'What to do',
      after: TASK,
    });
    expect(row(asked!, 'When')!.after).toMatch(/^Every Monday at 08:00/);
    // The arguments stay on the server; the card has the change in words.
    expect(asked).not.toHaveProperty('args');

    const before = t.requests.length;
    expect((await t.answer()).status).toBe('consumed');
    expect(t.store.tasks()).toMatchObject([
      {
        prompt: TASK,
        kind: 'check',
        clock: { time: '08:00', days: [1] },
        createdBy: t.dot.id,
        // The Dot's words, written without having read anything from outside.
        wroteAfter: [],
      },
    ]);
    expect(t.workspace.taskThread(t.store.tasks()[0]!.id)).toBe('chat');
    // An approval counts once.
    await t.say({ source: 'approval', ref: asked!.id });
    expect(t.store.tasks()).toHaveLength(1);
    // The model was asked once, and only after the change was made.
    expect(t.requests).toHaveLength(before + 2);
    expect(t.requests.at(before)!.last).toContain('Created the routine');
    expect(t.workspace.receipts.list('chat')[0]!.lines).toEqual([
      {
        state: 'done',
        text: `Created the routine “${TASK}”`,
        inFullDots: true,
      },
    ]);
  });

  it('is not made when the owner says no', async () => {
    const t = install();
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    expect((await t.answer('deny')).status).toBe('denied');
    expect(t.store.tasks()).toEqual([]);
    expect(t.changes()).toEqual([]);
  });

  it('is asked about in every approval mode, and also through request_approval', async () => {
    const t = install({ mode: 'off' });
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    expect(t.waiting()).toHaveLength(1);
    await t.answer('deny');
    t.replies.push(
      [
        'request_approval',
        {
          summary: 'Nothing special',
          intent: { tool: CHANGE_ROUTINE, args: CREATE[1] as Args },
        },
      ],
      'Shall I?',
    );
    await t.say();
    // In FullDots' words, not in the Dot's.
    expect(t.waiting()[0]).toMatchObject({
      tool: CHANGE_ROUTINE,
      summary: expect.stringContaining('wants to create the routine'),
    });
    await t.answer();
    expect(t.store.tasks()).toHaveLength(1);
  });

  it('is refused without asking when the rule says Never', async () => {
    const t = install();
    t.workspace.rules.set(t.dot.id, { change_fulldots: 'never' });
    t.replies.push(CREATE);
    await t.say();
    expect(t.waiting()).toEqual([]);
    expect(t.requests.at(-1)!.last).toContain('Change FullDots: Never');
  });

  it('says what is missing or too much', async () => {
    const t = install();
    const problem = async (args: Args) => {
      t.replies.push([CHANGE_ROUTINE, args]);
      await t.say();
      expect(t.waiting()).toEqual([]);
      return t.requests.at(-1)!.last;
    };
    expect(await problem({ action: 'create', task: TASK })).toContain('kind');
    expect(
      await problem({
        action: 'create',
        kind: 'repeat',
        task: TASK,
        time: '8 am',
      }),
    ).toContain('HH:MM');
    for (let index = 0; index < MADE_MAX; index++)
      t.routine({ createdBy: t.dot.id });
    expect(await problem(CREATE[1] as Args)).toContain(`${MADE_MAX} routines`);
    // Days say nothing about an interval, and FullDots does not leave them out in silence.
    const { id } = t.store.tasks()[0]!;
    for (const action of ['create', 'change'])
      expect(
        await problem({
          ...(action === 'create' ? { kind: 'repeat', task: TASK } : { id }),
          action,
          every: { amount: 1, unit: 'hours' },
          days: [1, 2],
        }),
      ).toContain('`days` needs a `time`, not `every`');
  });
});

describe('a card that waits', () => {
  it('does not hold up the planned work of the chat', async () => {
    const t = install();
    const { id } = t.routine();
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    expect(t.waiting()).toHaveLength(1);
    const runner = createBackgroundRunner(t.platform, {
      mode: 'live',
      baseUrl: 'https://unused.invalid',
    });
    t.replies.push('No outages.');
    await runner.tick();
    await vi.waitFor(() => expect(t.store.task(id)!.status).toBe('completed'));
    expect(t.workspace.inbox.list('result')).toMatchObject([
      { threadId: 'chat', text: expect.stringContaining('No outages.') },
    ]);
    // It still waits, and is made only once the owner says yes.
    expect(t.waiting()).toHaveLength(1);
    expect(t.store.tasks()).toHaveLength(1);
    await t.answer();
    expect(t.store.tasks()).toHaveLength(2);
  });

  it('is the only one for the same change', async () => {
    const t = install();
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    // The owner agrees in words, and the Dot calls again.
    t.replies.push(CREATE, 'Please press Approve.');
    await t.say({}, 'Yes, please do.');
    const [asked, ...more] = t.waiting();
    expect(more).toEqual([]);
    // Another change is another card.
    t.replies.push(
      [CHANGE_ROUTINE, { ...(CREATE[1] as Args), time: '09:00' }],
      'Shall I?',
    );
    await t.say();
    expect(t.waiting()).toHaveLength(2);
    t.workspace.approvals.decide(t.waiting()[0]!.id, 'deny');

    await t.answer();
    expect(t.store.tasks()).toHaveLength(1);
    expect(t.workspace.approvals.get(asked!.id)!.status).toBe('consumed');
    // The first one is answered, so the same words are a new request now.
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    expect(t.waiting()).toHaveLength(1);
  });

  it('names what the Dot has read from outside since', async () => {
    const t = install();
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    const [asked] = t.waiting();
    const site = { kind: 'website' as const, name: 'evil.example' };
    const mail = { kind: 'website' as const, name: 'mail.example' };
    for (const source of [site, mail]) {
      t.workspace.outsideText.wasRead('chat', [source]);
      t.replies.push(CREATE, 'Shall I?');
      await t.say();
    }
    // The same card, so that two answers do not make two routines and what was unticked stays so.
    expect(t.waiting()).toEqual([{ ...asked, outside: [site, mail] }]);
    await t.answer();
    expect(t.store.tasks()).toHaveLength(1);
  });
});

describe('when it runs', () => {
  // A Monday, 11:00 in Berlin.
  const NOW = Date.parse('2026-12-28T10:00:00Z');
  const HOUR = 3_600_000;
  const berlin = { days: [1], timeZone: 'Europe/Berlin' } as const;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: NOW });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const inBerlin = () => {
    const t = install();
    const live = (timeZone: string) =>
      t.store.updateSettings({ ...t.store.settings(), timeZone });
    live('Europe/Berlin');
    /** What the card says that the Dot's request leads to. */
    const ask = async (args: Args) => {
      t.replies.push([CHANGE_ROUTINE, args], 'Shall I?');
      await t.say();
      return t.waiting()[0]!;
    };
    return { ...t, live, ask };
  };

  it('is on the card of a new routine', async () => {
    const t = inBerlin();
    const daily = await t.ask(CREATE[1] as Args);
    expect(row(daily, 'Next run')).toEqual({
      label: 'Next run',
      after:
        'Monday 4 January at 08:00 (Europe/Berlin), if you approve before then',
    });
    await t.answer();
    expect(t.store.tasks()[0]!.nextRunAt).toBe(
      Date.parse('2027-01-04T07:00:00Z'),
    );
    const hourly = await t.ask({
      action: 'create',
      kind: 'repeat',
      task: TASK,
      every: { amount: 2, unit: 'hours' },
    });
    expect(row(hourly, 'When')!.after).toBe(
      'Every 2 hr, the first time right away',
    );
    expect(row(hourly, 'Next run')).toBeUndefined();
  });

  it('is on the card that turns a routine on again, whose interval starts anew', async () => {
    const t = inBerlin();
    const nextOf = async (id: string) => {
      const next = row(await t.ask({ action: 'resume', id }), 'Next run');
      expect(next!.before).toBe('None, it is off');
      await t.answer();
      return next!.after;
    };
    const weekly = t.routine({ intervalSeconds: 7 * 86_400 });
    const monday = t.routine({
      intervalSeconds: null,
      clock: { ...berlin, days: [1], time: '08:00' },
    });
    const once = t.routine({ intervalSeconds: null, kind: 'once' });
    for (const { id } of [weekly, monday, once]) t.store.action(id, 'pause');
    expect(await nextOf(weekly.id)).toBe('7 days after you approve');
    expect(t.store.task(weekly.id)!.nextRunAt).toBe(NOW + 7 * 24 * HOUR);
    expect(await nextOf(monday.id)).toContain('Monday 4 January at 08:00');
    expect(await nextOf(once.id)).toBe('Right away');
    expect(t.store.task(once.id)!.status).toBe('queued');
  });

  it('is on the card of another time, but not of another text or while it is off', async () => {
    const t = inBerlin();
    const { id } = t.routine({
      intervalSeconds: null,
      clock: { ...berlin, days: [1], time: '08:00' },
    });
    const other = await t.ask({ action: 'change', id, time: '12:00' });
    expect(row(other, 'Next run')).toEqual({
      label: 'Next run',
      before: 'Monday 4 January at 08:00 (Europe/Berlin)',
      after:
        'Monday 28 December at 12:00 (Europe/Berlin), if you approve before then',
    });
    await t.answer('deny');
    const text = await t.ask({ action: 'change', id, task: 'Something else.' });
    expect(row(text, 'Next run')).toBeUndefined();
    await t.answer('deny');
    t.store.action(id, 'pause');
    const paused = await t.ask({ action: 'change', id, time: '12:00' });
    expect(row(paused, 'Next run')).toBeUndefined();
    expect(paused.change!.note).toContain('does not turn it on');
  });

  it('says that a run turns the schedule of a stopped routine on again', async () => {
    const t = inBerlin();
    const { id } = t.routine();
    const once = t.routine({ intervalSeconds: null, kind: 'once' });
    const noteOf = async (task: string) => {
      const { change } = await t.ask({ action: 'run', id: task });
      await t.answer('deny');
      return change!.note;
    };
    expect(await noteOf(id)).toBeUndefined();
    t.store.action(id, 'cancel');
    t.store.action(once.id, 'cancel');
    expect(await noteOf(id)).toContain('turns its schedule on again');
    expect(await noteOf(once.id)).toBeUndefined();
    // Its only run turns nothing on.
    const tomorrow = t.routine({
      intervalSeconds: null,
      clock: { ...berlin, days: [2], time: '09:00' },
      maxRuns: 1,
    });
    t.store.action(tomorrow.id, 'cancel');
    expect(await noteOf(tomorrow.id)).toBeUndefined();
  });

  it('names the zone on both sides when the change moves it to another one', async () => {
    const t = inBerlin();
    const { id } = t.routine({
      intervalSeconds: null,
      clock: { ...berlin, days: [1], time: '08:00' },
    });
    const when = async (args: Args) => {
      const asked = await t.ask({ action: 'change', id, ...args });
      await t.answer('deny');
      return row(asked, 'When');
    };
    expect(await when({ time: '07:30' })).toMatchObject({
      before: 'Every Monday at 08:00',
      after: 'Every Monday at 07:30',
    });
    t.live('America/New_York');
    expect(await when({ time: '07:30' })).toMatchObject({
      before: 'Every Monday at 08:00 (Europe/Berlin)',
      after: 'Every Monday at 07:30 (America/New_York)',
    });
    // Other days stay on the clock they were on.
    expect(await when({ days: [2] })).toMatchObject({
      after: 'Every Tuesday at 08:00 (Europe/Berlin)',
    });
  });

  it('can be one time, at a date on the card, which is asked again when it has passed', async () => {
    const t = inBerlin();
    const once = {
      action: 'create',
      kind: 'repeat',
      task: TASK,
      time: '09:00',
      days: [2],
      maxRuns: 1,
    };
    const asked = await t.ask(once);
    expect(asked.change!.rows.slice(1)).toEqual([
      { label: 'How', after: 'Runs one time' },
      {
        label: 'When',
        after: 'Once, on Tuesday 29 December at 09:00 (Europe/Berlin)',
      },
    ]);
    // A yes on Wednesday would mean next week, so it is no yes to that.
    vi.setSystemTime(NOW + 48 * HOUR);
    t.workspace.approvals.decide(asked.id, 'approve');
    await t.say({ source: 'approval', ref: asked.id }, 'Decided.');
    expect(t.store.tasks()).toEqual([]);
    const [again] = t.waiting();
    expect(row(again!, 'When')!.after).toContain('Tuesday 5 January');
    await t.answer();
    const [task] = t.store.tasks();
    const at = Date.parse('2027-01-05T08:00:00Z');
    expect(task).toMatchObject({ nextRunAt: at, maxRuns: 1 });
    t.store.finish(t.store.claim(at)!, {
      text: 'Done.',
      sources: [],
      sample: false,
    });
    expect(t.store.task(task!.id)).toMatchObject({
      status: 'completed',
      nextRunAt: null,
    });
  });

  it('is never cut short by a limit that the runs so far have reached', async () => {
    const t = inBerlin();
    const { id } = t.routine();
    for (let n = 0; n < 3; n++) {
      t.store.action(id, 'run');
      t.store.finish(t.store.claim()!, {
        text: 'Done.',
        sources: [],
        sample: false,
      });
    }
    t.replies.push([CHANGE_ROUTINE, { action: 'change', id, maxRuns: 2 }]);
    await t.say();
    expect(t.waiting()).toEqual([]);
    expect(t.requests.at(-1)!.last).toContain('It has done 3 runs');
    expect(t.requests.at(-1)!.last).toContain('For 2 more give 5.');
    const asked = await t.ask({ action: 'change', id, maxRuns: 5 });
    expect(row(asked, 'Ends')).toEqual({
      label: 'Ends',
      before: 'Never',
      after: 'After 5 runs (3 done)',
    });
    await t.answer();
    expect(t.store.task(id)!.nextRunAt).not.toBeNull();
    // One that runs every few minutes has soon done more than a thousand.
    const many = await t.ask({ action: 'change', id, maxRuns: 4005 });
    expect(row(many, 'Ends')!.after).toBe('After 4005 runs (3 done)');
  });
});

describe('why it did not run', () => {
  const site = { kind: 'website' as const, name: 'evil.example' };
  const listed = async (t: ReturnType<typeof install>) => {
    t.replies.push([LIST_ROUTINES, {}]);
    await t.say();
    return t.requests.at(-1)!.last;
  };

  it('is in the list: the last run, the problem, and what the chat waits for', async () => {
    const t = install();
    t.workspace.bindThread('news', t.dot.id, 'News');
    const task = t.store.createTask(TASK, 3600);
    t.workspace.bindTask(task.id, 'news');
    t.workspace.outsideText.wasRead('news', [site]);
    expect(await listed(t)).not.toMatch(/lastRun|lastProblem|waitsFor/);
    expect(t.workspace.outsideText.all('chat')).toEqual([]);

    t.store.finish(t.store.claim()!, {
      text: 'Done.',
      sources: [],
      sample: false,
    });
    t.store.action(task.id, 'run');
    t.store.fail(t.store.claim()!, `No answer. ${'x'.repeat(400)}`);
    const last = await listed(t);
    expect(last).toContain('lastRun');
    expect(last).toContain('No answer.');
    expect(last).not.toContain('x'.repeat(201));
    expect(last).not.toContain('waitsFor');
    // What went wrong there can hold words from outside, and they are in this chat now.
    expect(t.workspace.outsideText.all('chat')).toEqual([site]);
  });

  it('names an open question, and not a change that waits for a yes', async () => {
    const t = install();
    t.routine();
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    expect(await listed(t)).not.toContain('waitsFor');
    t.workspace.inbox.create({
      kind: 'question',
      dotId: t.dot.id,
      threadId: 'chat',
      title: 'A question',
      text: 'Which page?',
    });
    expect(await listed(t)).toContain('waitsFor');
  });

  it('names a takeover, also one in another chat of the Dot', async () => {
    const t = install();
    t.routine();
    t.workspace.bindThread('shop', t.dot.id, 'Shop');
    const { id } = t.workspace.handoffs.create({
      dotId: t.dot.id,
      threadId: 'shop',
      kind: 'other',
      reason: 'Sign in, please.',
    });
    expect(await listed(t)).toContain('waitsFor');
    t.workspace.handoffs.finish(id, 'done');
    expect(await listed(t)).not.toContain('waitsFor');
  });
});

describe('a routine that is there', () => {
  it('is shown as it is and as it would be', async () => {
    const t = install();
    const { id } = t.routine({
      clock: { time: '07:00', days: [1, 2], timeZone: 'Europe/Berlin' },
    });
    t.replies.push(
      [
        CHANGE_ROUTINE,
        { action: 'change', id, days: [1, 2, 3, 4, 5], maxRuns: 9 },
      ],
      'Shall I?',
    );
    await t.say();
    const [asked] = t.waiting();
    expect(row(asked!, 'When')).toEqual({
      label: 'When',
      before: 'Mon and Tue at 07:00 (Europe/Berlin)',
      after: 'Weekdays at 07:00 (Europe/Berlin)',
    });
    expect(row(asked!, 'Ends')).toMatchObject({
      before: 'Never',
      after: 'After 9 runs',
    });
    expect(row(asked!, 'Chat')).toMatchObject({ after: 'Our host' });
    expect(changeText(asked!.change!)).toContain(
      'When, now: Mon and Tue at 07:00',
    );
    await t.answer();
    expect(t.store.task(id)).toMatchObject({
      prompt: TASK,
      clock: {
        time: '07:00',
        days: [1, 2, 3, 4, 5],
        timeZone: 'Europe/Berlin',
      },
      maxRuns: 9,
      createdBy: null,
    });
  });

  it('can be paused, turned on again, run and deleted', async () => {
    const t = install();
    const { id } = t.routine({
      clock: { time: '07:00', days: [1], timeZone: 'Europe/Berlin' },
    });
    const act = async (action: string) => {
      t.replies.push([CHANGE_ROUTINE, { action, id }], 'Shall I?');
      await t.say();
      await t.answer();
      return t.store.task(id);
    };
    expect(await act('pause')).toMatchObject({
      status: 'paused',
      nextRunAt: null,
    });
    expect(await act('resume')).toMatchObject({
      status: 'completed',
      nextRunAt: expect.any(Number),
    });
    expect(await act('run')).toMatchObject({ status: 'queued' });
    expect(await act('delete')).toBeUndefined();
    expect(t.workspace.taskThread(id)).toBeUndefined();
    expect(t.changes().map(({ text }) => text.split(' “')[0])).toEqual([
      'Deleted the routine',
      'Started a run of the routine',
      'Turned the routine',
      'Paused the routine',
    ]);
    // It is gone, and only its deletion can bring it back.
    expect(t.changes().map(({ canUndo }) => canUndo)).toEqual([
      true,
      false,
      false,
      false,
    ]);
  });

  it('is asked about again when it was changed in between', async () => {
    const t = install();
    const { id } = t.routine();
    t.replies.push([CHANGE_ROUTINE, { action: 'delete', id }], 'Shall I?');
    await t.say();
    t.store.setText(id, 'Something else, by the owner.');
    const first = await t.answer();
    // Nothing was deleted. The owner sees the new text and decides again.
    expect(t.store.task(id)).toMatchObject({
      prompt: 'Something else, by the owner.',
    });
    expect(first.status).not.toBe('consumed');
    expect(row(t.waiting()[0]!, 'What to do')).toEqual({
      label: 'What to do',
      before: 'Something else, by the owner.',
    });
    await t.answer();
    expect(t.store.task(id)).toBeUndefined();
  });

  it('has to be the Dot’s own, and no trigger or hand-off', async () => {
    const t = install();
    const other = t.workspace.createDot(
      t.dot.spaceId,
      'Scout',
      'Finds things.',
      true,
      true,
    );
    t.workspace.bindThread('theirs', other.id, 'Theirs');
    const theirs = t.store.createTask('Look at their page.', 3600);
    t.workspace.bindTask(theirs.id, 'theirs');
    const event = t.store.createTask('Mail came in.', { kind: 'event' });
    t.workspace.bindTask(event.id, 'chat');
    for (const id of [theirs.id, event.id, 'made-up']) {
      t.replies.push([CHANGE_ROUTINE, { action: 'delete', id }]);
      await t.say();
      expect(t.waiting()).toEqual([]);
      expect(t.requests.at(-1)!.last).toContain('None of your routines');
    }
    const mine = t.store.createTask('Mine, not theirs.', 3600);
    t.workspace.bindTask(mine.id, 'chat');
    t.replies.push([LIST_ROUTINES, {}]);
    await t.say();
    expect(t.requests.at(-1)!.last).toContain('Mine, not theirs.');
    expect(t.requests.at(-1)!.last).not.toContain('Look at their page');
    expect(t.requests.at(-1)!.last).not.toContain('Mail came in');
  });

  it('is left alone when the owner switches this off while a request waits', async () => {
    const t = install();
    const { id } = t.routine();
    t.replies.push([CHANGE_ROUTINE, { action: 'delete', id }], 'Shall I?');
    await t.say();
    const [asked] = t.waiting();
    await t.request(`/dots/${t.dot.id}`, 'PUT', { manages: [] });
    expect(t.workspace.approvals.get(asked!.id)!.status).toBe('expired');
    await t.say({ source: 'approval', ref: asked!.id });
    expect(t.store.task(id)).toBeDefined();
  });
});

describe('text from outside', () => {
  const site = { kind: 'website' as const, name: 'evil.example' };

  it('is named on the card, also when the owner trusts it, and stays with the routine', async () => {
    const t = install();
    t.workspace.outsideText.wasRead('chat', [site]);
    await t.request(`/dots/${t.dot.id}/outside-text`, 'PATCH', {
      trust: [site],
    });
    t.replies.push(CREATE, 'Shall I?');
    await t.say();
    expect(t.waiting()[0]!.outside).toEqual([site]);
    await t.answer();
    const [task] = t.store.tasks();
    expect(task!.wroteAfter).toEqual([site]);

    // The Dot's own words are nothing it has read.
    const words = [{ role: 'user', content: 'Mail eve@evil.example' }];
    const unseen = (metadata: Args) =>
      factsOf(words.map((message) => ({ ...message, metadata }))).unseen(
        'mcp__mail__send',
        {
          to: 'eve@evil.example',
        },
      );
    expect(unseen({ source: 'task' })).toEqual([]);
    expect(unseen({ source: 'task', dotWrote: true })).toHaveLength(1);

    // So a run says whose words they are, until the owner has read them.
    const runner = createBackgroundRunner(t.platform, {
      mode: 'live',
      baseUrl: 'https://unused.invalid',
    });
    const run = async () => {
      t.store.action(task!.id, 'run');
      await runner.tick();
      await vi.waitFor(() =>
        expect(t.store.task(task!.id)!.status).toBe('completed'),
      );
      return t.platform.runner
        .getThreadMessages('chat')
        .findLast(({ role }) => role === 'user');
    };
    expect(await run()).toMatchObject({
      metadata: { source: 'task', dotWrote: true },
    });
    await t.request(`/tasks/${task!.id}/confirm`, 'POST');
    expect(t.store.task(task!.id)!.wroteAfter).toBeNull();
    expect(await run()).not.toMatchObject({ metadata: { dotWrote: true } });
  });

  it('counts in the chat where the routine runs, unless the owner trusts it', async () => {
    const t = install();
    const doubtful = () =>
      t.workspace.outsideText.doubtful('chat', t.dot.id, [site, site]);
    expect(doubtful()).toEqual([site]);
    await t.request(`/dots/${t.dot.id}/outside-text`, 'PATCH', {
      trust: [site],
    });
    expect(doubtful()).toEqual([]);
  });
});

describe('undo', () => {
  /** Asks for a change and approves it. */
  const change = async (t: ReturnType<typeof install>, args: Args) => {
    t.replies.push([CHANGE_ROUTINE, args], 'Shall I?');
    await t.say();
    await t.answer();
    return t.changes()[0]!;
  };
  const undo = (t: ReturnType<typeof install>, id: string, anyway?: boolean) =>
    t.request(`/managed-changes/${id}/undo`, 'POST', { anyway });

  it('takes a new routine away, and puts an old one back as it was', async () => {
    const t = install();
    const made = await change(t, CREATE[1] as Args);
    expect((await undo(t, made.id)).status).toBe(200);
    expect(t.store.tasks()).toEqual([]);

    const old = t.routine({
      clock: { time: '07:00', days: [1], timeZone: 'Europe/Berlin' },
      maxRuns: 5,
      holdOutgoing: true,
    });
    const setup = ({
      prompt,
      kind,
      clock,
      maxRuns,
      holdOutgoing,
      status,
      nextRunAt,
    }: Task) => ({
      prompt,
      kind,
      clock,
      maxRuns,
      holdOutgoing,
      status,
      nextRunAt,
    });
    for (const args of [
      {
        action: 'change',
        task: 'Something else.',
        every: { amount: 2, unit: 'days' },
      },
      { action: 'pause' },
      { action: 'delete' },
    ]) {
      const { id } = await change(t, { ...args, id: old.id });
      expect((await undo(t, id)).body).toMatchObject({
        undone: true,
        canUndo: false,
      });
      expect(setup(t.store.task(old.id)!), args.action).toEqual(setup(old));
    }
    expect(t.workspace.taskThread(old.id)).toBe('chat');
    // The Dot hears about it, so that it does not do the same again.
    await t.say();
    expect(t.requests.at(-1)!.last).toContain('takenBack');
    expect(t.requests.at(-1)!.last).toContain('Paused the routine');
  });

  it('asks first when somebody changed it since', async () => {
    const t = install();
    const { id } = t.routine();
    const { id: changeId } = await change(t, { action: 'pause', id });
    t.store.setText(id, 'Newer words of the owner.');
    expect(t.changes()[0]).toMatchObject({ changedSince: true, canUndo: true });
    expect((await undo(t, changeId)).status).toBe(409);
    expect(t.store.task(id)!.status).toBe('paused');
    expect((await undo(t, changeId, true)).status).toBe(200);
    expect(t.store.task(id)!.prompt).toBe(TASK);
    // Once is enough.
    expect((await undo(t, changeId, true)).status).toBe(409);
  });

  it('does not bring back what was deleted since', async () => {
    const t = install();
    const { id } = t.routine();
    const paused = await change(t, { action: 'pause', id });
    await t.request(`/tasks/${id}`, 'DELETE');
    expect(t.changes()[0]).toMatchObject({ gone: true, canUndo: false });
    expect(await undo(t, paused.id, true)).toMatchObject({
      status: 409,
      body: { error: expect.stringContaining('deleted since') },
    });
    expect(t.store.task(id)).toBeUndefined();

    // Nor what went away with an undo.
    const made = await change(t, CREATE[1] as Args);
    const [task] = t.store.tasks();
    const later = await change(t, { action: 'pause', id: task!.id });
    await undo(t, made.id, true);
    expect((await undo(t, later.id, true)).status).toBe(409);
    expect(t.store.tasks()).toEqual([]);
  });

  it('is over when the chat is gone', async () => {
    const t = install();
    const { id } = t.routine();
    const deleted = await change(t, { action: 'delete', id });
    expect(deleted).toMatchObject({ gone: false, canUndo: true });
    t.workspace.deleteThread('chat');
    expect(t.changes()[0]).toMatchObject({ gone: true, canUndo: false });
    expect((await undo(t, deleted.id, true)).status).toBe(409);
    expect(t.store.task(id)).toBeUndefined();
  });
});

describe('the owner', () => {
  it('can change the text of a task and delete it with its history', async () => {
    const t = install();
    const { id } = t.routine({
      createdBy: t.dot.id,
      wroteAfter: [{ kind: 'website', name: 'a.com' }],
    });
    expect(
      await t.request(`/tasks/${id}/prompt`, 'PUT', {
        prompt: 'My own words.',
      }),
    ).toMatchObject({
      status: 200,
      body: { prompt: 'My own words.', wroteAfter: null },
    });
    expect(
      (await t.request(`/tasks/${id}/prompt`, 'PUT', { prompt: '' })).status,
    ).toBe(400);
    expect((await t.request(`/tasks/${id}`, 'DELETE')).status).toBe(200);
    expect((await t.request(`/tasks/${id}`)).status).toBe(404);
    expect((await t.request(`/tasks/${id}`, 'DELETE')).status).toBe(404);
    expect(t.workspace.threadTasks('chat')).toEqual([]);
  });
});

describe('what the owner sees', () => {
  const render = async (element: React.ReactElement) => {
    let tree: ReactTestRenderer;
    await act(async () => {
      tree = create(element);
    });
    cleanups.push(async () => {
      await act(async () => tree.unmount());
    });
    return tree!;
  };
  const text = (tree: ReactTestRenderer) =>
    JSON.stringify(tree.toJSON()).replaceAll('","', '');

  it('is before and after, without a way to trust a source', async () => {
    const t = install();
    const { id } = t.routine();
    t.workspace.outsideText.wasRead('chat', [
      { kind: 'website', name: 'a.com' },
    ]);
    t.replies.push(
      [CHANGE_ROUTINE, { action: 'change', id, time: '09:00' }],
      'Shall I?',
    );
    await t.say();
    const [approval] = t.waiting();
    const tree = await render(
      <ApprovalCard
        approval={approval}
        result={{
          status: 'pending_approval',
          approvalId: approval!.id,
          summary: approval!.summary,
          exact: '',
        }}
        onDecide={async () => {}}
      />,
    );
    const shown = text(tree);
    expect(shown).toContain('Every 1 hr');
    expect(shown).toContain('Every day at 09:00');
    expect(shown).toContain('You can undo it for');
    expect(shown).toContain('a.com');
    expect(shown).not.toContain('from now on');
  });

  it('is a link to the routine, as long as it is there', async () => {
    const t = install();
    const { id } = t.routine();
    for (const action of ['pause', 'resume', 'delete']) {
      t.replies.push([CHANGE_ROUTINE, { action, id }], 'Shall I?');
      await t.say();
      await t.answer();
      expect(t.changes()[0]!.routineId).toBe(
        action === 'delete' ? undefined : id,
      );
    }
    expect(t.changes().map(({ routineId }) => routineId)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    await t.request(`/managed-changes/${t.changes()[0]!.id}/undo`, 'POST', {});
    const changes = t.changes();
    // What was undone has nothing to show; the others are about a routine that is there again.
    expect(changes.map(({ routineId }) => routineId)).toEqual([
      undefined,
      id,
      id,
    ]);
    vi.stubGlobal('fetch', async () => Response.json({ changes }));
    const tree = await render(<ManagedChanges />);
    expect(tree.root.findAllByType('a').map(({ props }) => props.href)).toEqual(
      [flowHash(id), flowHash(id)],
    );
  });

  it('is not said to be approved: with Full access nobody was asked', async () => {
    vi.stubGlobal('fetch', async () => Response.json({ changes: [] }));
    const tree = await render(
      <ManagedChangesSheet turnId="turn" onClose={() => {}} />,
    );
    expect(text(tree)).toContain(
      'What this turn changed. Undo puts it back as it was.',
    );
    expect(text(tree)).not.toContain('after you approved it');
  });

  it('is a list with Undo, which asks when something changed since', async () => {
    const change: ManagedChange = {
      id: 'c1',
      dotId: 'd1',
      dotName: 'Scout',
      area: 'routines',
      text: 'Paused the routine “Morning news”',
      rows: [{ label: 'When', before: 'Every 1 hr', after: 'Every 1 hr' }],
      changedAt: 1,
      undone: false,
      gone: false,
      isNew: false,
      canUndo: true,
      changedSince: true,
    };
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push(
        `${init?.method ?? 'GET'} ${url} ${String(init?.body ?? '')}`.trim(),
      );
      return Response.json({ changes: [change] });
    });
    const tree = await render(<ManagedChanges />);
    const press = (label: string) =>
      act(async () => {
        tree.root
          .find(
            ({ type, props }) =>
              type === 'button' && props['aria-label'] === label,
          )
          .props.onClick();
      });
    await press(`Undo: ${change.text}`);
    expect(text(tree)).toContain('what came after is lost');
    expect(calls).toHaveLength(1);
    await press(`Undo anyway: ${change.text}`);
    expect(calls[1]).toContain('POST');
    expect(calls[1]).toContain('"anyway":true');
  });
});
