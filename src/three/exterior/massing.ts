import type { BuildingConfig, FloorConfig } from '../../config/types.ts';

// Turns a building configuration into metres. The front facade lies on z = 0,
// the street is towards +z, x is centred on the building and y = 0 is the ground.

/** Height of the slab edge below and above the finished floor level. */
export const SLAB_BELOW = 0.5;
export const SLAB_ABOVE = 0.08;
export const BALUSTRADE = 1.1;

export interface Level {
  level: number;
  config: FloorConfig;
  /** Finished floor level. */
  y: number;
  /** Finished floor level of the storey above. */
  top: number;
  /** Outer wall faces. */
  x0: number;
  x1: number;
  /** Slab edges, including the balcony overhang and any terrace. */
  slabX0: number;
  slabX1: number;
}

export interface Massing {
  width: number;
  depth: number;
  balcony: number;
  /** Bay boundaries, one more entry than there are bays. */
  edges: readonly number[];
  levels: readonly Level[];
  roof: { y: number; x0: number; x1: number };
  height: number;
}

export function computeMassing(building: BuildingConfig): Massing {
  const width = building.bays.reduce((sum, w) => sum + w, 0);
  const edges = [-width / 2];
  for (const w of building.bays) edges.push(edges[edges.length - 1] + w);

  const levels: Level[] = [];
  let y = building.groundHeight;
  building.floors.forEach((config, index) => {
    const x0 = edges[config.bays[0]];
    const x1 = edges[config.bays[1] + 1];
    const below = levels[index - 1];
    const top = y + (config.height ?? building.storeyHeight);
    levels.push({
      level: config.level,
      config,
      y,
      top,
      x0,
      x1,
      slabX0: Math.min(x0, below?.x0 ?? edges[0]) - building.balconyDepth,
      slabX1: Math.max(x1, below?.x1 ?? edges[edges.length - 1]) + building.balconyDepth,
    });
    y = top;
  });

  const last = levels[levels.length - 1];
  return {
    width,
    depth: building.depth,
    balcony: building.balconyDepth,
    edges,
    levels,
    roof: { y, x0: last.x0 - building.balconyDepth, x1: last.x1 + building.balconyDepth },
    height: y,
  };
}

interface Volume {
  level: number;
  min: readonly [number, number, number];
  max: readonly [number, number, number];
}

/**
 * Two boxes per storey: the slab with its balustrade, which may be a wide terrace,
 * and the walls above it. A terrace therefore belongs to the floor that opens onto it.
 */
export function pickingVolumes(m: Massing): Volume[] {
  const z0 = -m.depth - m.balcony;
  const z1 = m.balcony;
  const volumes: Volume[] = [];
  for (const l of m.levels) {
    volumes.push({ level: l.level, min: [l.slabX0, l.y - SLAB_BELOW, z0], max: [l.slabX1, l.y + BALUSTRADE, z1] });
    volumes.push({ level: l.level, min: [l.x0 - m.balcony, l.y + BALUSTRADE, z0], max: [l.x1 + m.balcony, l.top - SLAB_BELOW, z1] });
  }
  const last = m.levels[m.levels.length - 1];
  volumes.push({ level: last.level, min: [m.roof.x0, m.roof.y - SLAB_BELOW, z0], max: [m.roof.x1, m.roof.y + BALUSTRADE, z1] });
  // Ground floor: blocks the ray but is not a residential level.
  volumes.push({ level: 0, min: [m.edges[0], 0, -m.depth], max: [m.edges[m.edges.length - 1], m.levels[0].y - SLAB_BELOW, 0] });
  return volumes;
}

export type Vec = { x: number; y: number; z: number };

/** Distance along the ray to a box, or Infinity. */
export function rayBox(origin: Vec, dir: Vec, min: readonly number[], max: readonly number[]): number {
  let near = -Infinity;
  let far = Infinity;
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  for (let k = 0; k < 3; k++) {
    if (Math.abs(d[k]) < 1e-9) {
      if (o[k] < min[k] || o[k] > max[k]) return Infinity;
      continue;
    }
    const a = (min[k] - o[k]) / d[k];
    const b = (max[k] - o[k]) / d[k];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  if (near > far || far < 0) return Infinity;
  return Math.max(near, 0);
}

/** The residential level under the ray, or null. */
export function pickLevel(volumes: readonly Volume[], origin: Vec, dir: Vec): number | null {
  let best = Infinity;
  let level = 0;
  for (const volume of volumes) {
    const t = rayBox(origin, dir, volume.min, volume.max);
    if (t < best) {
      best = t;
      level = volume.level;
    }
  }
  return best < Infinity && level > 0 ? level : null;
}

export interface UnitArea {
  id: string;
  /** Rectangles in plan as [x0, z0, x1, z1] with z0 < z1. */
  rects: readonly (readonly [number, number, number, number])[];
}

/** Middle of the largest rectangle, where the label of an apartment sits. */
export function anchorOf(rects: UnitArea['rects']): readonly [number, number] {
  const size = (r: UnitArea['rects'][number]) => (r[2] - r[0]) * (r[3] - r[1]);
  const big = rects.reduce((best, r) => (size(r) > size(best) ? r : best));
  return [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2];
}

/** Plan rectangles for every apartment of one floor. */
export function unitAreas(building: BuildingConfig, m: Massing, floor: FloorConfig): UnitArea[] {
  const wall = 0.25;
  const { from, width } = building.corridor;
  return floor.units.map((unit) => {
    const x0 = m.edges[unit.bays[0]];
    const x1 = m.edges[unit.bays[1] + 1];
    const front: readonly [number, number, number, number] = [x0, -from, x1, -wall];
    const rear: readonly [number, number, number, number] = [x0, -m.depth + wall, x1, -from - width];
    if (unit.side === 'front') return { id: unit.id, rects: [front] };
    if (unit.side === 'rear') return { id: unit.id, rects: [rear] };
    // Through units wrap the end of the corridor; the core stays clear behind.
    const coreEnd = m.edges[building.core[1] + 1];
    const coreStart = m.edges[building.core[0]];
    const rearX0 = x0 < coreEnd && x1 > coreEnd ? coreEnd : x0;
    const rearX1 = x0 < coreStart && x1 > coreStart ? coreStart : x1;
    if (rearX0 === x0 && rearX1 === x1) return { id: unit.id, rects: [[x0, -m.depth + wall, x1, -wall]] };
    return { id: unit.id, rects: [front, [rearX0, -m.depth + wall, rearX1, -from]] };
  });
}
