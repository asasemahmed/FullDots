import { describe, expect, it } from 'vitest';
import {
  START_SCENES,
  startScene,
  updatedScene,
  updatingScene,
} from '../src/client/loader/scenes';

describe('loader scenes', () => {
  it('keeps one scene for a minute, then shows a different one', () => {
    const minute = 60_000;
    expect(startScene(5 * minute)).toBe(startScene(6 * minute - 1));
    const seen = START_SCENES.map((_, i) => startScene((5 + i) * minute));
    expect(new Set(seen).size).toBe(START_SCENES.length);
  });

  it('names the version, and still makes sense without a number', () => {
    expect(updatingScene('2.7.0').title).toBe('Updating to FullDots 2.7.0');
    expect(updatingScene('').title).toBe('Updating to the new FullDots');
    expect(updatedScene('2.7.0').title).toBe('Welcome to FullDots 2.7.0');
  });
});
