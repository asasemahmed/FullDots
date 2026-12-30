/*
 * How FullDots looks beyond its theme: the accent colour, the text and width of a chat, and how much
 * moves. Each choice is a data attribute on <html> that look.css reads. Saved per browser, and
 * applied before the first paint by public/theme-init.js.
 */
export const LOOK_KEY = 'fulldots.look';

/** The first choice of each is the default, which needs no attribute. */
export const LOOKS = {
  accent: ['indigo', 'plum', 'rose', 'teal', 'green', 'graphite'],
  chatText: ['normal', 'small', 'large', 'larger'],
  chatWidth: ['normal', 'wide'],
  motion: ['full', 'calm'],
} as const;
export type Look = {
  [K in keyof typeof LOOKS]: (typeof LOOKS)[K][number];
};

/** Only choices that exist; anything else becomes the default. */
export function asLook(value: unknown): Look {
  const saved = (value ?? {}) as Record<string, unknown>;
  return Object.fromEntries(
    Object.entries(LOOKS).map(([key, choices]) => [
      key,
      (choices as readonly unknown[]).includes(saved[key])
        ? saved[key]
        : choices[0],
    ]),
  ) as Look;
}

export function readLook(): Look {
  try {
    return asLook(JSON.parse(localStorage.getItem(LOOK_KEY) ?? '{}'));
  } catch {
    return asLook({});
  }
}

export function applyLook(look: Look) {
  const { dataset } = document.documentElement;
  for (const [key, choices] of Object.entries(LOOKS)) {
    const value = look[key as keyof Look];
    if (value === choices[0]) delete dataset[key];
    else dataset[key] = value;
  }
}

export function saveLook(look: Look) {
  applyLook(look);
  try {
    localStorage.setItem(LOOK_KEY, JSON.stringify(look));
  } catch {
    // Without storage the choice lasts until the page is closed.
  }
}

/** Whether things should stay still: the owner chose Calm, or their system asks for it. */
export const reducedMotion = () =>
  (typeof document !== 'undefined' &&
    document.documentElement?.dataset?.motion === 'calm') ||
  (typeof matchMedia === 'function' &&
    matchMedia('(prefers-reduced-motion: reduce)').matches);
