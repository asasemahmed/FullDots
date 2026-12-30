import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOOKS, asLook } from '../src/client/look.js';
import {
  SEND_WITH_CTRL,
  shouldSubmitComposerOnKeyDown,
} from '../src/client/chat-composer.js';
import { notificationFor } from '../src/client/inbox/notifications.js';

const css = readFileSync(
  join(import.meta.dirname, '../src/client/look.css'),
  'utf8',
);
const token = (selector: string, name: string) => {
  const start = css.indexOf(`${selector} {`);
  expect(start, selector).toBeGreaterThan(-1);
  const body = css.slice(start, css.indexOf('}', start));
  return body.match(new RegExp(`${name}: (#[0-9a-f]{6});`))![1]!;
};
const luminance = (hex: string) =>
  [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
    const c = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
    return (
      sum + weight * (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
    );
  }, 0);
const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light! + 0.05) / (dark! + 0.05);
};

afterEach(() => vi.unstubAllGlobals());

describe('the look', () => {
  it('keeps only choices that exist', () => {
    expect(asLook({ accent: 'teal', chatText: 'huge', other: 1 })).toEqual({
      accent: 'teal',
      chatText: 'normal',
      chatWidth: 'normal',
      motion: 'full',
    });
    expect(asLook(null).accent).toBe('indigo');
  });

  it.each(LOOKS.accent.slice(1))(
    'reads well in %s, in both themes',
    (accent) => {
      for (const [selector, page] of [
        [`[data-accent='${accent}']`, '#ffffff'],
        [`[data-theme='dark'][data-accent='${accent}']`, '#1d1d1d'],
      ] as const) {
        const text = token(selector, '--accent');
        expect(contrast(text, page)).toBeGreaterThanOrEqual(4.5);
        expect(
          contrast(text, token(selector, '--accent-soft-bg')),
        ).toBeGreaterThanOrEqual(4.5);
        for (const name of ['--accent-solid', '--accent-solid-hover'])
          expect(
            contrast('#ffffff', token(selector, name)),
            `${selector} ${name}`,
          ).toBeGreaterThanOrEqual(4.5);
      }
    },
  );
});

it('sends with Ctrl or ⌘ and Enter once that is chosen', () => {
  const press = (keys: object = {}) =>
    shouldSubmitComposerOnKeyDown({
      key: 'Enter',
      shiftKey: false,
      nativeEvent: {},
      ...keys,
    });
  expect(press()).toBe(true);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => (key === SEND_WITH_CTRL ? '1' : null),
  });
  expect(press()).toBe(false);
  expect(press({ ctrlKey: true })).toBe(true);
  expect(press({ metaKey: true })).toBe(true);
  expect(press({ ctrlKey: true, shiftKey: true })).toBe(false);
});

it('stays quiet about a kind the owner turned off', () => {
  const state = {
    permission: 'granted' as const,
    focused: false,
    dotName: () => 'Scout',
    muted: new Set(['reminder']),
  };
  expect(notificationFor({ kind: 'reminder', id: '1' }, state)).toBeNull();
  expect(notificationFor({ kind: 'question', id: '1' }, state)).not.toBeNull();
});
