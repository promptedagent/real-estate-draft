import { Vector3 } from 'three';
import { FLOOR_SLOTS } from './exterior/buildingGeometry.ts';

// Values that change every frame live here instead of in React state. Shaders read them
// through shared uniform objects, so one write updates every material.

const deg = Math.PI / 180;

/** Direction towards the morning sun: south-east, so it reaches the front and the side. */
export const SUN_AZIMUTH = 38 * deg;
export const SUN_ELEVATION = 27 * deg;
export const sunDirection = new Vector3(
  Math.sin(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
  Math.sin(SUN_ELEVATION),
  Math.cos(SUN_AZIMUTH) * Math.cos(SUN_ELEVATION),
);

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
