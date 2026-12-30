import { isComposingKey } from './composing';
import { readFlag } from './sidebar/hooks';

/** Settings → Keyboard: Ctrl or ⌘ with Enter sends, and Enter alone starts a new line. */
export const SEND_WITH_CTRL = 'fulldots.composer.send-with-ctrl';

export function shouldSubmitComposerOnKeyDown(event: {
  key: string;
  shiftKey: boolean;
  ctrlKey?: boolean;
  metaKey?: boolean;
  nativeEvent: {
    isComposing?: boolean;
    keyCode?: number;
  };
}) {
  if (event.key !== 'Enter' || event.shiftKey || isComposingKey(event))
    return false;
  return !readFlag(SEND_WITH_CTRL, false) || !!(event.ctrlKey || event.metaKey);
}
