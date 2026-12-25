import { expect, it } from 'vitest';
import { currentTurnText } from '../src/server/headless.js';
it('rejects a swallowed SDK failure rather than reusing a previous answer', () => {
  expect(() => currentTurnText([], new Error('Provider failed'))).toThrow(
    'Provider failed',
  );
  expect(() => currentTurnText([])).toThrow('current compute turn');
  expect(
    currentTurnText([
      { id: 'new', role: 'assistant', content: 'Current answer' },
    ]),
  ).toBe('Current answer');
});

it('takes what was said before the last tool, when nothing was said after it', () => {
  expect(
    currentTurnText([
      { id: '1', role: 'assistant', content: 'I am saving the report.' },
      { id: '2', role: 'reasoning', content: 'Now the date.' },
      { id: '3', role: 'assistant', content: '', toolCalls: [] },
    ]),
  ).toBe('I am saving the report.');
});
