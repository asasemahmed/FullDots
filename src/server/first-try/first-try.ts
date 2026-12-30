// The owner's own try first. When a request is about something they want to stay good at, the Dot asks what
// they would do, and the turn ends there. Their next message is the answer, whatever it says: FullDots does
// not offer the tool in that turn, so nobody is asked twice for one request.
import type { Message } from '@ag-ui/core';
import { defineTool } from '@copilotkit/runtime/v2';
import type { AnyTextAdapter } from '@tanstack/ai';
import { z } from 'zod';
import { ASK_FOR_TRY } from '../../shared/first-try.js';
import type { TurnSource } from '../../shared/types.js';
import { answeringWith, say, streamOf } from '../scripted-calls.js';

interface Asked {
  topic: string;
  question: string;
}

const quote = (text: string) => JSON.stringify(text);

const askPrompt = (topics: readonly string[]) =>
  `The user wants to stay good at some things and tries first before you help: ${topics.map(quote).join(', ')}. When their newest message asks you to do one of these for them, call ${ASK_FOR_TRY} before anything else: one short question about what they would do, and why. Do not hint at your own answer. Do not ask when the request only touches one of these things, when they already give a version or reasons of their own, when it changes or goes on with work in this conversation, when they only want a fact or an explanation, or when they say that it is urgent or that you should just do it.`;

const helpPrompt = ({ topic, question }: Asked) =>
  `The user wants to stay good at ${quote(topic)}, so you asked for their own try first: ${quote(question)} Their newest message is the answer. If it holds a try, help them to make it better: say what works in it, then the one or two things that matter most, and why. Check it against what you can look up, such as earlier work in their Spaces. Then give the improved version, and keep what is theirs. If they would rather have you do it, do the whole request from before now and say nothing about trying.`;

/** The question the newest message of the user answers, if the turn before it ended with one. */
function askedBefore(messages: readonly Message[]): Asked | undefined {
  const newest = messages.findLastIndex(({ role }) => role === 'user');
  for (const message of messages.slice(0, Math.max(newest, 0)).reverse()) {
    if (message.role === 'user') return undefined;
    if (message.role !== 'assistant') continue;
    const call = message.toolCalls?.find(
      (item) => item.function.name === ASK_FOR_TRY,
    );
    if (!call) continue;
    try {
      const { topic, question } = JSON.parse(
        call.function.arguments,
      ) as Partial<Asked>;
      return { topic: String(topic), question: String(question) };
    } catch {
      return undefined;
    }
  }
  return undefined;
}

export class FirstTry {
  readonly prompt: string;
  private readonly answered: boolean;
  private question?: string;

  private constructor(
    private topics: readonly string[],
    asked: Asked | undefined,
  ) {
    this.answered = !!asked;
    this.prompt = asked ? helpPrompt(asked) : askPrompt(topics);
  }

  /** Only where the owner asks for something themselves and is there to answer. */
  static forTurn(turn: {
    topics: readonly string[] | undefined;
    source: TurnSource | 'chat';
    messages: readonly Message[];
  }): FirstTry | undefined {
    const { topics, source, messages } = turn;
    if (!topics?.length || (source !== 'chat' && source !== 'channel'))
      return undefined;
    return new FirstTry(topics, askedBefore(messages));
  }

  tools() {
    if (this.answered) return [];
    return [
      defineTool({
        name: ASK_FOR_TRY,
        description:
          'Ask the user for their own try at something they want to stay good at, before you help with it. Your turn ends with the question.',
        parameters: z
          .object({
            topic: z
              .enum(this.topics as [string, ...string[]])
              .describe('What they want to stay good at.'),
            question: z
              .string()
              .trim()
              .min(1)
              .max(400)
              .describe(
                "One short question in the user's language that is about this request, such as: What would you charge for this, and why?",
              ),
          })
          .strict(),
        execute: async ({ topic, question }) => {
          this.question = question;
          return { status: 'asked', topic };
        },
      }),
    ];
  }

  /** The Dot's model, which is not asked again after the question: the question is the reply. */
  adapter<Adapter extends AnyTextAdapter>(model: Adapter): Adapter {
    return answeringWith(model, (options) =>
      this.question
        ? streamOf(say(this.question, options))
        : model.chatStream(options),
    );
  }
}
