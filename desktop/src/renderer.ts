// The boot screen: what the window shows while the workspace starts, when it could not, and while
// an update is installed.
// Everything after that is the web app itself, loaded from the server this shell started.
import '../../src/client/loader/loader.css';
import './index.css';
import { DOT_PALETTES } from '../../src/client/dot-palettes';
import {
  startScene,
  updatedScene,
  updatingScene,
  type LoaderScene,
} from '../../src/client/loader/scenes';
import { LiveDot } from '../../src/client/penguin/live';
import type { BootBridge, BootState } from './ipc';

const bridge = (window as { fulldotsBoot?: BootBridge }).fulldotsBoot;
const root = document.documentElement;

// The shell passes the theme the app last used, so this screen matches what comes after it.
const theme =
  new URLSearchParams(location.search).get('theme') === 'light'
    ? 'light'
    : 'dark';
const themeColor = document.querySelector<HTMLMetaElement>(
  'meta[name="theme-color"]',
);
// The colour first: the shell reads it when the theme attribute changes.
if (themeColor) themeColor.content = theme === 'light' ? '#efefef' : '#0e0e0e';
root.dataset.theme = theme;
root.style.colorScheme = theme;

const element = <T extends HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const main = document.querySelector<HTMLElement>('.boot')!;
const loader = document.querySelector<HTMLElement>('.loader')!;
const figure = document.querySelector<HTMLElement>('.loader-figure')!;
const title = document.querySelector<HTMLElement>('.loader-title')!;
const detail = document.querySelector<HTMLElement>('.loader-detail')!;
const failed = document.querySelector<HTMLElement>('.failed')!;

// A slow first start (a large workspace, a busy disk) should not look stuck.
const PATIENCE = [
  [6_000, 'Still starting. The first launch takes a little longer'],
  [20_000, 'Almost there'],
] as const;
let timers: ReturnType<typeof setTimeout>[] = [];

const dots = new Map<string, LiveDot>();
/** Draws a scene's Dot in one of the page's two places for it. */
function drawDot(selector: string, scene: LoaderScene): void {
  const options = {
    look: {
      palette: DOT_PALETTES[scene.palette],
      species: scene.species,
      gear: scene.gear,
    },
    state: scene.state,
    variant: 'mascot' as const,
    large: true,
    rim: false,
  };
  const dot = dots.get(selector);
  if (dot) return dot.update(options);
  const svg = document.querySelector<SVGSVGElement>(selector)!;
  const drawn = new LiveDot(svg, selector.slice(1), options);
  // Drawn at once: the window is shown on the first paint, and reduced motion never ticks.
  drawn.settle();
  dots.set(selector, drawn);
}

const first = startScene();
const sceneFor = (state: Exclude<BootState, { phase: 'failed' }>) => {
  if (state.phase === 'updating') return updatingScene(state.version);
  return state.updatedTo ? updatedScene(state.updatedTo) : first;
};

function render(state: BootState): void {
  for (const timer of timers) clearTimeout(timer);
  timers = [];
  main.dataset.phase = state.phase;
  loader.hidden = state.phase === 'failed';
  failed.hidden = state.phase !== 'failed';
  if (state.phase !== 'failed') {
    const scene = sceneFor(state);
    figure.dataset.ring = scene.ring;
    figure.style.setProperty(
      '--loader-color',
      DOT_PALETTES[scene.palette].base,
    );
    title.textContent = scene.title;
    detail.textContent = scene.detail;
    drawDot('.loader-dot', scene);
    if (state.phase === 'starting')
      timers = PATIENCE.map(([after, text]) =>
        setTimeout(() => (detail.textContent = text), after),
      );
    return;
  }
  drawDot('.failed-dot', { ...first, state: 'stopped' });
  element('reason').textContent = state.message;
  element('log').textContent = state.log;
  element('details').hidden = !state.log.trim();
  element<HTMLButtonElement>('retry').focus();
}

element('retry').addEventListener('click', () => {
  render({ phase: 'starting' });
  void bridge?.retry();
});
element('logs').addEventListener('click', () => void bridge?.openLogs());
element('data').addEventListener('click', () => void bridge?.openDataFolder());
element('quit').addEventListener('click', () => void bridge?.quit());

bridge?.onState(render);
if (bridge) void bridge.getState().then(render);
else render({ phase: 'starting' });
