import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { useApp, type Quality } from '../state/store.ts';
import { stage } from './stage.ts';

// Watches how long frames take while something moves and gives up detail on slower machines.
// It never goes back up, so the picture does not switch to and fro.

interface Step {
  /** Upper limit for drawn pixels per CSS pixel. */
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

/** Pixels drawn per CSS pixel on this screen. */
export const density = (sharpness: number): number => Math.min(sharpness, Math.max(1, window.devicePixelRatio));

const apply = ({ sharpness, quality }: Step) => useApp.getState().set({ sharpness, quality });
apply(STEPS[0]);

export function Pace() {
  const now = useRef({ step: 0, last: 0, wait: 0, times: [] as number[] }).current;
  useEffect(() => apply(STEPS[now.step]), [now]);

  useFrame(() => {
    const time = performance.now();
    const took = time - now.last;
    now.last = time;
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
    const current = STEPS[now.step];
    if (typical <= current.limit) return;
    const differs = (s: Step) => s.quality !== current.quality || density(s.sharpness) !== density(current.sharpness);
    const next = STEPS.findIndex((s, i) => i > now.step && differs(s));
    if (next < 0) return;
    now.step = next;
    now.wait = 20;
    apply(STEPS[next]);
  }, -4);

  return null;
}
