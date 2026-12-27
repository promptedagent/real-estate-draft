import type { BuildingConfig } from '../../config/types.ts';
import { FACE, Frame, MeshBuilder } from '../geometry/MeshBuilder.ts';
import { ORIGIN, solids, WALLS, type Rect } from '../interior/plan.ts';
import { facadeWalls } from './buildingGeometry.ts';
import { anchorOf, unitAreas, type Level, type Massing } from './massing.ts';

// Architectural model of one opened storey: walls, plain white furniture and one coloured
// floor per apartment. Room layouts are generated from the unit list and are illustrative.

export interface PlanUnit {
  id: string;
  /** Position in the colour uniforms. */
  slot: number;
  rects: readonly (readonly [number, number, number, number])[];
  /** Where the label sits. */
  anchor: readonly [number, number];
}

export interface FloorPlan {
  walls: MeshBuilder;
  floors: MeshBuilder;
  model: MeshBuilder;
  units: PlanUnit[];
}

const WALL_HEIGHT = 2.55;
const STRIP = 2;
const BED = 3.25;

type Side = 'front' | 'rear';

export function buildFloorPlan(building: BuildingConfig, m: Massing, l: Level, detailed: string | null): FloorPlan {
  const frame = new Frame();
  const attributes = { aFloor: 1, aUnit: 1 };
  const walls = new MeshBuilder({ frame, attributes });
  const floors = new MeshBuilder({ frame, attributes });
  const model = new MeshBuilder({ frame, attributes });
  for (const b of [walls, floors, model]) b.set('aFloor', l.level).set('aUnit', 15);
  const y = l.y + 0.015;

  const wall = (x0: number, z0: number, x1: number, z1: number, hidden = 0) =>
    walls.box(Math.min(x0, x1), y, Math.min(z0, z1), Math.max(x0, x1), l.y + WALL_HEIGHT, Math.max(z0, z1), { skip: FACE.ny | hidden });
  /** Fills a wall that others have drawn as thin faces, so that its section is solid. */
  const core = ([x0, z0, x1, z1]: Rect, out = 0) => wall(x0 + 0.003 - out, z0 + 0.003, x1 - 0.003, z1 - 0.003);
  for (const rect of facadeWalls(building, m, l)) core(rect);
  const block = (x0: number, z0: number, x1: number, z1: number, h: number, from = 0, r = 0.05) => {
    const [a, b] = [Math.min(x0, x1), Math.max(x0, x1)];
    const [c, d] = [Math.min(z0, z1), Math.max(z0, z1)];
    model.roundedBox((a + b) / 2, y + from + (h - from) / 2, (c + d) / 2, b - a - 0.004, h - from, d - c - 0.004, r, { corner: 2, skip: FACE.ny });
  };

  /** Loggia bays from left to right. */
  const loggias = l.config.front.flatMap((spec, i) => {
    const bay = l.config.bays[0] + i;
    return (typeof spec === 'string' ? spec : spec.kind) === 'loggia' ? [[m.edges[bay], m.edges[bay + 1]] as const] : [];
  });

  const units = unitAreas(building, m, l.config).map(({ id, rects }, slot): PlanUnit => {
    const unit = l.config.units.find((u) => u.id === id)!;
    for (const b of [walls, floors, model]) b.set('aUnit', slot);
    if (id !== detailed) for (const [x0, z0, x1, z1] of rects) floors.rect([x0 + 0.02, y + 0.004, z1], [x1 - x0 - 0.04, 0, 0], [0, 0, z0 - z1], { sx: 2, sy: 2 });
    const anchor = anchorOf(rects);
    if (id === detailed) {
      const x = m.edges[ORIGIN.bay];
      for (const item of WALLS) {
        if (item.facade) continue;
        // The wall to the neighbours covers what the apartment has drawn on their side.
        for (const [a, b, c, d] of solids(item)) core([x + a, b + ORIGIN.z, x + c, d + ORIGIN.z], item.id === 'west' ? 0.008 : 0);
      }
      return { id, slot, rects, anchor };
    }

    const isCorner = unit.side === 'through' && unit.bays[0] === ORIGIN.bay && unit.bays[1] === ORIGIN.bay;
    if (isCorner) cornerUnit(m.edges[ORIGIN.bay]);
    else if (unit.side !== 'through') rooms(rects[0], unit.side, unit.bedrooms, true);
    else if (rects.length === 1) {
      const [x0, z0, x1, z1] = rects[0];
      const near = -building.corridor.from;
      const far = near - building.corridor.width;
      rooms([x0, near, x1, z1], 'front', 1, true);
      rooms([x0, z0, x1, far], 'rear', Math.max(1, unit.bedrooms - 1), false);
    } else {
      rooms(rects[0], 'front', Math.max(1, unit.bedrooms - 1), true);
      rooms([rects[1][0], rects[1][1], rects[1][2], -building.corridor.from - building.corridor.width], 'rear', 1, false);
    }
    return { id, slot, rects, anchor };
  });

  /**
   * Fills one rectangle. `u` runs along the facade, `v` from the corridor to the facade.
   * Bedrooms come first, the living room with its kitchen takes the rest.
   */
  function rooms(rect: readonly [number, number, number, number], side: Side, bedrooms: number, living: boolean): void {
    const [, z0, , z1] = rect;
    // At the ends of the block the facade stands in for the party wall. It is 15 cm thicker than half of one.
    const ends = [Math.abs(rect[0] - l.x0) < 0.01, Math.abs(rect[2] - l.x1) < 0.01];
    const x0 = rect[0] + (ends[0] ? 0.15 : 0);
    const x1 = rect[2] - (ends[1] ? 0.15 : 0);
    const width = x1 - x0;
    const depth = z1 - z0;
    const X = (u: number) => x0 + u;
    const Z = (v: number) => (side === 'front' ? z0 + v : z1 - v);
    const w = (u0: number, v0: number, u1: number, v1: number, hidden = 0) => wall(X(u0), Z(v0), X(u1), Z(v1), hidden);
    const b = (u0: number, v0: number, u1: number, v1: number, h: number, from = 0, r = 0.05) => block(X(u0), Z(v0), X(u1), Z(v1), h, from, r);
    // A loggia takes its depth from the room behind it, and a bedroom there is as wide as the loggia bay.
    const recess = side === 'front' ? loggias.find(([a, b]) => a > rect[0] - 0.01 && b < rect[2] + 0.01) : undefined;
    const bed = recess && living && bedrooms === 1 && recess[0] - rect[0] < 0.01 ? recess[1] - x0 : living ? Math.min(BED, (width - 3.4) / bedrooms) : width / bedrooms;
    const depthOf = (u0: number, u1: number) => (recess && X(u0) < recess[1] - 0.3 && X(u1) > recess[0] + 0.3 ? depth - building.loggiaDepth : depth);
    const nightEnd = bed * bedrooms;
    const t = 0.05;

    // Party walls, each neighbour draws its half. Where the halves and the facade meet there is
    // no face, otherwise light lines would show in the dark section.
    const facade = side === 'front' ? FACE.pz : FACE.nz;
    if (!ends[0]) w(0, 0, 0.1, depth, FACE.nx | facade);
    if (!ends[1]) w(width - 0.1, 0, width, depth, FACE.px | facade);
    // Corridor wall with the entrance.
    const entry = Math.min(2.3, width - 1.3);
    w(0.1, 0, entry, 0.12);
    w(entry + 0.95, 0, width - 0.1, 0.12);
    // Bathroom.
    w(1.85 - t, 0.12, 1.85 + t, 1.05);
    w(1.85 - t, 1.85, 1.85 + t, STRIP);
    b(0.15, 0.2, 0.95, 1.0, 0.08, 0, 0.02);
    b(0.2, 1.45, 0.58, 1.9, 0.42);
    b(1.1, 0.16, 1.75, 0.6, 0.84);
    for (let i = 0; i < bedrooms; i++) {
      const u = i * bed;
      const last = i === bedrooms - 1;
      // Front wall with a door at its far end.
      w(u + (i ? 0 : 0.1), STRIP - t, u + bed - 1.05, STRIP + t);
      w(u + bed - 0.2, STRIP - t, last && !living ? width - 0.1 : u + bed, STRIP + t);
      if (!last || living) w(u + bed - t, STRIP + t, u + bed + t, depth);
      const end = depthOf(u, u + bed);
      const middle = STRIP + (end - STRIP) * 0.54;
      const left = u + (i ? t : 0.1);
      b(left, middle - 0.82, left + 0.09, middle + 0.82, 1.05);
      b(left + 0.09, middle - 0.8, left + 2.08, middle + 0.8, 0.34, 0.06);
      b(left + 0.13, middle - 0.78, left + 2.05, middle + 0.78, 0.55, 0.34, 0.09);
      b(left + 0.2, middle - 0.68, left + 0.62, middle - 0.06, 0.68, 0.52, 0.07);
      b(left + 0.2, middle + 0.06, left + 0.62, middle + 0.68, 0.68, 0.52, 0.07);
      if (middle + 1.32 < end) b(left, middle + 0.92, left + 0.42, middle + 1.32, 0.45);
      b(u + bed - 0.62, end - 1.75, u + bed - t, end - 0.35, 1.08, 0, 0.02);
    }
    if (!living) return;
    // Kitchen along the corridor, table in the middle, sofa against the far wall.
    const k = entry + 1.35;
    if (width - k > 1.4) {
      b(k, 0.16, width - 0.14, 0.76, 0.9, 0, 0.02);
      b(width - 0.72, 0.76, width - 0.14, 1.5, 1.08, 0, 0.02);
    }
    const mid = (nightEnd + width) / 2;
    b(mid - 0.72, 2.1, mid + 0.72, 2.92, 0.75, 0.68, 0.03);
    b(mid - 0.08, 2.4, mid + 0.08, 2.62, 0.68, 0, 0.02);
    for (const [cu, cv] of [[mid - 0.42, 1.86], [mid + 0.42, 1.86], [mid - 0.42, 3.16], [mid + 0.42, 3.16]]) b(cu - 0.2, cv - 0.2, cu + 0.2, cv + 0.2, 0.46);
    const v0 = depthOf(nightEnd, width) - 2.55;
    b(width - 1.02, v0, width - 0.12, v0 + 2.2, 0.42, 0.05, 0.08);
    b(width - 0.34, v0, width - 0.12, v0 + 2.2, 0.82, 0.4, 0.08);
    b(width - 1.02, v0 - 0.02, width - 0.12, v0 + 0.2, 0.62, 0.05, 0.08);
    b(width - 1.02, v0 + 2.0, width - 0.12, v0 + 2.22, 0.62, 0.05, 0.08);
    b(width - 2.0, v0 + 0.72, width - 1.42, v0 + 1.48, 0.38, 0.3, 0.03);
    b(nightEnd + t, v0 + 0.35, nightEnd + 0.42, v0 + 1.85, 0.46, 0, 0.02);
  }

  /** The apartment with a tour has twins on other floors; they reuse its real plan. */
  function cornerUnit(x0: number): void {
    const X = (x: number) => x0 + x;
    const Z = (z: number) => z + ORIGIN.z;
    for (const item of WALLS) {
      if (item.facade) continue;
      for (const [a, b, c, d] of solids(item)) wall(X(a), Z(b), X(c), Z(d));
    }
    const b = (a: number, c: number, d: number, e: number, h: number, from = 0, r = 0.05) => block(X(a), Z(c), X(d), Z(e), h, from, r);
    b(4.65, -3.6, 5.55, -0.9, 0.42, 0.05, 0.08);
    b(5.3, -3.6, 5.55, -0.9, 0.82, 0.4, 0.08);
    b(3.1, -3.6, 4.65, -2.75, 0.42, 0.05, 0.08);
    b(2.3, -2.3, 3.1, -1.5, 0.38, 0.3, 0.03);
    b(0, -3, 0.42, -1.3, 0.46, 0, 0.02);
    b(2.2, -6, 5.6, -5.4, 0.9, 0, 0.02);
    b(5, -5.4, 5.6, -3.7, 1.08, 0, 0.02);
    for (const [ax, z, h] of [[3.3, -8.2, 1], [2.24, -13.1, 0]] as const) {
      if (h) {
        b(ax, z, ax + 1.65, -6.2, 0.55, 0.08, 0.09);
        b(ax, -6.2, ax + 1.65, -6.12, 1.05);
      } else {
        b(ax, z, ax + 2.05, z + 1.55, 0.55, 0.08, 0.09);
      }
    }
    b(2.2, -8.55, 2.8, -6.12, 1.08, 0, 0.02);
    b(5, -12.6, 5.6, -10.2, 1.08, 0, 0.02);
    b(0, -10.7, 0.6, -7.3, 1.08, 0, 0.02);
    b(1.1, -13.55, 2, -13.1, 0.84);
    b(0.05, -13.55, 0.95, -12.65, 0.08, 0, 0.02);
    b(0.02, -12.2, 0.6, -11.8, 0.42);
    if (l.config.front[ORIGIN.bay - l.config.bays[0]] === 'corner') b(0.05, 0.25, 0.85, 2.4, 0.7, 0.05, 0.08);
  }

  // Stairs and lifts.
  for (const b of [walls, floors, model]) b.set('aUnit', 15);
  const c0 = m.edges[building.core[0]];
  const c1 = m.edges[building.core[1] + 1];
  const front = -building.corridor.from - building.corridor.width;
  const rear = -m.depth + 0.25;
  if (c0 >= l.x0 && c1 <= l.x1) {
    const split = c0 + 2.9;
    wall(c0, front, c0 + 0.2, rear);
    wall(c1 - 0.2, front, c1, rear);
    wall(split - 0.1, front, split + 0.1, rear);
    wall(c0 + 1.3, front - 0.2, split, front);
    const steps = 9;
    for (let i = 0; i < steps; i++) {
      block(c0 + 0.25, front - 1.6 - i * 0.29, c0 + 1.45, front - 1.6 - (i + 1) * 0.29, 0.17 * (i + 1), 0, 0.005);
      block(c0 + 1.5, front - 1.6 - i * 0.29, split - 0.12, front - 1.6 - (i + 1) * 0.29, 0.17 * Math.max(1, steps - i - 1), 0, 0.005);
    }
    for (const at of [split + 0.35, split + 2.45]) {
      wall(at - 0.12, front, at, front - 2.1);
      wall(at + 1.8, front, at + 1.92, front - 2.1);
      wall(at, front - 1.98, at + 1.8, front - 2.1);
      wall(at, front, at + 0.42, front - 0.12);
      wall(at + 1.38, front, at + 1.8, front - 0.12);
      block(at + 0.16, front - 0.3, at + 1.64, front - 1.85, 0.06, 0, 0.02);
    }
  }
  return { walls, floors, model, units };
}

/** The apartment under a point of the plan. */
export function unitAt(units: readonly PlanUnit[], x: number, z: number): PlanUnit | null {
  return units.find((u) => u.rects.some(([x0, z0, x1, z1]) => x >= x0 && x <= x1 && z >= z0 && z <= z1)) ?? null;
}
