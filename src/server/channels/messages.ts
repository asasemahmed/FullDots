import type { ChannelNode } from '@copilotkit/channels-core';

export const textNode = (value: string): ChannelNode => ({
  type: 'text',
  props: { value },
});
export const section = (text: string): ChannelNode => ({
  type: 'section',
  props: { children: [textNode(text)] },
});
export function splitReply(text: string): string[] {
  const chunks: string[] = [];
  let part = '',
    cost = 0;
  // Leave room for provider formatting and HTML entity expansion.
  for (const character of text) {
    const size = '&<>"\''.includes(character) ? 6 : character.length;
    if (cost + size > 2400) {
      chunks.push(part);
      part = '';
      cost = 0;
    }
    part += character;
    cost += size;
  }
  if (part) chunks.push(part);
  return chunks;
}
const button = (
  label: string,
  id: string,
  style: 'primary' | 'danger',
): ChannelNode => ({
  type: 'button',
  props: { onClick: { id }, style, children: [textNode(label)] },
});
export function buttons(approve: string, deny: string): ChannelNode[] {
  return [
    section('Review the action details above, then choose Approve or Deny.'),
    {
      type: 'actions',
      props: {
        children: [
          button('Approve', approve, 'primary'),
          button('Deny', deny, 'danger'),
        ],
      },
    },
  ];
}
/** Under what a voice message was sorted into. */
export function keepButton(id: string): ChannelNode[] {
  return [
    section('Keep it as it is, or open the Inbox to change it first.'),
    {
      type: 'actions',
      props: { children: [button('Keep all', id, 'primary')] },
    },
  ];
}
export function safeFailure(error: unknown): string {
  const name =
    error instanceof Error &&
    ['Error', 'TypeError', 'AbortError', 'TimeoutError'].includes(error.name)
      ? error.name
      : 'Error';
  const status =
    error && typeof error === 'object' && 'status' in error
      ? error.status
      : undefined;
  return typeof status === 'number' &&
    Number.isInteger(status) &&
    status >= 100 &&
    status <= 599
    ? `${name} (HTTP ${status})`
    : name;
}
