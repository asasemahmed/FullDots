// A Chat Completions request, as OpenAI's Responses API takes it. Covers what FullDots sends.
import type { Reasoning } from './reasoning.js';

export interface ChatToolCall {
  id: string;
  function: { name: string; arguments: string };
}
export type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: string } };
export type ChatMessage =
  | { role: 'system' | 'developer'; content: string }
  | { role: 'user'; content: string | ChatPart[] }
  | {
      role: 'assistant';
      content?: string | null;
      tool_calls?: ChatToolCall[];
    }
  | { role: 'tool'; tool_call_id: string; content: string };
export interface ChatRequest {
  model: string;
  messages: ChatMessage[];
  tools?: {
    function: {
      name: string;
      description?: string;
      parameters?: unknown;
      strict?: boolean;
    };
  }[];
  tool_choice?: string | { function: { name: string } };
  parallel_tool_calls?: boolean;
  temperature?: number;
  top_p?: number;
  max_tokens?: number;
  max_completion_tokens?: number;
  reasoning_effort?: string;
  stream?: boolean;
}

/** The smallest limit the Responses API accepts. */
const OUTPUT_TOKENS_MIN = 16;

const toPart = (part: ChatPart) =>
  part.type === 'text'
    ? { type: 'input_text', text: part.text }
    : {
        type: 'input_image',
        image_url: part.image_url.url,
        detail: part.image_url.detail ?? 'auto',
      };

function toItems(message: ChatMessage, reasoning: Reasoning): unknown[] {
  switch (message.role) {
    case 'user':
      return [
        {
          role: 'user',
          content:
            typeof message.content === 'string'
              ? message.content
              : message.content.map(toPart),
        },
      ];
    case 'assistant':
      return [
        ...(message.content
          ? [{ role: 'assistant', content: message.content }]
          : []),
        ...(message.tool_calls ?? []).flatMap((call) => [
          ...reasoning.before(call.id),
          {
            type: 'function_call',
            call_id: call.id,
            name: call.function.name,
            arguments: call.function.arguments,
          },
        ]),
      ];
    case 'tool':
      return [
        {
          type: 'function_call_output',
          call_id: message.tool_call_id,
          output: message.content,
        },
      ];
    default:
      return [];
  }
}

const isInstruction = (
  message: ChatMessage,
): message is Extract<ChatMessage, { role: 'system' | 'developer' }> =>
  message.role === 'system' || message.role === 'developer';

export function toResponsesRequest(chat: ChatRequest, reasoning: Reasoning) {
  const instructions = chat.messages
    .filter(isInstruction)
    .map(({ content }) => content)
    .join('\n');
  const limit = chat.max_completion_tokens ?? chat.max_tokens;
  const choice = chat.tool_choice;
  // JSON leaves out what is undefined.
  return {
    model: chat.model,
    instructions: instructions || undefined,
    input: chat.messages.flatMap((message) => toItems(message, reasoning)),
    tools: chat.tools?.map(({ function: tool }) => ({
      type: 'function',
      ...tool,
      // Left out, it would mean strict here, and change the schema of a tool.
      strict: tool.strict ?? false,
    })),
    tool_choice:
      typeof choice === 'object'
        ? { type: 'function', name: choice.function.name }
        : choice,
    parallel_tool_calls: chat.parallel_tool_calls,
    temperature: chat.temperature,
    top_p: chat.top_p,
    max_output_tokens:
      limit === undefined ? undefined : Math.max(limit, OUTPUT_TOKENS_MIN),
    reasoning: chat.reasoning_effort
      ? { effort: chat.reasoning_effort }
      : undefined,
    stream: chat.stream,
    // By default OpenAI keeps every response for later use. FullDots has the chat itself.
    store: false,
    // Without its own copy, it has to be asked for (see reasoning.ts).
    include: ['reasoning.encrypted_content'],
  };
}
