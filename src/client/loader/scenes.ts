// What FullDots shows while it starts, and while it updates: a ring, a Dot and two lines of text.
// The web app (Loader.tsx) and the desktop app's boot screen (desktop/src/renderer.ts) both draw
// these, with the same stylesheet, so one follows the other without a jump.
import type { DotGear, DotSpecies } from '../../shared/types';
import type { DotPalette } from '../dot-palettes';
import type { PenguinState } from '../penguin/engine';

export interface LoaderScene {
  /** The moving part around the Dot: `data-ring` in loader.css. */
  ring: 'arcs' | 'orbit' | 'ripple' | 'dial' | 'fill';
  palette: DotPalette;
  species: DotSpecies;
  gear: DotGear;
  state: PenguinState;
  title: string;
  detail: string;
}

export const START_SCENES: readonly LoaderScene[] = [
  {
    ring: 'arcs',
    palette: 'indigo',
    species: 'emperor',
    gear: 'none',
    state: 'idle',
    title: 'Waking up your workspace',
    detail: 'Your Dots are stretching their flippers',
  },
  {
    ring: 'orbit',
    palette: 'coral',
    species: 'rockhopper',
    gear: 'scarf',
    state: 'happy',
    title: 'Gathering your Dots',
    detail: 'Everyone is finding their place',
  },
  {
    ring: 'ripple',
    palette: 'amber',
    species: 'chick',
    gear: 'none',
    state: 'idle',
    title: 'Opening your Spaces',
    detail: 'Everything is where you left it',
  },
  {
    ring: 'dial',
    palette: 'mint',
    species: 'macaroni',
    gear: 'headphones',
    state: 'using-tool',
    title: 'Setting up the desks',
    detail: 'Your Dots are almost ready to work',
  },
];

/**
 * The scene for a start at this time. It changes every minute, so the next start looks different
 * while the desktop boot screen and the page that follows it show the same one.
 */
export function startScene(now = Date.now()): LoaderScene {
  return START_SCENES[Math.floor(now / 60_000) % START_SCENES.length];
}

const named = (version: string) =>
  /^\d/.test(version) ? `FullDots ${version}` : 'the new FullDots';

/** While the app closes to install an update. */
export const updatingScene = (version: string): LoaderScene => ({
  ring: 'fill',
  palette: 'lilac',
  species: 'adelie',
  gear: 'beanie',
  state: 'receiving',
  title: `Updating to ${named(version)}`,
  detail: 'FullDots closes and opens again by itself',
});

/** The first start after an update. */
export const updatedScene = (version: string): LoaderScene => ({
  ...updatingScene(version),
  state: 'happy',
  title: `Welcome to ${named(version)}`,
  detail: 'Finishing the update',
});
