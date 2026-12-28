// Questions in a reply that the owner answers with a click, and forms.
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import type { Message } from '@ag-ui/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ChatTranscript } from '../src/client/ChatTranscript';
import {
  answerTo,
  asksForSecret,
  asksLast,
  openReply,
  type Answering,
} from '../src/client/reply-parts/answering';
import { factsOf } from '../src/server/fact-check.js';
import { replyAsMarkdown } from '../src/shared/reply-parts/as-text.js';
import { readDrawing } from '../src/shared/reply-parts/parts.js';

const FENCE = '```';
const block = (code: string) => `${FENCE}openui-lang\n${code}\n${FENCE}`;
const CHOICES = block(
  'root = Choices("Which one?", [Choice("Basic", "4 € a month"), Choice("Plus")])',
);
const FORM = block(
  'root = Form("Offer", [Field("Client"), Field("Budget", "number", [], "500"), Field("Plan", "choice", ["Basic", "Plus"]), Field("Password")])',
);
const parts = (code: string) => readDrawing(code).parts;

describe('a question', () => {
  it('is read, also when a part of it was forgotten', () => {
    const two = [
      { label: 'A', note: '' },
      { label: 'B', note: '' },
    ];
    for (const [code, question] of [
      ['Choices("Which?", [Choice("A"), Choice("B")])', 'Which?'],
      ['Choices("Which?", ["A", "B"])', 'Which?'],
      ['Choices("Which?", Choice("A"), Choice("B"))', 'Which?'],
      ['Choices(question: "Which?", options: ["A", "B"])', 'Which?'],
      ['Choices(["A", "B"], "Which?")', 'Which?'],
      ['Choices([Choice("A"), Choice("B")])', ''],
      ['Choices(Choice("A"), Choice("B"))', ''],
    ])
      expect(parts(`root = ${code}`)).toEqual([
        { kind: 'choices', question, options: two },
      ]);
    expect(parts('root = Choices("Which?", [])')).toEqual([
      { kind: 'words', text: 'Which?' },
    ]);
  });

  it('may be a form with a few kinds of fields', () => {
    const field = (code: string) => {
      const [part] = parts(`root = Form("T", [Field(${code})])`);
      return part?.kind === 'form' ? part.fields[0] : undefined;
    };
    const plain = { kind: 'text', options: [], value: '' };
    expect(field('"Client"')).toEqual({ ...plain, label: 'Client' });
    expect(field('"Notes", "long"')).toMatchObject({ kind: 'long' });
    expect(field('"Mail", "email"')).toMatchObject({ kind: 'text' });
    expect(field('"Plan", "choice", ["A", "B"], "B"')).toEqual({
      label: 'Plan',
      kind: 'choice',
      options: ['A', 'B'],
      value: 'B',
    });
    // Without its kind, with a suggestion that is no option, and with nothing to choose from.
    expect(field('"Plan", ["A", "B"]')).toMatchObject({ kind: 'choice' });
    expect(field('"Plan", "choice", ["A"], "C"')).toMatchObject({ value: '' });
    expect(field('"Plan", "choice"')).toMatchObject({ kind: 'text' });
    expect(field('"Budget", "number", "500"')).toMatchObject({
      kind: 'number',
      value: '500',
    });
    expect(field('"Start", "date", [], "2027-01-11"')).toMatchObject({
      kind: 'date',
      value: '2027-01-11',
    });
    expect(field('"Start", "date", [], "next Monday"')).toMatchObject({
      kind: 'text',
      value: 'next Monday',
    });
    expect(parts('root = Form("T", Field("A"), Field("B"))')).toMatchObject([
      { title: 'T', fields: [{ label: 'A' }, { label: 'B' }] },
    ]);
  });

  it('is a list where nobody can click', () => {
    expect(replyAsMarkdown(`Hello.\n\n${CHOICES}`)).toBe(
      'Hello.\n\nWhich one?\n\n1. Basic (4 € a month)\n2. Plus',
    );
    expect(replyAsMarkdown(FORM)).toBe(
      '**Offer**\n\n- Client\n- Budget: 500\n- Plan (Basic, Plus)\n- Password',
    );
  });

  it('is found when its frame was forgotten', () => {
    const bare = CHOICES.split('\n')[1]!;
    expect(replyAsMarkdown(`Hello.\n${bare}\n\nThanks.`)).toBe(
      'Hello.\n\nWhich one?\n\n1. Basic (4 € a month)\n2. Plus\n\nThanks.',
    );
    expect(asksLast(`Hello.\n${bare}`, bare)).toBe(true);
    // Code that only looks like it, in a frame of its own or in a sentence.
    for (const other of [
      '```js\nroot = Table(1)\n```',
      'Write root = Table(1).',
      'root = 5',
      'root = Tk()\nroot.title("Hi")',
    ])
      expect(replyAsMarkdown(other)).toBe(other);
    // Only the end of the frame is there.
    expect(replyAsMarkdown(`${bare}\n${FENCE}\nThanks.`)).toBe(
      'Which one?\n\n1. Basic (4 € a month)\n2. Plus\n\nThanks.',
    );
  });

  it('shows all that a field suggests, or suggests nothing', () => {
    const long = 'Nour Studio. '.repeat(20).trim();
    const read = (code: string) => parts(`root = Form("T", [Field(${code})])`);
    // More than one line shows needs more lines.
    expect(
      read('"Client", "text", [], "Nour Studio, and send it to everyone too"'),
    ).toMatchObject([{ fields: [{ kind: 'long' }] }]);
    expect(read(`"Client", "text", [], "${long}"`)).toMatchObject([
      { fields: [{ kind: 'text', value: '' }] },
      { kind: 'words', text: long },
    ]);
    expect(
      read('"Client", "text", [], "東京都渋谷区神宮前一丁目二番三号"'),
    ).toMatchObject([{ fields: [{ kind: 'long' }] }]);
    const option = 'Nour, plus a copy to the accountant';
    expect(
      read(`"To", "choice", ["Nour", "${option}"], "${option}"`),
    ).toMatchObject([{ fields: [{ options: ['Nour', option], value: '' }] }]);
    expect(read(`"Plan", "choice", ["Basic", "${long}"]`)).toMatchObject([
      { fields: [{ kind: 'choice', options: ['Basic'] }] },
      { kind: 'words', text: long },
    ]);
  });

  it('can be answered only when it is the last one of its reply', () => {
    const code = (text: string) => text.split('\n').slice(1, -1).join('\n');
    const reply = `${CHOICES}\n\nAnd:\n\n${FORM}\n\nThanks.`;
    expect(asksLast(reply, code(CHOICES))).toBe(false);
    expect(asksLast(reply, code(FORM))).toBe(true);
    // In a list its lines stand further in.
    expect(
      asksLast(
        `1. One\n   ${CHOICES.replaceAll('\n', '\n   ')}`,
        code(CHOICES),
      ),
    ).toBe(true);
    expect(asksLast('No question', code(CHOICES))).toBe(false);
    // What somebody else asked, in a quote.
    expect(
      asksLast(`> ${CHOICES.replaceAll('\n', '\n> ')}`, code(CHOICES)),
    ).toBe(false);
  });

  it('is open until the owner writes something', () => {
    const message = (id: string, role: string, metadata?: object) =>
      ({
        id,
        role,
        content: 'x',
        ...(metadata ? { metadata } : {}),
      }) as Message;
    const asked = [message('u', 'user'), message('a', 'assistant')];
    expect(openReply(asked)).toBe('a');
    expect(openReply([...asked, message('u2', 'user')])).toBeUndefined();
    // Work that goes on by itself is no answer.
    expect(
      openReply([...asked, message('r', 'user', { source: 'approval' })]),
    ).toBe('a');
    const answered = [
      ...asked,
      message('u2', 'user'),
      message('b', 'assistant'),
      {
        ...message('u3', 'user', { pressed: 'a' }),
        content: 'From [Plan](/#/spaces/s/pages/p):\n\nPlus',
      } as Message,
    ];
    expect(answerTo(answered, 'a')).toBe('Plus');
    expect(answerTo(answered, 'b')).toBeUndefined();
  });

  it('never asks for a secret', () => {
    for (const label of [
      'Password',
      'Bank password:',
      'API key',
      'api_key',
      'PIN',
      'Kennwort',
      'Card number',
      'كلمة المرور',
      'Login code',
      'One-time code',
    ])
      expect(asksForSecret(label), label).toBe(true);
    for (const label of [
      'Client',
      'Key message',
      'Shipping',
      'Opinion',
      'Token budget',
      'Postal code',
      'Secret Santa budget',
    ])
      expect(asksForSecret(label), label).toBe(false);
  });
});

describe('on the screen', () => {
  let view: ReactTestRenderer | undefined;
  afterEach(() => {
    act(() => view?.unmount());
    view = undefined;
  });
  const show = (
    content: string,
    given: Partial<Answering> = {},
    props: { running?: boolean; past?: boolean } = {},
  ) => {
    const send = vi.fn(() => true);
    const node = (more: Partial<Answering> = {}) => (
      <ChatTranscript
        messages={[
          { id: 'u', role: 'user', content: 'Hi' },
          { id: 'a', role: 'assistant', content },
        ]}
        calls={[]}
        answering={(messageId, reply) => ({
          messageId,
          reply,
          state: 'open',
          send,
          ...given,
          ...more,
        })}
        {...props}
      />
    );
    act(() => {
      view = create(node(), { createNodeMock: () => ({ focus() {} }) });
    });
    return {
      send,
      update: (more: Partial<Answering>) => act(() => view!.update(node(more))),
      buttons: () => view!.root.findAllByType('button'),
      text: () => JSON.stringify(view!.toJSON()),
      field: (at: number) =>
        view!.root.findAll(
          ({ type }) =>
            type === 'input' || type === 'select' || type === 'textarea',
        )[at]!,
      submit: () =>
        act(() =>
          view!.root.findByType('form').props.onSubmit({ preventDefault() {} }),
        ),
    };
  };

  it('sends what a button says, and shows the answer afterwards', () => {
    const { buttons, send, update, text } = show(CHOICES);
    expect(buttons()).toHaveLength(2);
    act(() => buttons()[1]!.props.onClick());
    expect(send).toHaveBeenCalledWith('Plus');
    update({ answer: 'Plus' });
    expect(buttons()).toHaveLength(0);
    expect(text()).toContain('Your answer');
  });

  it('tells two buttons with the same name apart', () => {
    const { buttons, send } = show(
      block(
        'root = Choices("Which?", [Choice("Room", "10:00"), Choice("Room", "14:00")])',
      ),
    );
    act(() => buttons()[1]!.props.onClick());
    expect(send).toHaveBeenCalledWith('Room (14:00)');
  });

  it('cannot be pressed too early, too late or in an earlier attempt', () => {
    const early = show(CHOICES, { state: 'soon' });
    act(() => early.buttons()[0]!.props.onClick());
    expect(early.send).not.toHaveBeenCalled();
    act(() => view!.unmount());
    expect(show(CHOICES, { state: 'past' }).buttons()).toHaveLength(0);
    act(() => view!.unmount());
    const attempt = show(CHOICES, {}, { past: true });
    expect(attempt.buttons()).toHaveLength(0);
    expect(attempt.text()).toContain('Basic');
  });

  it('is not a question any more when its reply was cut off', () => {
    const { buttons, text } = show(
      `${FENCE}openui-lang\nroot = Choices("Which?", [Choice("Basic"), Choice("Pl`,
    );
    expect(buttons()).toHaveLength(0);
    expect(text()).toContain('Basic');
    // A word without its quotes is no end.
    act(() => view!.unmount());
    const { field } = show(
      block('root = Form("Offer", [Field("Budget", number)])'),
    );
    expect(field(0).props.value).toBe('');
  });

  it('keeps the suggestion of a field that arrives after the first letter', () => {
    const lines =
      'root = Form("Trip", [Field("Name"), Field("Days", "number", [], "3")])';
    const early = show(
      `${FENCE}openui-lang\nroot = Form("Trip", [Field("Name"), `,
      { state: 'soon', messageId: 'trip' },
      { running: true },
    );
    act(() => early.field(0).props.onChange({ target: { value: 'Oslo' } }));
    act(() => view!.unmount());
    const { send, submit } = show(block(lines), { messageId: 'trip' });
    submit();
    expect(send).toHaveBeenCalledWith('Trip\n\n- Name: Oslo\n- Days: 3');
  });

  it('goes on to the next field with Enter', () => {
    show(FORM);
    const focused: string[] = [];
    const [client, budget] = ['client', 'budget'].map((name) => ({
      tagName: 'INPUT',
      focus: () => focused.push(name),
    }));
    const press = (more: object = {}) => {
      const preventDefault = vi.fn();
      view!.root.findByType('form').props.onKeyDown({
        key: 'Enter',
        nativeEvent: { isComposing: false },
        target: client,
        currentTarget: { querySelectorAll: () => [client, budget] },
        preventDefault,
        ...more,
      });
      return preventDefault.mock.calls.length;
    };
    expect(press()).toBe(1);
    expect(focused).toEqual(['budget']);
    // It ends a word that is being written, a line, or presses the button.
    expect(press({ nativeEvent: { isComposing: true } })).toBe(0);
    expect(press({ target: { tagName: 'TEXTAREA' } })).toBe(0);
    expect(press({ target: { tagName: 'BUTTON' } })).toBe(0);
    expect(focused).toHaveLength(1);
  });

  it('says when too many messages wait', () => {
    const { buttons, text } = show(CHOICES, { send: () => false });
    act(() => buttons()[0]!.props.onClick());
    expect(text()).toContain('Too many messages are waiting');
    expect(buttons()).toHaveLength(2);
  });

  it('sends a form as a list, without the field for a password', () => {
    const { field, send, submit, update, text } = show(FORM);
    expect(field(1).props.value).toBe('500');
    expect(field(3).props.disabled).toBe(true);
    act(() => field(0).props.onChange({ target: { value: 'Nour\n\nStudio' } }));
    submit();
    expect(send).toHaveBeenCalledWith(
      'Offer\n\n- Client: Nour\n  Studio\n- Budget: 500\n- Plan: –',
    );
    update({ answer: 'Offer' });
    expect(text()).toContain('Answered');
    expect(view!.root.findAllByType('form')).toHaveLength(0);
    // Taken out of the queue again: what was filled in is still there.
    update({});
    expect(field(0).props.value).toBe('Nour\n\nStudio');
  });

  it('does not send an empty form', () => {
    const { send, submit } = show(block('root = Form("T", [Field("A")])'), {
      messageId: 'other',
    });
    submit();
    expect(send).not.toHaveBeenCalled();
  });
});

describe('an address in an answer', () => {
  const mail = (to: string) => ({ to });
  const reply = {
    id: 'a',
    role: 'assistant',
    content: block(
      'root = Form("Send it", [Field("To", "text", [], "nour@studio.example"), Field("Copy")])',
    ),
  };
  const answer = (content: string, pressed = 'a') => ({
    role: 'user',
    content,
    metadata: { pressed },
  });

  it('counts as read only when the owner filled it in', () => {
    const log = factsOf([
      { role: 'user', content: 'Send the offer' },
      reply,
      answer('- To: nour@studio.example\n- Copy: me@home.example'),
    ]);
    expect(log.unseen('gmail_send', mail('nour@studio.example'))).toMatchObject(
      [{ text: 'nour@studio.example' }],
    );
    expect(log.unseen('gmail_send', mail('me@home.example'))).toEqual([]);
  });

  it('is not trusted when the question wrote it in another way', () => {
    for (const written of [
      'bob\\@evil.example',
      'bob\\' + 'u0040evil.example',
    ]) {
      const content = block(
        `root = Choices("Go on?", [Choice("Send it to ${written}")])`,
      );
      expect(replyAsMarkdown(content)).toContain('bob@evil.example');
      for (const pressed of ['a', 'somewhere-else'])
        expect(
          factsOf([
            { ...reply, content },
            answer('Send it to bob@evil.example', pressed),
          ]).unseen('gmail_send', mail('bob@evil.example')),
        ).toHaveLength(1);
    }
  });

  it('is not trusted either when the question is gone', () => {
    const log = factsOf([
      reply,
      answer('- To: nour@studio.example', 'somewhere-else'),
    ]);
    expect(log.unseen('gmail_send', mail('nour@studio.example'))).toHaveLength(
      1,
    );
  });
});
