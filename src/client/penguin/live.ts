// One animation loop for every penguin on the page. A character draws only while it is on screen
// and the tab is visible, small ones at the frame rate their state needs, and a change of state
// blends from the frame that is showing. With reduced motion each state is drawn once, at rest, and
// turning reduced motion on while the page is open stops the loop and settles every penguin.
// Idle Dots watch the pointer, or the box being typed in; when both rest, each looks around by itself.
import { reducedMotion } from '../look';
import {
  PENGUIN_STATES,
  easeOutQuint,
  lerpPose,
  penguinMarkup,
  poseAt,
  restPose,
  type PenguinLook,
  type PenguinState,
  type PenguinVariant,
  type Pose,
  type StateDef,
} from './engine';

export interface LiveOptions {
  look: PenguinLook;
  state: PenguinState;
  variant: PenguinVariant;
  /** Large characters run at full frame rate. */
  large: boolean;
  rim: boolean;
}

const live = new Set<LiveDot>();
let frame = 0;
let pointer: [number, number] = [0, 0];
let pointerAt = -Infinity;
/** How long the pointer rests before the Dots look around by themselves. */
const REST_MS = 3000;
/** The furthest the eyes move, sideways and up or down. */
const LOOK: [number, number] = [3.4, 2.8];

const REDUCED = '(prefers-reduced-motion: reduce)';

let motionWatched = false;
function watchMotion() {
  if (motionWatched || typeof matchMedia !== 'function') return;
  motionWatched = true;
  const changed = () => {
    if (!reducedMotion()) return start();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    for (const dot of live) dot.settle();
  };
  matchMedia(REDUCED).addEventListener?.('change', changed);
  // Settings → Appearance → Motion.
  if (typeof MutationObserver === 'function')
    new MutationObserver(changed).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-motion'],
    });
}

let observer: IntersectionObserver | undefined;
function watch(dot: LiveDot) {
  if (typeof IntersectionObserver === 'undefined') return;
  observer ??= new IntersectionObserver((entries) => {
    for (const entry of entries)
      for (const dot of live)
        if (dot.el === entry.target) dot.visible = entry.isIntersecting;
  });
  observer.observe(dot.el);
}

/** Where the eyes go for something this far from the Dot: in its direction, fully from `reach` on. */
export function gazeTowards(
  dx: number,
  dy: number,
  reach: number,
): [number, number] {
  const far = Math.max(Math.hypot(dx, dy), reach, 1);
  return [(dx / far) * LOOK[0], (dy / far) * LOOK[1]];
}

function lookAt(x: number, y: number) {
  pointer = [x, y];
  pointerAt = performance.now();
}
function onPointer(event: PointerEvent) {
  lookAt(event.clientX, event.clientY);
}
function onInput(event: Event) {
  if (!(event.target instanceof Element)) return;
  const box = event.target.getBoundingClientRect();
  lookAt(box.left + box.width / 2, box.top + box.height / 2);
}
function listen(on: boolean) {
  const change = on ? addEventListener : removeEventListener;
  change('pointermove', onPointer as EventListener);
  change('input', onInput);
}

function loop(now: number) {
  frame = 0;
  if (!document.hidden) {
    const due = [...live].filter((dot) => dot.due(now));
    // Every position is read before anything is drawn, so the page is laid out once per frame.
    for (const dot of due) dot.aim(now);
    for (const dot of due) dot.tick(now);
  }
  if (live.size && !reducedMotion()) frame = requestAnimationFrame(loop);
}
function start() {
  if (!frame && live.size && !reducedMotion())
    frame = requestAnimationFrame(loop);
}

export class LiveDot {
  visible = true;
  private options: LiveOptions;
  private t0: number;
  private from: Pose | null = null;
  private changeAt = 0;
  private last: Pose;
  private lastDraw = 0;
  private markup = '';
  private gaze: [number, number] = [0, 0];
  private goal: [number, number] = [0, 0];
  private nextGlance = 0;

  constructor(
    readonly el: SVGSVGElement,
    private readonly id: string,
    options: LiveOptions,
  ) {
    this.options = options;
    const def = PENGUIN_STATES[options.state] as StateDef;
    // A character that appears already in a state starts settled, so a list of finished Dots does
    // not all burst into confetti at once.
    // Idle ones start at a moment of their own, so they do not all blink together.
    this.t0 =
      performance.now() -
      (options.state === 'idle' ? Math.random() * 60 : def.rest) * 1000;
    this.last = restPose(options.state);
    if (live.size === 0) listen(true);
    live.add(this);
    watch(this);
    watchMotion();
    start();
  }

  update(options: LiveOptions) {
    const previous = this.options;
    this.options = options;
    if (options.state !== previous.state) {
      const now = performance.now();
      this.from = this.last;
      this.changeAt = now;
      this.t0 = now;
    }
    this.lastDraw = 0;
    if (reducedMotion()) this.settle();
    else start();
  }

  /** Draws the state at rest and drops any blend in progress (reduced motion). */
  settle() {
    this.from = null;
    this.last = restPose(this.options.state);
    this.draw(this.last);
  }

  destroy() {
    live.delete(this);
    observer?.unobserve(this.el);
    if (live.size === 0) listen(false);
  }

  due(now: number) {
    if (!this.visible) return false;
    const { state, large } = this.options;
    const { fps } = PENGUIN_STATES[state] as StateDef;
    const turning =
      state === 'idle' &&
      Math.hypot(this.goal[0] - this.gaze[0], this.goal[1] - this.gaze[1]) >
        0.1;
    const rate = large ? 60 : turning ? Math.max(30, fps) : fps;
    return now - this.lastDraw >= 1000 / rate;
  }

  /** Picks what to look at and turns the eyes part of the way there. */
  aim(now: number) {
    if (this.options.state !== 'idle') return;
    const steered = now - pointerAt < REST_MS;
    if (steered) {
      const box = this.el.getBoundingClientRect();
      this.goal = gazeTowards(
        pointer[0] - (box.left + box.width / 2),
        pointer[1] - (box.top + box.height * 0.52),
        box.width * 0.9,
      );
    } else if (now >= this.nextGlance) {
      const back = Math.random() < 0.35;
      const side = () => (back ? 0 : Math.random() * 2 - 1);
      this.goal = [side() * LOOK[0] * 0.8, side() * LOOK[1] * 0.5];
      this.nextGlance = now + 1500 + Math.random() * 3500;
    }
    const passed = Math.min(100, now - this.lastDraw);
    const k = 1 - Math.exp(-passed / (steered ? 85 : 140));
    this.gaze = [
      this.gaze[0] + (this.goal[0] - this.gaze[0]) * k,
      this.gaze[1] + (this.goal[1] - this.gaze[1]) * k,
    ];
  }

  tick(now: number) {
    const { state } = this.options;
    const def = PENGUIN_STATES[state] as StateDef;
    this.lastDraw = now;
    let pose = poseAt(state, (now - this.t0) / 1000, { gaze: this.gaze });
    if (this.from) {
      const k = (now - this.changeAt) / (def.morph * 1000);
      if (k < 1) pose = lerpPose(this.from, pose, easeOutQuint(k));
      else this.from = null;
    }
    this.last = pose;
    this.draw(pose);
  }

  private draw(pose: Pose) {
    const { look, variant, rim } = this.options;
    const markup = penguinMarkup(look, pose, variant, { id: this.id, rim });
    if (markup === this.markup) return;
    this.markup = markup;
    this.el.innerHTML = markup;
  }
}
