import { Vector3 } from 'three';
import { project, type CameraPreset } from '../../config/index.ts';
import { levelOf, massing } from '../reveal.ts';
import { clamp, fitDistance, NO_INSETS, type Bounds, type Insets, type Orbit } from './orbit.ts';
import { RAD } from './rig.ts';

// Where the camera stands for each view, on any window size. The insets mirror the panels
// in the stylesheet, so the building is always centred in the part that stays visible.

export interface Size {
  width: number;
  height: number;
}

const portrait = ({ width, height }: Size): boolean => width / height < 0.85;
/** Matches the breakpoint at which side panels become bottom sheets. */
export const isCompact = ({ width }: Size): boolean => width < 860;

const first = massing.levels[0];
export const BUILDING_BOX: Bounds = {
  min: [first.slabX0, 0, -massing.depth - massing.balcony],
  max: [first.slabX1, massing.height + 1.1, massing.balcony],
};

export function insetsFor(view: 'home' | 'explore' | 'floor' | 'tour', size: Size, options: { unit?: boolean; scene?: string } = {}): Insets {
  const { width, height } = size;
  if (view === 'tour') return NO_INSETS;
  if (isCompact(size)) {
    if (view === 'home') return { left: 0, right: 0, top: 64, bottom: height * 0.46 };
    if (view === 'floor') return { left: 0, right: 0, top: 72, bottom: height * (options.unit ? 0.5 : 0.42) };
    return { left: 0, right: 0, top: 72, bottom: 168 };
  }
  if (view === 'home') {
    const column = clamp(width * 0.4, 380, 640) + Math.max(0, (width - 1600) / 2);
    const right = presetById(options.scene ?? '').textRight ?? false;
    return { left: right ? 0 : column, right: right ? column : 0, top: 84, bottom: 0 };
  }
  if (view === 'floor') return { left: 0, right: 420, top: 84, bottom: 24 };
  return { left: 220, right: 24, top: 84, bottom: 84 };
}

export const presetById = (id: string): CameraPreset => project.cameras.find((c) => c.id === id) ?? project.cameras[0];

export function presetOrbit(id: string, size: Size, insets: Insets): Orbit {
  const preset = presetById(id);
  const [x, y, z] = preset.target;
  const tall = portrait(size);
  const orbit: Orbit = {
    azimuth: preset.azimuth * RAD,
    elevation: preset.elevation * RAD,
    distance: preset.distance,
    x,
    y,
    z,
    fov: preset.fov ?? (tall ? 40 : 30),
  };
  if (preset.fov) {
    // Close views keep their framing; narrow windows step back a little.
    if (tall) orbit.distance *= 1.35;
    return orbit;
  }
  orbit.distance = clamp(fitDistance(orbit, BUILDING_BOX, size.width, size.height, insets), 60, 175);
  return orbit;
}

/** Direction from the camera of an orbit through a point of the window, given as shares of its width and height. */
export function through(o: Orbit, { width, height }: Size, insets: Insets, [px, py]: readonly [number, number]): Vector3 {
  const scale = Math.tan((o.fov * Math.PI) / 360) / (height / 2);
  const right = (px * width - (width + insets.left - insets.right) / 2) * scale;
  const up = ((height + insets.top - insets.bottom) / 2 - py * height) * scale;
  const [sa, ca, se, ce] = [Math.sin(o.azimuth), Math.cos(o.azimuth), Math.sin(o.elevation), Math.cos(o.elevation)];
  return new Vector3(-sa * ce + ca * right - sa * se * up, -se + ce * up, -ca * ce - sa * right - ca * se * up).normalize();
}

/** A rectangle on the ground: x0, z0, x1, z1. */
export type Outline = readonly [number, number, number, number];

/** Looks down on an opened storey or on one home of it. Narrow windows view it from its end, so it fills the height. */
export function floorOrbit(level: number, size: Size, insets: Insets, home?: Outline): Orbit {
  const l = levelOf(level);
  // The same side for the storey and its homes, so that the building does not turn when one is chosen.
  const whole = insetsFor('floor', size);
  const upright = (size.width - whole.left - whole.right) / (size.height - whole.top - whole.bottom) < 0.95;
  const [x0, z0, x1, z1] = home ?? [l.slabX0, -massing.depth - massing.balcony, l.slabX1, massing.balcony];
  const orbit: Orbit = {
    azimuth: (upright ? 90 : 14) * RAD,
    elevation: (upright ? 62 : 52) * RAD,
    distance: 60,
    x: (x0 + x1) / 2,
    y: l.y,
    z: (z0 + z1) / 2,
    fov: 32,
  };
  const fill = home ? (upright ? 0.88 : 0.72) : 0.96;
  const distance = fitDistance(orbit, { min: [x0, l.y, z0], max: [x1, l.y + 1.2, z1] }, size.width, size.height, insets, fill);
  // A small home keeps some of its neighbours around it.
  orbit.distance = home ? Math.max(distance, 26) : distance;
  return orbit;
}
