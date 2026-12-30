// How a turn was worked out, in the chat: one list of steps a turn, live only until the reply starts.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Message } from '@ag-ui/core';
import { ChatTranscript } from '../src/client/ChatTranscript';
import { buildTranscriptItems, inOrder } from '../src/client/chat-turns';
import { splitThought } from '../src/client/thinking/TurnSteps';

const user = (id: string): Message => ({ id, role: 'user', content: 'Go' });
const thought = (id: string, content: string): Message => ({
  id,
  role: 'reasoning',
  content,
});
const step = (id: string): Message => ({
  id,
  role: 'assistant',
  toolCalls: [
    {
      id: `call-${id}`,
      type: 'function',
      function: { name: 'computer_navigate', arguments: '{}' },
    },
  ],
});
const reply: Message = { id: 'a', role: 'assistant', content: 'Done.' };
const show = (messages: Message[], running = false) =>
  renderToStaticMarkup(
    <ChatTranscript
      messages={messages}
      calls={[]}
      running={running}
      bubbleActions={() => <i>actions</i>}
    />,
  );

describe('steps in the transcript', () => {
  it('gathers a turn in one block, and keeps its computer steps together', () => {
    const items = buildTranscriptItems(
      [
        user('u1'),
        thought('t0', ' '),
        thought('t1', 'First'),
        step('s1'),
        thought('t2', 'Second'),
        step('s2'),
        reply,
        user('u2'),
        thought('t3', 'Third'),
      ],
      [],
    );
    expect(items.map((item) => item.kind)).toEqual([
      'bubble',
      'steps',
      'activity',
      'bubble',
      'bubble',
      'steps',
    ]);
    expect(items[1]).toMatchObject({
      steps: [{ thought: 'First' }, { thought: 'Second' }],
    });
  });

  it('opens the steps while they come in and folds them after', () => {
    const live = show([user('u'), thought('t', 'Hmm')], true);
    expect(live).toContain('Thinking');
    expect(live).toContain('aria-expanded="true"');
    const after = show([user('u'), thought('t', 'Hmm'), reply]);
    expect(after).toContain('aria-expanded="false"');
    expect(after).toContain('inert');
    expect(after).not.toContain('Thinking');
  });

  it('puts a tool after the thought that led to it, also when one message holds every call', () => {
    const call = (id: string) => ({
      id,
      type: 'function' as const,
      function: { name: 'search_web', arguments: '{}' },
    });
    const done = (id: string): Message => ({
      id: `r-${id}`,
      role: 'tool',
      toolCallId: id,
      content: '{}',
    });
    const [one, two, running] = [call('one'), call('two'), call('running')];
    const steps = [
      { id: 't1', thought: 'First' },
      { call: one },
      { call: two },
      { call: running },
      { id: 't2', thought: 'Second' },
    ];
    const messages: Message[] = [
      user('u'),
      thought('t1', 'First'),
      { id: 'a', role: 'assistant', toolCalls: [one, two, running] },
      done('one'),
      thought('t2', 'Second'),
      done('two'),
    ];
    expect(
      inOrder(steps, messages).map((step) =>
        'call' in step ? step.call.id : step.id,
      ),
    ).toEqual(['t1', 'one', 't2', 'two', 'running']);
  });

  it('makes a step of every titled part of a thought', () => {
    expect(
      splitThought('Start.\n\n**Weighing it.** One\n\n**Next**\nTwo'),
    ).toEqual([
      { title: '', body: 'Start.' },
      { title: 'Weighing it', body: 'One' },
      { title: 'Next', body: 'Two' },
    ]);
    expect(splitThought('**Half a tit')).toEqual([
      { title: '', body: '**Half a tit' },
    ]);
  });

  it('shows tools as steps without any thoughts, with what failed', () => {
    const search = (id: string, name: string, query: string): Message => ({
      id,
      role: 'assistant',
      toolCalls: [
        {
          id: `call-${id}`,
          type: 'function',
          function: { name, arguments: JSON.stringify({ query }) },
        },
      ],
    });
    const result = (id: string, content: unknown): Message => ({
      id: `result-${id}`,
      role: 'tool',
      toolCallId: `call-${id}`,
      content: JSON.stringify(content),
    });
    const picture = {
      id: 'OIP.3SrT3HAecynNWIRt1rAG0wHaEK',
      title: 'A tree',
      url: 'https://example.com/tree',
    };
    const html = show([
      user('u'),
      search('s', 'search_web', 'christmas'),
      result('s', { error: 'No answer' }),
      search('p', 'search_images', 'christmas tree'),
      // An id that is not one of the picture host is never asked for.
      result('p', { pictures: [picture, { ...picture, id: '../../state' }] }),
      reply,
    ]);
    expect(html).toContain('Worked it through');
    expect(html).toContain('2 steps');
    expect(html).toContain('christmas · No answer');
    expect(html).toContain('Finding pictures');
    expect(html).toContain('Open picture 1 of 1: A tree');
    // The shape of the pictures shows only while the search runs.
    const searching = [user('u'), search('p', 'search_images', 'tree')];
    expect(show(searching, true)).toContain('chat-picture-loading');
    expect(show(searching)).not.toContain('chat-picture');
  });

  it('marks the reply being written, and gives it actions once it is done', () => {
    const writing = show([user('u'), reply], true);
    expect(writing).toContain('chat-bubble assistant is-streaming');
    expect(writing.match(/actions/g)).toHaveLength(1);
    const done = show([user('u'), reply]);
    expect(done).toContain('chat-bubble assistant is-latest');
    expect(done.match(/actions/g)).toHaveLength(2);
    // The next turn has begun: the old reply is not the newest any more.
    expect(show([user('u'), reply, user('u2')], true)).not.toMatch(
      /is-streaming|is-latest/,
    );
  });
});
