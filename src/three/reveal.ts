import { gsap } from 'gsap';
import { mainBuilding, tour } from '../config/index.ts';
import { reducedMotion } from './camera/rig.ts';
import { ROOF_INDEX, SHELL_INDEX } from './exterior/buildingGeometry.ts';
import { computeMassing } from './exterior/massing.ts';
import { stage } from './stage.ts';

// Opens one storey: everything above rises and dissolves, then the walls of the chosen
// floor are cut open. All of it runs through the small uniform arrays in `stage.floors`.

export const massing = computeMassing(mainBuilding);
export const levelOf = (level: number) => massing.levels.find((l) => l.level === level)!;

/** Height of the section above the finished floor. */
export const SECTION = 1.18;
const NO_CUT = 1e4;

const { lift, fade, cut, glow } = stage.floors;
const order = [...massing.levels.map((l) => l.level), ROOF_INDEX];
const state = Object.fromEntries(order.map((slot) => [slot, { lift: 0, fade: 1, cut: NO_CUT, glow: 0 }])) as Record<number, { lift: number; fade: number; cut: number; glow: number }>;

const ground = { glow: 0 };
const topLevel = massing.levels[massing.levels.length - 1].level;
/** How far the other storeys step back while one is marked. */
const BACK = -0.75;

export const apartment = {
  /** The furnished model can be drawn. */
  ready: false,
  /** The furnished model replaces its facade pieces. */
  shown: false,
};

function write(): void {
  for (const slot of order) {
    const s = state[slot];
    lift.value[slot] = s.lift;
    fade.value[slot] = s.fade;
    cut.value[slot] = s.cut;
    glow.value[slot] = s.glow;
  }
  // The ground floor and the roof only ever step back. The slot below the roof belongs to
  // the ceiling of the top storey.
  glow.value[0] = ground.glow;
  glow.value[ROOF_INDEX - 1] = state[topLevel].glow;
  const shell = state[tour.level];
  lift.value[SHELL_INDEX] = shell.lift;
  cut.value[SHELL_INDEX] = shell.cut;
  glow.value[SHELL_INDEX] = shell.glow;
  fade.value[SHELL_INDEX] = apartment.shown ? 0 : shell.fade;
}

let running: gsap.core.Timeline | null = null;
let frames = 0;

/** Opens `level`, or closes the building when it is null. */
export function reveal(level: number | null, options: { duration?: number; instant?: boolean } = {}): void {
  running?.kill();
  const calm = options.instant || reducedMotion();
  const duration = calm ? 0.001 : (options.duration ?? 1.15);
  const timeline = gsap.timeline({
    onUpdate: () => {
      write();
      // Shadows follow every third frame; they are the costly part of the animation.
      if (frames++ % 3 === 0) stage.shadowsDirty = true;
      stage.invalidate();
    },
    onComplete: () => {
      running = null;
      write();
      stage.shadowsDirty = true;
      stage.invalidate();
    },
  });
  running = timeline;

  const top = order.length - 1;
  order.forEach((slot, i) => {
    const s = state[slot];
    const above = level !== null && slot > level;
    const target = { lift: above ? 9 + (i - order.indexOf(level)) * 1.6 : 0, fade: above ? 0 : 1 };
    if (s.lift === target.lift && s.fade === target.fade) return;
    // The roof leaves first and returns last.
    const delay = calm ? 0 : (above ? top - i : i - (order.indexOf(level ?? 0) + 1)) * 0.045;
    timeline.to(s, { ...target, duration, ease: above ? 'power2.in' : 'power3.out' }, Math.max(0, delay));
  });

  for (const l of massing.levels) {
    const s = state[l.level];
    if (l.level === level) {
      if (s.cut > l.top) s.cut = l.top;
      timeline.to(s, { cut: l.y + SECTION, duration: duration * 0.85, ease: 'power2.inOut' }, calm ? 0 : duration * 0.55);
    } else if (s.cut < NO_CUT) {
      timeline.to(s, { cut: l.top, duration: duration * 0.6, ease: 'power2.inOut', onComplete: () => void (s.cut = NO_CUT) }, 0);
    }
  }
  if (timeline.duration() === 0) {
    running = null;
    write();
  }
}

/** Marks a whole storey while the pointer rests on it. */
export function highlight(level: number | null): void {
  const duration = reducedMotion() ? 0.01 : 0.36;
  const onUpdate = () => {
    write();
    stage.invalidate();
  };
  for (const l of massing.levels) {
    const glow = level === null ? 0 : l.level === level ? 1 : BACK;
    gsap.to(state[l.level], { glow, duration, ease: 'power2.out', overwrite: 'auto', onUpdate });
  }
  // The roof opens the storey below it, so it stays as it is when that one is marked.
  gsap.to(state[ROOF_INDEX], { glow: level === null || level === topLevel ? 0 : BACK, duration, overwrite: 'auto' });
  gsap.to(ground, { glow: level === null ? 0 : BACK, duration, overwrite: 'auto' });
}

export function showApartment(shown: boolean): void {
  if (apartment.shown === (shown && apartment.ready)) return;
  apartment.shown = shown && apartment.ready;
  write();
  stage.shadowsDirty = true;
  stage.invalidate();
}

write();
