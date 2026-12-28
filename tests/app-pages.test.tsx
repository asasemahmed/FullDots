import { renderToStaticMarkup } from 'react-dom/server';
import { useEffect } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('../src/client/api', () => ({ api: vi.fn(), authHeaders: () => ({}) }));
import { api } from '../src/client/api';
import { PAGE_HASHES, parseAppHash } from '../src/client/app-hash';
import { FlowLine, FlowsPage } from '../src/client/flows/FlowsPage';
import { flowsOf, liveRoutines } from '../src/client/flows/flow-model';
import { UsageView } from '../src/client/usage/UsagePage';
import { lastDays, sumUsage } from '../src/client/usage/usage-summary';
import type { DailySpend } from '../src/shared/costs';
import type {
  Dot,
  DotSpend,
  ListedTask,
  State,
  Trigger,
  WorkspaceState,
} from '../src/shared/types';

const NOW = Date.UTC(2026, 11, 25, 12);
const nothing = { amount: 0, unpricedTokens: 0, unreportedTurns: 0 };
const spend = (dotId: string, days: [string, number, number][]): DotSpend => ({
  dotId,
  today: 0,
  month: 0,
  budget: null,
  days: days.map(([day, inputTokens, outputTokens]) => ({
    day,
    inputTokens,
    outputTokens,
    turns: 1,
    unreportedTurns: 0,
  })),
  cost: { today: nothing, month: nothing },
});
const used = (
  dotId: string,
  day: string,
  model: string,
  cost: number | null,
): DailySpend => ({
  dotId,
  day,
  model,
  providerId: 'p',
  providerName: 'Provider',
  local: false,
  input: 900,
  cachedInput: 450,
  output: 100,
  cost,
});
const dots = [
  spend('a', [
    ['2026-12-25', 900, 100],
    ['2026-12-01', 900, 100],
  ]),
  spend('b', [['2026-12-24', 1800, 200]]),
];
const daily = [
  used('a', '2026-12-25', 'big', 2),
  used('a', '2026-12-01', 'big', 2),
  // Half of what b used that day has a price.
  used('b', '2026-12-24', 'big', 1),
  used('b', '2026-12-24', 'new', null),
];

describe('usage', () => {
  it('counts the last days in UTC, the oldest first', () => {
    expect(lastDays(3, NOW)).toEqual([
      '2026-12-23',
      '2026-12-24',
      '2026-12-25',
    ]);
  });

  it('adds up only the days shown, and says what has no price', () => {
    const [all] = sumUsage(dots, daily, lastDays(7, NOW), 'all');
    expect(all).toMatchObject({ tokens: 3000, input: 2700, cached: 1350 });
    expect(all!.cost).toMatchObject({ amount: 3, unpricedTokens: 1000 });
    expect(sumUsage(dots, daily, lastDays(30, NOW), 'all')[0]!.tokens).toBe(
      4000,
    );
  });

  it('breaks it down by Dot, model and every day', () => {
    const days = lastDays(7, NOW);
    expect(
      sumUsage(dots, daily, days, 'dot').map(({ key, tokens }) => [
        key,
        tokens,
      ]),
    ).toEqual([
      ['b', 2000],
      ['a', 1000],
    ]);
    expect(
      sumUsage(dots, daily, days, 'model').map((row) => [
        row.name,
        row.tokens,
        row.cost.amount,
      ]),
    ).toEqual([
      ['Provider · big', 2000, 3],
      ['Provider · new', 1000, null],
    ]);
    expect(sumUsage(dots, daily, days, 'day')).toHaveLength(7);
  });

  it('leaves out other Dots when one is chosen', () => {
    expect(
      sumUsage([dots[0]!], daily, lastDays(7, NOW), 'model').map((r) => r.name),
    ).toEqual(['Provider · big']);
  });

  it('keeps one row for a renamed provider, and says what is from before models were kept', () => {
    const renamed = [
      { ...used('a', '2026-12-25', 'big', 2), providerName: 'New name' },
      used('b', '2026-12-24', 'big', 1),
    ];
    const days = lastDays(30, NOW);
    const rows = sumUsage(dots, renamed, days, 'model');
    expect(rows.map((row) => [row.name, row.tokens])).toEqual([
      ['New name · big', 2000],
      [undefined, 2000],
    ]);
    const [all] = sumUsage(dots, renamed, days, 'all');
    expect(rows.reduce((sum, row) => sum + row.tokens, 0)).toBe(all!.tokens);
    // Half of the input of known models was cached; the rest is not known.
    expect(all!.cached / all!.measured).toBe(0.5);
  });

  it('starts with the cost once there is a price, with tokens until then', () => {
    const view = (spent: DailySpend[]) =>
      renderToStaticMarkup(
        <UsageView
          data={{ warnAt: 1000, dots, daily: spent, models: [] }}
          dots={[{ id: 'a', name: 'Scout' } as Dot]}
          onReload={() => {}}
          now={NOW}
        />,
      );
    expect(view(daily)).toContain('at least $5.00');
    expect(view(daily.map((one) => ({ ...one, cost: null })))).toContain(
      'tokens in the last 30 days',
    );
  });
});

const task = (id: string, extra: Partial<ListedTask>): ListedTask =>
  ({
    id,
    prompt: `Task ${id}`,
    status: 'completed',
    intervalSeconds: null,
    clock: null,
    nextRunAt: null,
    createdAt: 1,
    kind: 'repeat',
    runCount: 0,
    triggerId: null,
    threadId: 'chat',
    ...extra,
  }) as ListedTask;

describe('flows', () => {
  const trigger = {
    id: 't',
    dotId: 'b',
    threadId: 'chat',
    kind: 'webhook',
    name: 'New order',
    enabled: true,
    lastError: null,
    lastFiredAt: null,
  } as Trigger;

  it('draws schedules and triggers with their state, what needs a look first', () => {
    const flows = flowsOf(
      [
        task('on', { intervalSeconds: 3600, nextRunAt: NOW }),
        task('over', { intervalSeconds: 3600 }),
        task('broken', { intervalSeconds: 3600, status: 'failed' }),
        task('paused', { intervalSeconds: 3600, status: 'paused' }),
        task('single', { kind: 'once' }),
      ],
      [trigger, { ...trigger, id: 'off', enabled: false }],
      [],
      () => 'a',
    );
    expect(flows.map(({ id, state }) => [id, state])).toEqual([
      ['broken', 'attention'],
      ['on', 'on'],
      ['t', 'on'],
      ['paused', 'off'],
      ['off', 'off'],
      ['over', 'done'],
    ]);
    expect(flows[1]).toMatchObject({ dotId: 'a', when: 'Every 1 hr' });
  });

  it('says what a flow waits for, and why nothing comes next', () => {
    const hourly = { intervalSeconds: 3600, threadId: 'chat' };
    const [waiting, ...rest] = flowsOf(
      [
        task('queued', { ...hourly, status: 'queued' }),
        task('cancelled', { ...hourly, status: 'cancelled' }),
        task('goal', { ...hourly, kind: 'goal', summary: 'Done' }),
        task('asks', { ...hourly, nextRunAt: NOW, threadId: 'asking' }),
      ],
      [],
      [],
      () => 'a',
      (threadId) =>
        threadId === 'asking' ? ['Waiting for your approval'] : [],
    );
    expect(waiting).toMatchObject({
      id: 'asks',
      state: 'attention',
      next: 'Waiting for your approval',
    });
    expect(rest.map(({ id, state, next }) => [id, state, next])).toEqual([
      ['queued', 'on', 'Waits for its turn'],
      ['cancelled', 'done', 'Cancelled'],
      ['goal', 'done', 'Achieved'],
    ]);
  });

  it('counts the routines of a chat that are not over', () => {
    const hourly = { intervalSeconds: 3600 };
    expect([
      ...liveRoutines([
        task('on', { ...hourly, nextRunAt: NOW }),
        task('failed', { ...hourly, status: 'failed', nextRunAt: NOW }),
        task('paused', { ...hourly, status: 'paused' }),
        task('retry', { status: 'interrupted' }),
        task('over', hourly),
        task('cancelled', { ...hourly, status: 'cancelled' }),
        task('event', { kind: 'event', status: 'queued' }),
        task('elsewhere', { status: 'queued', threadId: 'other' }),
        task('nowhere', { status: 'queued', threadId: null }),
      ]),
    ]).toEqual([
      ['chat', 4],
      ['other', 1],
    ]);
  });

  it('gives each flow its own runs; those of a trigger are the tasks it started', () => {
    const flows = flowsOf(
      [
        task('on', { intervalSeconds: 60, nextRunAt: NOW }),
        task('e2', {
          kind: 'event',
          triggerId: 't',
          createdAt: 5,
          status: 'failed',
        }),
        task('e1', { kind: 'event', triggerId: 't', createdAt: 4 }),
      ],
      [trigger],
      [
        {
          id: 'r1',
          taskId: 'on',
          status: 'completed',
          startedAt: 1,
          finishedAt: 2,
        },
      ],
      () => 'a',
    );
    const runs = (id: string) =>
      flows.find((flow) => flow.id === id)!.runs.map((run) => run.id);
    expect(runs('on')).toEqual(['r1']);
    expect(runs('t')).toEqual(['e1', 'e2']);
    expect(flows.find((flow) => flow.id === 't')!.state).toBe('attention');
  });
});

describe('a link to one routine', () => {
  let page: ReactTestRenderer;
  afterEach(async () => {
    await act(async () => page.unmount());
    vi.unstubAllGlobals();
  });

  it('opens its line, whatever the page showed before', async () => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    const scrolled: string[] = [];
    vi.stubGlobal('document', {
      getElementById: (id: string) => ({
        scrollIntoView: () => scrolled.push(id),
      }),
    });
    vi.mocked(api).mockImplementation(async (path) =>
      path === '/triggers'
        ? { triggers: [] }
        : path === '/runs'
          ? { runs: [] }
          : { events: [], runs: [] },
    );
    const hourly = { intervalSeconds: 3600, nextRunAt: NOW, updatedAt: 1 };
    /** What is around the page goes to its top when it opens. */
    const Page = (props: Parameters<typeof FlowsPage>[0]) => {
      useEffect(() => void scrolled.push('top'), [props.focus]);
      return <FlowsPage {...props} />;
    };
    const show = (focus?: { taskId: string }, more: ListedTask[] = []) => (
      <Page
        focus={focus}
        state={
          {
            settings: { paused: false, researchAllowed: true },
            tasks: [task('a', hourly), task('b', hourly), ...more],
          } as unknown as State
        }
        workspace={
          {
            dots: [],
            conversations: [],
            setup: { missing: [] },
          } as unknown as WorkspaceState
        }
        approvals={[]}
        handoffs={[]}
        version={0}
        mutate={async () => true}
        onRefresh={async () => {}}
        onOpenThread={() => {}}
        onOpenInbox={() => {}}
        onSchedule={() => {}}
        onTrigger={() => {}}
      />
    );
    const open = () =>
      page.root
        .findAllByType(FlowLine)
        .filter(({ props }) => props.open)
        .map(({ props }) => props.flow.id);
    await act(async () => {
      page = create(show());
    });
    expect(open()).toEqual([]);
    // The owner looks for something else at the moment.
    const search = () =>
      page.root.findByProps({ 'aria-label': 'Search tasks' }).props;
    await act(async () => search().onChange({ target: { value: 'nothing' } }));
    expect(page.root.findAllByType(FlowLine)).toEqual([]);

    await act(async () => page.update(show({ taskId: 'b' })));
    expect(search().value).toBe('');
    expect(open()).toEqual(['b']);
    expect(scrolled).toEqual(['top', 'top', 'flow-b']);

    // The same link once more, with the line still open.
    scrolled.length = 0;
    await act(async () => page.update(show({ taskId: 'b' })));
    expect(open()).toEqual(['b']);
    expect(scrolled).toEqual(['top', 'flow-b']);

    // A new routine can come into the list after its link was opened.
    const focus = { taskId: 'c' };
    await act(async () => page.update(show(focus)));
    expect(open()).toEqual([]);
    await act(async () => page.update(show(focus, [task('c', hourly)])));
    expect(open()).toEqual(['c']);
    expect(scrolled).toEqual(['top', 'flow-b', 'top', 'flow-c']);
  });
});

it('gives every page a link that leads back to it', () => {
  for (const [view, hash] of Object.entries(PAGE_HASHES))
    expect(parseAppHash(hash)).toEqual({ view });
});
