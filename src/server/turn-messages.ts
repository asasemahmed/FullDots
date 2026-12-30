// Gives each stretch of assistant text in one agent run its own message.
//
// The runtime streams a whole run into a single assistant message: every piece of text is appended to
// it and every tool call is attached to it. A short line said before acting ("Let me open the page.")
// and the answer given after the work then run together in one bubble, and the transcript cannot tell
// which came first. Here, text that resumes after tool calls starts a new message, and a tool call is
// attached to the message that is current when it starts. A thought after tool calls starts one too, so the transcript reads in the order things
// happened.
import { randomUUID } from 'node:crypto';
import { EventType, type BaseEvent } from '@ag-ui/core';

type Chunk = BaseEvent & {
  messageId?: string;
  parentMessageId?: string;
  delta?: string;
};

/** Some models, such as DeepSeek's, write the end of a thought at the start of their text. */
const THOUGHT_ENDS = ['</think>', '</thinking>', '</thought>', '</thoughts>'];
const LEADING_THOUGHT_ENDS =
  /^(\s*<\s*\/\s*(think|thinking|thought|thoughts)\s*>)+/;

export class TurnMessages {
  /** The id the runtime uses for the whole run. Learned from the first event that carries it. */
  private base?: string;
  /** The id of the message text and tool calls currently belong to. */
  private segment?: string;
  private count = 0;
  /** A tool call has started since the last text, so the next text is a new message. */
  private afterTools = false;
  /** The current message already has text. */
  private shown = false;
  /** The start of a message that may still become the end of a thought. */
  private held = '';

  /** Rewrites one runtime event. It returns nothing for text that would only add blank space. */
  map(event: BaseEvent): BaseEvent[] {
    const chunk = event as Chunk;
    if (event.type === EventType.TEXT_MESSAGE_CHUNK) return this.text(chunk);
    // Clients put a tool's result right after the message that called it, so calls made before and after a
    // thought must not share one.
    if (event.type === EventType.REASONING_START && this.afterTools) {
      this.nextSegment();
      this.shown = false;
    }
    if (event.type === EventType.TOOL_CALL_START) {
      this.base ??= chunk.parentMessageId;
      this.segment ??= this.base;
      this.held = '';
      if (chunk.parentMessageId !== this.base || !this.segment) return [event];
      this.afterTools = true;
      return [{ ...chunk, parentMessageId: this.segment } as BaseEvent];
    }
    return [event];
  }

  /** Text of our own, always in a message of its own, for example why a turn was cut short. */
  notice(text: string): BaseEvent[] {
    this.base ??= randomUUID();
    this.held = '';
    if (this.shown || this.afterTools) this.afterTools = true;
    return this.text({
      type: EventType.TEXT_MESSAGE_CHUNK,
      role: 'assistant',
      messageId: this.base,
      delta: text,
    } as Chunk);
  }

  /**
   * Why a finished turn has no whole answer, or undefined when it has one. Without this, a text that the
   * model broke off looks complete, and steps without a word after them look like silence.
   */
  unfinished(event: BaseEvent, spoken: boolean): string | undefined {
    if (event.type !== EventType.RUN_FINISHED) return undefined;
    const { metadata } = event as {
      metadata?: { tanstack?: { finishReason?: unknown } };
    };
    switch (metadata?.tanstack?.finishReason) {
      case 'length':
        return this.shown && !this.afterTools
          ? 'My reply reached the length limit and stops here. Write “continue” and I will go on.'
          : 'I used up the length limit of one reply before I could write an answer. Ask for a smaller part, or set a lower thinking effort for me.';
      case 'content_filter':
        return 'The AI provider stopped this reply with its content filter. Try to ask in other words, or choose another model.';
      case 'stop':
        return spoken && this.afterTools
          ? 'I did the steps above, but the model wrote no answer. Ask me what came out of it.'
          : undefined;
      default:
        return undefined;
    }
  }

  private nextSegment() {
    this.segment = `${this.base}-${++this.count}`;
    this.afterTools = false;
  }

  private text(chunk: Chunk): BaseEvent[] {
    this.base ??= chunk.messageId;
    this.segment ??= this.base;
    if (chunk.messageId !== this.base || typeof chunk.delta !== 'string')
      return [chunk];
    const startsMessage = !this.shown || this.afterTools;
    if (!startsMessage)
      return [{ ...chunk, messageId: this.segment } as BaseEvent];
    // Leading blank space would make an empty-looking bubble, or one that starts with a gap.
    const delta = (this.held + chunk.delta)
      .replace(LEADING_THOUGHT_ENDS, '')
      .trimStart();
    // shortcut: a message that is only "<" or a cut-off "</think" is not shown; it says nothing.
    const bare = delta.replace(/\s/g, '');
    this.held = THOUGHT_ENDS.some((end) => end.startsWith(bare)) ? delta : '';
    if (!delta || this.held) return [];
    if (this.afterTools) this.nextSegment();
    this.shown = true;
    return [{ ...chunk, messageId: this.segment, delta } as BaseEvent];
  }
}
