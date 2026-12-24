// Hides the private names in one request to a model, and tells what the request holds instead.
import type { StandIns } from '../../shared/private-names.js';

/** What a turn hid from its model. Only stand-ins are in it, never a real name. */
export interface HiddenFromModel {
  model: string;
  /** The stand-ins that were used. */
  standIns: string[];
  /** The places with a stand-in, as the model got them. */
  excerpts: string[];
  /** Pictures and the like that were left out. */
  leftOut: number;
}

type Json = Record<string, unknown>;

/** Values that are part of the form of a request, not of what it says. */
const FORM = new Set([
  'type',
  'role',
  'id',
  'tool_call_id',
  'required',
  'format',
  'pattern',
  '$ref',
  '$schema',
]);
const NOT_SENT =
  '[A picture or a recording was here. It was not sent, because private names in it cannot be hidden.]';
/** The code in the example has a digit that no real code has. */
const ABOUT_STAND_INS = `Some names and numbers here are stand-ins, a word and a code such as PersonX1X. Each stands for one real name or number that the user keeps private.
- Write a stand-in exactly as it is wherever the real one belongs, also in tools, files and searches. The real one is put back before the user or a tool sees it.
- Do not ask for the real one, do not guess it, and do not mention stand-ins.`;

const isObject = (value: unknown): value is Json =>
  !!value && typeof value === 'object' && !Array.isArray(value);

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export function hideInRequest(
  body: string,
  { standIns, sendMedia }: { standIns: StandIns; sendMedia: boolean },
): { body: string; hidden?: Omit<HiddenFromModel, 'model'> } {
  const request = JSON.parse(body) as Json;
  const messages = Array.isArray(request.messages)
    ? (request.messages as Json[])
    : [];
  /** Where this turn begins. What was said before it had its own receipt. */
  const turnAt = messages.findLastIndex(({ role }) => role === 'user');
  let isNew = false;
  let any = false;
  let leftOut = 0;
  const used = new Set<string>();
  const excerpts = new Set<string>();

  const hide = (text: string): string => {
    let found = false;
    const hidden = standIns.hide(text, (name) => {
      found = any = true;
      if (isNew) used.add(name.standIn);
    });
    if (found && isNew)
      for (const excerpt of standIns.excerpts(hidden)) excerpts.add(excerpt);
    return hidden;
  };

  /** The arguments of a tool call must stay JSON: a number that is hidden becomes a text. */
  const hideInData = (value: unknown): unknown => {
    if (typeof value === 'string') return hide(value);
    if (typeof value === 'number') {
      const hidden = hide(String(value));
      return hidden === String(value) ? value : hidden;
    }
    if (Array.isArray(value)) return value.map(hideInData);
    if (!isObject(value)) return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [hide(key), hideInData(item)]),
    );
  };
  const hideInArguments = (text: string): string => {
    const data = parse(text);
    if (data === undefined) return hide(text);
    const hidden = JSON.stringify(hideInData(data));
    // Otherwise as it was, to the letter: providers keep what they have read before.
    return hidden === JSON.stringify(data) ? text : hidden;
  };

  const hideIn = (value: unknown, key = ''): unknown => {
    if (FORM.has(key) && !isObject(value)) return value;
    if (typeof value === 'string')
      return key === 'arguments' ? hideInArguments(value) : hide(value);
    if (Array.isArray(value)) return value.map((item) => hideIn(item, key));
    if (!isObject(value)) return value;
    const ofTool = key === 'function' || value.role === 'tool';
    return Object.fromEntries(
      Object.entries(value).map(([name, item]) => [
        name,
        ofTool && name === 'name' ? item : hideIn(item, name),
      ]),
    );
  };
  const hideInPart = (part: unknown): unknown => {
    if (!isObject(part)) return hideIn(part);
    if (typeof (part.text ?? part.refusal) === 'string') return hideIn(part);
    if (sendMedia) return part;
    if (isNew) leftOut++;
    return { type: 'text', text: NOT_SENT };
  };
  const hideInMessage = (message: Json, index: number): Json => {
    isNew = index >= turnAt && message.role !== 'system';
    const { content, ...rest } = message;
    return {
      ...(hideIn(rest) as Json),
      ...(content === undefined
        ? {}
        : {
            content: Array.isArray(content)
              ? content.map(hideInPart)
              : hideIn(content),
          }),
    };
  };

  const said = messages.map(hideInMessage);
  isNew = false;
  const tools = hideIn(request.tools);
  return {
    body: JSON.stringify({
      ...request,
      ...(request.messages === undefined
        ? {}
        : { messages: any ? withNote(said) : said }),
      ...(tools === undefined ? {} : { tools }),
    }),
    ...(used.size || leftOut
      ? {
          hidden: {
            standIns: [...used],
            excerpts: [...excerpts],
            leftOut,
          },
        }
      : {}),
  };
}

function withNote(messages: Json[]): Json[] {
  const [first, ...others] = messages;
  if (first?.role !== 'system')
    return [{ role: 'system', content: ABOUT_STAND_INS }, ...messages];
  const content = Array.isArray(first.content)
    ? [...first.content, { type: 'text', text: ABOUT_STAND_INS }]
    : `${String(first.content)}\n\n${ABOUT_STAND_INS}`;
  return [{ ...first, content }, ...others];
}
