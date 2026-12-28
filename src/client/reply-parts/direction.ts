const RIGHT_TO_LEFT = /^\P{L}*[\p{Script=Arabic}\p{Script=Hebrew}]/u;

/** By the first letter, as a browser does it for dir="auto". */
export const textDirection = (text: string): 'rtl' | 'ltr' =>
  RIGHT_TO_LEFT.test(text) ? 'rtl' : 'ltr';

const textsOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : value && typeof value === 'object'
      ? Object.values(value).map(textsOf).join(' ')
      : '';
/** The direction of a whole drawing: by the first letter in it. */
export const directionOf = ({ kind: _kind, ...said }: { kind: string }) =>
  textDirection(textsOf(said));
