import { EventType, type BaseEvent } from '@ag-ui/core';
import { expect, it } from 'vitest';
import { TurnMessages } from '../src/server/turn-messages';

it('gives the tools used after a thought a message of their own', () => {
  const turn = new TurnMessages();
  const map = (event: object) =>
    turn.map(event as BaseEvent)[0] as BaseEvent & {
      messageId?: string;
      parentMessageId?: string;
    };
  const think = (messageId: string) =>
    map({ type: EventType.REASONING_START, messageId });
  const call = (toolCallId: string) =>
    map({ type: EventType.TOOL_CALL_START, toolCallId, parentMessageId: 'run' })
      .parentMessageId;
  think('t1');
  // Two calls of one step stay together.
  expect([call('one'), call('two')]).toEqual(['run', 'run']);
  expect(think('t2').messageId).toBe('t2');
  expect(call('three')).toBe('run-1');
  think('t3');
  expect(
    map({ type: EventType.TEXT_MESSAGE_CHUNK, messageId: 'run', delta: 'Done' })
      .messageId,
  ).toBe('run-2');
});

it('leaves out the end of a thought that a model wrote into its text', () => {
  const messages = new TurnMessages();
  const say = (delta: string) =>
    messages
      .map({
        type: EventType.TEXT_MESSAGE_CHUNK,
        messageId: 'm',
        delta,
      } as never)
      .map((event) => (event as unknown as { delta: string }).delta)
      .join('');
  // As DeepSeek V4 Flash sent it, cut anywhere.
  expect(
    ['<', '\n\n/thou', 'ghts>', 'All three are', ' ready.'].map(say),
  ).toEqual(['', '', '', 'All three are', ' ready.']);
  expect(say(' Write </think> yourself.')).toBe(' Write </think> yourself.');
  const other = new TurnMessages();
  const first = (delta: string) =>
    other.map({
      type: EventType.TEXT_MESSAGE_CHUNK,
      messageId: 'm',
      delta,
    } as never);
  expect(first('<')).toEqual([]);
  expect(first('b>Bold</b>')).toMatchObject([{ delta: '<b>Bold</b>' }]);
});
