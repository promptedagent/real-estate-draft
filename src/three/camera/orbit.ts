// Orbit maths without any three.js objects, so it can be tested on its own.

export interface Orbit {
  /** Radians around the building, 0 looks at the front facade, positive to the right. */
  azimuth: number;
  /** Radians above the horizon. */
  elevation: number;
  distance: number;
  x: number;
  y: number;
  z: number;
  /** Vertical field of view in degrees. */
  fov: number;
}

export interface OrbitLimits {
  elevation: readonly [number, number];
  distance: readonly [number, number];
  /** Lowest camera height above the ground. */
  floor: number;
}

export const ORBIT_KEYS = ['azimuth', 'elevation', 'distance', 'x', 'y', 'z', 'fov'] as const;

export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

export function orbitPosition(o: Orbit): [number, number, number] {
  const flat = Math.cos(o.elevation) * o.distance;
  return [o.x + Math.sin(o.azimuth) * flat, o.y + Math.sin(o.elevation) * o.distance, o.z + Math.cos(o.azimuth) * flat];
}

/** Keeps the camera above ground and inside its zoom range. */
export function limitOrbit(o: Orbit, limits: OrbitLimits): Orbit {
  const distance = clamp(o.distance, limits.distance[0], limits.distance[1]);
  const lowest = Math.asin(clamp((limits.floor - o.y) / distance, -1, 1));
  return { ...o, distance, elevation: clamp(o.elevation, Math.max(limits.elevation[0], lowest), limits.elevation[1]) };
}

/** Signed difference between two angles along the shorter way round. */
export function angleBetween(from: number, to: number): number {
  const turn = Math.PI * 2;
  const delta = (((to - from) % turn) + turn) % turn;
  return delta > Math.PI ? delta - turn : delta;
}

/** The target orbit with its azimuth moved next to the current one. */
export function nearestTurn(from: Orbit, to: Orbit): Orbit {
  return { ...to, azimuth: from.azimuth + angleBetween(from.azimuth, to.azimuth) };
}

/** Frame-rate independent approach towards a value. */
export const approach = (from: number, to: number, rate: number, dt: number): number => to + (from - to) * Math.exp(-rate * dt);

/** The part of the window that is not covered by interface, in pixels. */
export interface Insets {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export const NO_INSETS: Insets = { left: 0, right: 0, top: 0, bottom: 0 };

export interface Bounds {
  min: readonly [number, number, number];
  max: readonly [number, number, number];
}

/**
 * Smallest distance at which a box stays inside the free part of the window, seen from
 * the orbit's direction and centred on its target.
 */
export function fitDistance(o: Orbit, box: Bounds, width: number, height: number, insets: Insets, margin = 0.94): number {
  const tanV = Math.tan((o.fov * Math.PI) / 360);
  const free = {
    x: (tanV * (width / height) * Math.max(80, width - insets.left - insets.right) * margin) / width,
    y: (tanV * Math.max(80, height - insets.top - insets.bottom) * margin) / height,
  };
  const ca = Math.cos(o.azimuth);
  const sa = Math.sin(o.azimuth);
  const ce = Math.cos(o.elevation);
  const se = Math.sin(o.elevation);
  let distance = 0;
  for (let i = 0; i < 8; i++) {
    const x = (i & 1 ? box.max[0] : box.min[0]) - o.x;
    const y = (i & 2 ? box.max[1] : box.min[1]) - o.y;
    const z = (i & 4 ? box.max[2] : box.min[2]) - o.z;
    const right = x * ca - z * sa;
    const towards = (x * sa + z * ca) * ce + y * se;
    const up = y * ce - (x * sa + z * ca) * se;
    distance = Math.max(distance, towards + Math.abs(right) / free.x, towards + Math.abs(up) / free.y);
  }
  return distance;
}
