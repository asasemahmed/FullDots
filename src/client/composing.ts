/**
 * Whether a key press belongs to an input method (IME) that is still composing a word, as for
 * Japanese, Chinese and Korean. Enter then confirms the suggestion and Escape drops it: the field
 * must not act on either. Safari reports the confirming Enter only by key code 229.
 */
export const isComposingKey = (event: {
  nativeEvent: { isComposing?: boolean; keyCode?: number };
}) => !!event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
