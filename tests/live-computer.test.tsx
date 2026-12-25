import type { Message } from '@ag-ui/core';
import { describe, expect, it, vi } from 'vitest';
import { liveNote, retries } from '../src/client/live-computer/LiveComputer';
import { laneWork, screenWork } from '../src/client/live-computer/live-work';
import type { LaneProgress } from '../src/shared/lanes';
import type { ComputerStatus } from '../src/shared/computer-types';

vi.hoisted(() => {
  Object.assign(globalThis, {
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
  });
});

const user = (id: string): Message => ({ id, role: 'user', content: 'go' });
const calls = (...names: [string, unknown?][]): Message => ({
  id: 'a',
  role: 'assistant',
  content: '',
  toolCalls: names.map(([name, args], index) => ({
    id: `${name}-${index}`,
    type: 'function' as const,
    function: { name, arguments: JSON.stringify(args ?? {}) },
  })),
});
const result = (toolCallId: string, value: unknown): Message => ({
  id: `r-${toolCallId}`,
  role: 'tool',
  toolCallId,
  content: JSON.stringify(value),
});

describe('when the small window shows', () => {
  it('is not for chats, web searches, files or commands', () => {
    expect(screenWork([user('u')], 'dot')).toBeUndefined();
    expect(
      screenWork(
        [
          user('u'),
          calls(['search_web'], ['computer_exec'], ['computer_files_read']),
        ],
        'dot',
      ),
    ).toBeUndefined();
  });

  it('is for the screen steps of the latest turn only', () => {
    const past = [user('u1'), calls(['computer_click'])];
    expect(screenWork(past, 'dot')?.key).toBe('u1');
    expect(screenWork([...past, user('u2')], 'dot')).toBeUndefined();
  });

  it('knows the step and the page it is on', () => {
    const work = screenWork(
      [
        user('u'),
        calls(
          ['computer_navigate', { url: 'https://example.com/a' }],
          ['computer_scroll', { deltaY: 100 }],
        ),
        result('computer_navigate-0', { url: 'https://example.com/b' }),
      ],
      'dot',
    );
    expect(work).toMatchObject({
      dotId: 'dot',
      label: 'Scrolling page',
      url: 'https://example.com/b',
    });
  });

  it('follows a teammate from its first screen step until it is finished', () => {
    const lane = (over: Partial<LaneProgress>) =>
      ({
        id: 'lane',
        childDotId: 'mate',
        childThreadId: 'thread',
        finishedAt: null,
        wait: null,
        step: 'Thinking',
        ...over,
      }) as LaneProgress;
    expect(laneWork([lane({})])).toBeUndefined();
    expect(laneWork([lane({ step: 'Searching the web' })])).toBeUndefined();
    expect(laneWork([lane({ step: 'Clicking in browser' })])).toMatchObject({
      dotId: 'mate',
      threadId: 'thread',
    });
    expect(laneWork([lane({})], 'lane')?.key).toBe('lane');
    expect(laneWork([lane({ finishedAt: 1 })], 'lane')).toBeUndefined();
  });
});

describe('what the small window says', () => {
  const status = (over: Partial<ComputerStatus>) => over as ComputerStatus;
  it('puts the owner first, also after the turn ended', () => {
    expect(liveNote(undefined, true)).toBe('working');
    expect(liveNote(undefined, false)).toBe('done');
    const handoff = {
      id: 'h',
      kind: 'captcha' as const,
      reason: 'x',
      createdAt: 0,
    };
    expect(liveNote(status({ handoff }), false)).toBe('needs-you');
    const control = {
      holder: 'human' as const,
      requested: false,
      transitioning: false,
      resumeSnapshotRequired: false,
    };
    expect(liveNote(status({ handoff, control }), true)).toBe('yours');
  });
});

describe('a screen that is gone', () => {
  it('comes back at the next step after a failed connection', () => {
    expect(retries('failed', false)).toBe(true);
    expect(retries('live', true)).toBe(false);
  });

  it('stays with the window that took it over, until the next turn', () => {
    expect(retries('ended', false)).toBe(false);
    expect(retries('ended', true)).toBe(true);
  });
});
