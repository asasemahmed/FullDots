import type { Message } from '@ag-ui/core';
import { expect, it } from 'vitest';
import { withoutRetried } from '../src/server/retried';

const ask = (id: string, retryOf?: string) =>
  ({ id, role: 'user', content: 'Q', metadata: { retryOf } }) as Message;
const answer = (id: string, tool = false) =>
  ({
    id,
    role: 'assistant',
    content: 'A',
    ...(tool ? { toolCalls: [{ id: 't' }] } : {}),
  }) as Message;
const ids = (messages: Message[]) =>
  withoutRetried(messages)
    .map(({ id }) => id)
    .join(' ');

it('keeps the last question and answer of each retried message', () => {
  expect(
    ids([
      ask('one'),
      answer('a'),
      ask('r1', 'one'),
      answer('b'),
      ask('r2', 'one'),
      answer('c'),
      ask('two'),
    ]),
  ).toBe('r2 c two');
});

it('keeps an answer that did something, and what came in between', () => {
  expect(ids([ask('one'), answer('a', true), ask('r', 'one')])).toBe('one a r');
  expect(ids([ask('one'), answer('a'), ask('two'), ask('r', 'one')])).toBe(
    'one a two r',
  );
  expect(ids([ask('r', 'gone')])).toBe('r');
});
