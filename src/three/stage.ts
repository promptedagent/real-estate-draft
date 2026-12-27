import { Vector3 } from 'three';
import { FLOOR_SLOTS } from './exterior/buildingGeometry.ts';

// Values that change every frame live here instead of in React state. Shaders read them
// through shared uniform objects, so one write updates every material.

const deg = Math.PI / 180;

/** Unit vector towards a point of the sky: 0 lies above the street, positive angles go to the right. */
export const heading = (azimuth: number, elevation: number): Vector3 =>
  new Vector3(Math.sin(azimuth * deg) * Math.cos(elevation * deg), Math.sin(elevation * deg), Math.cos(azimuth * deg) * Math.cos(elevation * deg));

/** The low, golden sun reaches the front, the pool side and deep into the living room. */
export const sunDirection = heading(60, 15);
/** Linear colour and strength of sunlight, shared by the scene, the apartment and the bake. */
export const SUN_COLOUR = [1, 0.69, 0.4] as const;
export const SUN_POWER = 6.4;

const slots = (value: number) => ({ value: new Float32Array(FLOOR_SLOTS).fill(value) });

const floorState = () => ({
  /** Vertical offset of each storey in metres. */
  lift: slots(0),
  /** 1 is solid, 0 is gone. */
  fade: slots(1),
  /** 1 highlights a storey, -1 pushes it back. */
  glow: slots(0),
  /** World height above which a storey is cut away. */
  cut: slots(1e4),
});
export type FloorState = ReturnType<typeof floorState>;

export const stage = {
  /** 0 is day, 1 is night. */
  night: { value: 0 },
  sun: { value: sunDirection },
  /** Where the moon stands. Every camera view has its own place for it. */
  moon: { value: heading(-167, 16) },
  /** Seconds, only advances while frames are drawn. */
  time: { value: 0 },
  /** The block visitors explore. */
  floors: floorState(),
  /** The block next to it, which dissolves when it stands in the way. */
  neighbour: floorState(),
  /** 1 while trees in front of the building give way to the view from outside. */
  clearing: { value: 1 },
  /** Set when something that casts a shadow has moved. */
  shadowsDirty: true,
  /** The last frame asked for the next one, because something moves. */
  running: false,
  /** Typical time between two frames in milliseconds, 0 until measured. */
  pace: 0,
  /** Asks for one more frame. Replaced once the canvas exists. */
  invalidate: () => {},
};
