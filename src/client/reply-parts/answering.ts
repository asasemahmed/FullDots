// Answering a Dot from its reply: a click on a choice, or a form that is sent. Both only send a message as the
// owner, made of what they see. What a Dot may do then is decided as after any other message.
import { createContext } from 'react';
import type { Message } from '@ag-ui/core';
import { lastQuestion } from '../../shared/reply-parts/as-text';
import { pressedOn, turnSource } from '../chat-turns';
import { ownerText } from '../message-actions/retries';

export interface Answering {
  /** The reply that asks. */
  messageId: string;
  /** Its whole text: only the last question in it can be answered. */
  reply: string;
  /** `soon`: the reply can be answered as soon as the Dot is done. */
  state: 'open' | 'soon' | 'past';
  /** What the owner answered, also while that still waits to go out. */
  answer?: string;
  /** False when too many messages wait already. */
  send(text: string): boolean;
}
/** Undefined where a reply is only read, such as in an earlier attempt. */
export const AnsweringContext = createContext<Answering | undefined>(undefined);

const bare = (code: string) => code.replace(/^[ \t>]+/gm, '').trim();
/** Whether the last question of a reply is in this block. */
export function asksLast(reply: string, code: string): boolean {
  const last = lastQuestion(reply);
  return last !== undefined && bare(last) === bare(code);
}

/** What the owner answered to a reply by a click, from the messages of the chat. */
export function answerTo(
  messages: readonly Message[],
  replyId: string,
): string | undefined {
  const content = messages.findLast(
    (message) => pressedOn(message) === replyId,
  )?.content;
  return typeof content === 'string' ? ownerText(content) : undefined;
}

/** The newest reply, when the owner wrote nothing after it. */
export function openReply(messages: readonly Message[]): string | undefined {
  const last = messages.findLast(
    (message) =>
      typeof message.content === 'string' &&
      !!message.content.trim() &&
      (message.role === 'assistant' ||
        (message.role === 'user' && !turnSource(message))),
  );
  return last?.role === 'assistant' ? last.id : undefined;
}

const SECRET = new RegExp(
  [
    'pass(?:word|code|phrase|wort)s?',
    'kennwort|mot de passe|contraseña|senha|wachtwoord|parola|hasło|пароль',
    '(?:api|access|private|secret|license) ?key',
    '(?:api|access|auth|bot|refresh) ?token',
    '(?:client|app) ?secret',
    'pin (?:code|number)|cv[cv]2?|otp|2fa',
    '(?:security|verification|one time|login) code',
    '(?:credit |debit |bank )?card (?:number|details)',
  ]
    .map((words) => `(?<!\\p{L})(?:${words})(?!\\p{L})`)
    .concat(
      '^(?:pin|token|secret|key)$',
      'كلمة (?:ال)?(?:سر|مرور)|الرقم السري|رمز التحقق',
      '密码|密碼|パスワード|비밀번호',
    )
    .join('|'),
  'iu',
);
/** A field that seems to ask for something that has no place in a chat. By its words, so it can miss one. */
export const asksForSecret = (label: string) =>
  SECRET.test(label.replace(/[_-]+/g, ' ').replace(/\s*[:*?]+\s*$/, ''));
