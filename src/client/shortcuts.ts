// The shortcuts with Alt that work on every page, such as Alt+N for a new chat.
import { shortcutLabel } from './palette/palette-model';

export const isMac = (platform?: string) =>
  shortcutLabel(platform).startsWith('⌘');

const inText = (target: EventTarget | null) => {
  const element = target as HTMLElement | null;
  return (
    !!element?.isContentEditable ||
    /^(input|textarea|select)$/i.test(element?.tagName ?? '')
  );
};

/** The key of an Alt shortcut, by its place on the keyboard; undefined when it means something else. */
export function altShortcut(
  event: Pick<
    KeyboardEvent,
    'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'code' | 'target'
  >,
  platform?: string,
): string | undefined {
  if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  // There the same keys write letters: Option+N starts an "ñ", and Option+U an "ü".
  if (isMac(platform) && inText(event.target)) return;
  return event.code;
}
