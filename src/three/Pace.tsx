import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useApp, type Quality } from '../state/store.ts';
import { rig } from './camera/rig.ts';
import { stage } from './stage.ts';

// Watches how long frames take while something moves and gives up detail on slower machines.
// It never goes back up, so the picture does not switch to and fro. Outdoors and indoors are
// judged separately, because the rooms are lighter to draw than the garden. As soon as the
// picture stands still it is drawn once more with all the pixels of the screen.

interface Step {
  /** Upper limit for drawn pixels per CSS pixel while something moves. */
  sharpness: number;
  quality: Quality;
  /** Typical frame in milliseconds that is still accepted. */
  limit: number;
}

const touch = matchMedia('(pointer: coarse)').matches;
const STEPS: readonly Step[] = [
  { sharpness: 1.75, quality: touch ? 'medium' : 'high', limit: 24 },
  // From here on 30 frames per second are fine: some devices never offer more.
  { sharpness: 1.25, quality: touch ? 'medium' : 'high', limit: 36 },
  { sharpness: 1, quality: touch ? 'low' : 'medium', limit: 36 },
  { sharpness: 0.8, quality: 'low', limit: Infinity },
];
const SAMPLES = 30;
/** Milliseconds without a frame after which the picture stands still. */
const REST = 140;
const RANK: readonly Quality[] = ['low', 'medium', 'high'];

/** Pixels drawn per CSS pixel on this screen. */
const density = (sharpness: number): number => Math.min(sharpness, Math.max(1, window.devicePixelRatio));

type Place = 'outside' | 'inside';

export function Pace() {
  const now = useRef({ step: { outside: 0, inside: 0 } as Record<Place, number>, last: 0, wait: 0, times: [] as number[], place: 'outside' as Place, still: false, run: 0, timer: 0 }).current;

  const apply = () => {
    const [a, b] = [STEPS[now.step.outside], STEPS[now.step.inside]];
    // Shadows, clouds and plants are shared by both places, so they follow the slower one.
    const quality = RANK[Math.min(RANK.indexOf(a.quality), RANK.indexOf(b.quality))];
    const { sharpness } = STEPS[now.step[now.place]];
    const s = useApp.getState();
    if (s.quality !== quality || s.sharpness !== sharpness) s.set({ quality, sharpness });
  };
  useEffect(() => {
    apply();
    return () => window.clearTimeout(now.timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useFrame(({ viewport, setDpr }) => {
    const time = performance.now();
    const took = time - now.last;
    now.last = time;

    const place: Place = rig.mode === 'walk' ? 'inside' : 'outside';
    if (place !== now.place) {
      now.place = place;
      now.times = [];
      now.wait = 20;
      apply();
    }

    // Two frames in a row mean movement; a single one leaves the fine picture as it is.
    now.run = stage.running || took < 400 ? now.run + 1 : 0;
    if (now.run > 1) now.still = false;
    const { quality } = useApp.getState();
    const moving = density(STEPS[now.step[place]].sharpness);
    const fine = Math.max(moving, density(quality === 'low' ? 1.5 : 2));
    const wanted = now.still ? fine : moving;
    if (Math.abs(viewport.dpr - wanted) > 0.001) setDpr(wanted);
    window.clearTimeout(now.timer);
    if (!now.still && fine > moving) {
      now.timer = window.setTimeout(() => {
        now.still = true;
        now.run = -2;
        stage.invalidate();
      }, REST);
    }

    // Only frames that follow each other directly say something about speed.
    if (!stage.running || took > 1000) return;
    if (now.wait > 0) {
      now.wait--;
      return;
    }
    if (now.times.push(took) < SAMPLES) return;
    const typical = now.times.sort((a, b) => a - b)[SAMPLES / 2];
    now.times = [];
    stage.pace = typical;
    const at = now.step[place];
    const current = STEPS[at];
    if (typical <= current.limit) return;
    const differs = (s: Step) => s.quality !== current.quality || density(s.sharpness) !== density(current.sharpness);
    const next = STEPS.findIndex((s, i) => i > at && differs(s));
    if (next < 0) return;
    now.step[place] = next;
    now.wait = 20;
    apply();
  }, -4);

  return null;
}
