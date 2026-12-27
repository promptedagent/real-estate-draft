import type { BuildingConfig, Opening, OpeningSpec } from '../../config/types.ts';
import { Vector3 } from 'three';
import { FACE, Frame, MeshBuilder, random } from '../geometry/MeshBuilder.ts';
import { furnishBalconies, type Pot } from './balconies.ts';
import { computeMassing, SLAB_ABOVE, SLAB_BELOW, type Level, type Massing } from './massing.ts';

// Generates a whole block from its configuration. Every vertex carries the index of the
// storey it belongs to, so shaders can lift, dissolve, cut and highlight single floors.

export const BUILDING_PARTS = ['wall', 'band', 'soffit', 'frame', 'pane', 'glass', 'clear', 'deck', 'screen', 'metal', 'decor'] as const;
export type BuildingPart = (typeof BUILDING_PARTS)[number];

/** Storey indices beyond the residential levels. */
export const ROOF_INDEX = 14;
/** Windows that the detailed apartment replaces with real glazing while it is visible. */
export const SHELL_INDEX = 15;
export const FLOOR_SLOTS = 16;

/** Where the second block stands in the site plan. */
export const NEIGHBOUR = { x: 88, z: -34, turn: -0.2 } as const;

/** Pane kinds understood by the window shader. A half is added where a lamp is on at night. */
const PANE = { room: 0, frosted: 1, shop: 2 } as const;
/** Clear glass in front of rooms that are really there. */
const CLEAR = -1;
/** Share of windows that are lit at night. */
const LIT = [0.6, 0.6, 0.94] as const;

const WALL = 0.25;
const HEAD = 2.3;

export interface BuildingGeometry {
  massing: Massing;
  parts: Record<BuildingPart, MeshBuilder>;
  /** Plants on balconies and terraces. */
  pots: Pot[];
}

export interface BuildingOptions {
  /** Facade bay and level whose windows are tagged with SHELL_INDEX. */
  shell?: { level: number; bay: number };
  /** Drops clamps and thin rails for buildings seen from far away. */
  simple?: boolean;
}

interface Segment {
  from: number;
  to: number;
  kind: Opening;
  shift?: number;
}

const kindOf = (spec: OpeningSpec): Opening => (typeof spec === 'string' ? spec : spec.kind);

class Kit {
  readonly frame = new Frame();
  readonly parts: Record<BuildingPart, MeshBuilder>;
  private readonly rand: () => number;
  private readonly lamps: () => number;

  constructor(seed: number) {
    this.rand = random(seed);
    this.lamps = random(seed + 77);
    const base = { frame: this.frame, attributes: { aFloor: 1 } };
    const make = (uvScale = 1) => new MeshBuilder({ ...base, uvScale });
    this.parts = {
      wall: make(),
      band: make(),
      soffit: make(),
      frame: make(),
      pane: new MeshBuilder({ frame: this.frame, attributes: { aFloor: 1, aPane: 4 } }),
      glass: make(),
      clear: make(),
      deck: make(1 / 2.4),
      screen: make(),
      metal: make(),
      decor: new MeshBuilder({ frame: this.frame, attributes: { aFloor: 1, aTint: 3 } }),
    };
  }

  floor(index: number): void {
    for (const part of BUILDING_PARTS) this.parts[part].set('aFloor', index);
  }

  /** Tags the windows drawn from now on as part of the detailed apartment. */
  shell(): void {
    for (const part of ['frame', 'pane'] as const) this.parts[part].set('aFloor', SHELL_INDEX);
  }

  /** Glass with a random room behind it. The outer face looks towards +z. */
  pane(x0: number, y0: number, x1: number, y1: number, z: number, kind: number): void {
    if (kind === CLEAR) {
      this.parts.clear.rect([x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0]);
      return;
    }
    const b = this.parts.pane;
    b.set('aPane', x1 - x0, y1 - y0, this.rand(), kind + (this.lamps() < LIT[kind] ? 0.5 : 0));
    b.rect([x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0], { uv: [0, 0, x1 - x0, y1 - y0] });
  }

  /** Rectangular ring of frame profiles with evenly spaced mullions. */
  window(x0: number, y0: number, x1: number, y1: number, z: number, panels: number, kind: number = PANE.room): void {
    const f = this.parts.frame;
    const t = 0.065;
    const d = 0.05;
    f.box(x0, y0, z - d, x0 + t, y1, z + d, { skip: FACE.nx | FACE.nz });
    f.box(x1 - t, y0, z - d, x1, y1, z + d, { skip: FACE.px | FACE.nz });
    f.box(x0 + t, y1 - t, z - d, x1 - t, y1, z + d, { skip: FACE.px | FACE.nx | FACE.nz | FACE.py });
    f.box(x0 + t, y0, z - d, x1 - t, y0 + t * 0.7, z + d, { skip: FACE.px | FACE.nx | FACE.nz | FACE.ny });
    for (let k = 1; k < panels; k++) {
      const x = x0 + ((x1 - x0) * k) / panels;
      f.box(x - 0.04, y0 + t * 0.7, z - d, x + 0.04, y1 - t, z + d * 0.8, { skip: FACE.py | FACE.ny | FACE.nz });
    }
    this.pane(x0 + t * 0.5, y0 + t * 0.5, x1 - t * 0.5, y1 - t * 0.5, z, kind);
  }
}

const OPENING_WIDTH: Partial<Record<Opening, number>> = {
  door: 2.4,
  wide: 3.3,
  narrow: 1.5,
  transom: 1.9,
  small: 1.4,
};

/**
 * One straight stretch of facade in local coordinates: x runs left to right as seen from
 * outside, the outer face lies on z = 0 and the room is behind it.
 */
function facadeRun(kit: Kit, segments: readonly Segment[], y: number, height: number, loggiaDepth: number): void {
  const wall = kit.parts.wall;
  const rows = Math.max(3, Math.round(height / 0.9));
  let solidFrom = segments[0].from;

  const solid = (to: number) => {
    if (to - solidFrom > 0.01) wall.box(solidFrom, y, -WALL, to, y + height, 0, { seg: [Math.max(1, Math.round((to - solidFrom) / 1.2)), rows, 1] });
  };

  for (const segment of segments) {
    const { from, to, kind } = segment;
    const middle = (from + to) / 2 + (segment.shift ?? 0);
    if (kind === 'blank' || kind === 'none') continue;
    if (kind === 'corner') {
      solid(from);
      solidFrom = to;
      continue;
    }

    if (kind === 'loggia') {
      const x0 = middle - 1.72;
      const x1 = middle + 1.72;
      solid(x0);
      solidFrom = x1;
      const z = -loggiaDepth;
      wall.box(x0 - 0.2, y, z, x0, y + height, -WALL, { skip: FACE.nx | FACE.nz | FACE.pz, seg: [1, rows, 2] });
      wall.box(x1, y, z, x1 + 0.2, y + height, -WALL, { skip: FACE.px | FACE.nz | FACE.pz, seg: [1, rows, 2] });
      const w0 = middle - 1.45;
      const w1 = middle + 1.45;
      wall.box(x0, y, z - WALL, w0, y + height, z, { skip: FACE.nx | FACE.nz, seg: [1, rows, 1] });
      wall.box(w1, y, z - WALL, x1, y + height, z, { skip: FACE.px | FACE.nz, seg: [1, rows, 1] });
      wall.box(w0, y + HEAD, z - WALL, w1, y + height, z, { skip: FACE.nz, seg: [3, 1, 1] });
      kit.window(w0, y + 0.02, w1, y + HEAD, z - 0.14, 2);
      kit.parts.metal.boxAt(middle, y + HEAD + 0.16, z + 0.06, 0.1, 0.16, 0.1);
      continue;
    }

    if (kind === 'core') {
      // Solid stair wall with a slim vertical window.
      const x0 = middle - 0.6;
      const x1 = middle + 0.6;
      solid(x0);
      solidFrom = x1;
      wall.box(x0, y, -WALL, x1, y + 0.5, 0, { skip: FACE.px | FACE.nx });
      wall.box(x0, y + HEAD, -WALL, x1, y + height, 0, { skip: FACE.px | FACE.nx });
      kit.window(x0, y + 0.5, x1, y + HEAD, -0.12, 1);
      continue;
    }

    const width = kind === 'quad' ? 5.9 : (OPENING_WIDTH[kind] ?? 2.4);
    // A quad window is centred on two bays; its segment already spans both.
    const x0 = middle - width / 2;
    const x1 = middle + width / 2;
    solid(x0);
    solidFrom = x1;
    const head = Math.min(HEAD, height - 0.2);
    if (height - head > 0.01) {
      wall.box(x0, y + head, -WALL, x1, y + height, 0, { skip: FACE.px | FACE.nx, seg: [2, Math.max(1, Math.round((height - head) / 0.8)), 1] });
    }
    if (kind === 'small') {
      wall.box(x0, y, -WALL, x1, y + 1.05, 0, { skip: FACE.px | FACE.nx });
      kit.window(x0, y + 1.05, x1, y + head, -0.12, 2);
    } else if (kind === 'transom') {
      kit.window(x0, y + 1.22, x1, y + head, -0.12, 2);
      kit.window(x0, y + 0.02, x1, y + 1.22, -0.12, 1, PANE.frosted);
    } else {
      kit.window(x0, y + 0.02, x1, y + head, -0.12, kind === 'wide' ? 3 : kind === 'quad' ? 4 : 2);
    }
  }
  solid(segments[segments.length - 1].to);
}

/** Frameless glass on paired clamps with a bright polished edge, along local x at z = 0. */
function balustrade(kit: Kit, length: number, y: number, simple: boolean): void {
  if (length < 0.2) return;
  const { glass, metal, screen } = kit.parts;
  const y0 = y + 0.1;
  const y1 = y + 1.04;
  const count = Math.max(1, Math.round(length / 1.3));
  const step = length / count;
  for (let i = 0; i < count; i++) glass.rect([i * step + 0.008, y0, 0], [step - 0.016, 0, 0], [0, y1 - y0, 0]);
  screen.box(0, y1, -0.012, length, y1 + 0.022, 0.012, { skip: FACE.px | FACE.nx | FACE.ny });
  if (simple) return;
  for (let i = 0; i <= count; i++) {
    for (const side of [-1, 1]) {
      const x = i * step + side * 0.14;
      if (x < 0.03 || x > length - 0.03) continue;
      metal.box(x - 0.022, y + SLAB_ABOVE, -0.035, x + 0.022, y + 0.22, 0.035, { skip: FACE.ny });
    }
  }
}

/** Slab with charcoal edge, tiled top, underside and glass all the way round. */
function slab(kit: Kit, m: Massing, x0: number, x1: number, y: number, simple: boolean): void {
  const { band, deck, soffit } = kit.parts;
  const z1 = m.balcony;
  const z0 = -m.depth - m.balcony;
  const t = 0.12;
  const bottom = y - SLAB_BELOW;
  const top = y + SLAB_ABOVE;
  const seg = Math.round((x1 - x0) / 3);
  band.box(x0, bottom, z1 - t, x1, top, z1, { seg: [seg, 1, 1] });
  band.box(x0, bottom, z0, x1, top, z0 + t, { seg: [seg, 1, 1] });
  band.box(x0, bottom, z0 + t, x0 + t, top, z1 - t, { skip: FACE.pz | FACE.nz, seg: [1, 1, 5] });
  band.box(x1 - t, bottom, z0 + t, x1, top, z1 - t, { skip: FACE.pz | FACE.nz, seg: [1, 1, 5] });
  deck.rect([x0 + t, y, z1 - t], [x1 - x0 - 2 * t, 0, 0], [0, 0, z0 - z1 + 2 * t], { sx: Math.round((x1 - x0) / 1.2), sy: 14 });
  soffit.rect([x0 + t, bottom + 0.02, z0 + t], [x1 - x0 - 2 * t, 0, 0], [0, 0, z1 - z0 - 2 * t], { sx: Math.round((x1 - x0) / 1.2), sy: 14 });

  const inset = 0.07;
  const frontLength = x1 - x0 - 2 * inset;
  const sideLength = z1 - z0 - 2 * inset;
  kit.frame.at(x0 + inset, 0, z1 - inset, 0, () => balustrade(kit, frontLength, y, simple));
  kit.frame.at(x1 - inset, 0, z0 + inset, Math.PI, () => balustrade(kit, frontLength, y, simple));
  kit.frame.at(x1 - inset, 0, z1 - inset, Math.PI / 2, () => balustrade(kit, sideLength, y, simple));
  kit.frame.at(x0 + inset, 0, z0 + inset, -Math.PI / 2, () => balustrade(kit, sideLength, y, simple));
}

function pergola(kit: Kit, x0: number, x1: number, y: number, z0: number, z1: number): void {
  const f = kit.parts.frame;
  const h = 2.62;
  const t = 0.14;
  for (const x of [x0, x1 - t]) for (const z of [z0, z1 - t]) f.box(x, y, z, x + t, y + h, z + t, { skip: FACE.ny });
  f.box(x0, y + h, z0, x1, y + h + 0.2, z0 + t);
  f.box(x0, y + h, z1 - t, x1, y + h + 0.2, z1);
  f.box(x0, y + h, z0 + t, x0 + t, y + h + 0.2, z1 - t);
  f.box(x1 - t, y + h, z0 + t, x1, y + h + 0.2, z1 - t);
  const count = Math.round((x1 - x0) / 0.32);
  for (let i = 1; i < count; i++) {
    const x = x0 + ((x1 - x0) * i) / count;
    f.box(x - 0.06, y + h + 0.05, z0 + t, x + 0.06, y + h + 0.13, z1 - t, { skip: FACE.pz | FACE.nz });
  }
}

function groundFloor(kit: Kit, building: BuildingConfig, m: Massing): void {
  const { wall, band, frame, metal } = kit.parts;
  const height = m.levels[0].y - SLAB_BELOW;
  const bays = building.bays.length;
  const x0 = m.edges[0];
  const x1 = m.edges[bays];

  const run = (entrance: number, gym?: readonly [number, number]) => {
    for (let i = 0; i <= bays; i++) {
      const x = m.edges[i] - x0;
      const a = i === 0 ? 0 : x - 0.28;
      const b = i === bays ? x : x + 0.28;
      wall.box(a, 0, -0.45, b, height, 0, { skip: FACE.ny | FACE.nz, seg: [1, 4, 1] });
    }
    wall.box(0, height - 0.32, -0.45, x1 - x0, height, -0.06, { skip: FACE.px | FACE.nx | FACE.nz | FACE.py, seg: [bays * 2, 1, 1] });
    for (let i = 0; i < bays; i++) {
      const a = m.edges[i] - x0 + 0.28;
      const b = m.edges[i + 1] - x0 - 0.28;
      if (i === entrance) {
        // Recessed lobby door between dark reveals.
        frame.box(a, 0, -1.9, a + 0.12, height - 0.32, -0.3, { skip: FACE.ny | FACE.nz });
        frame.box(b - 0.12, 0, -1.9, b, height - 0.32, -0.3, { skip: FACE.ny | FACE.nz });
        frame.box(a, height - 0.42, -1.9, b, height - 0.32, -0.3, { skip: FACE.py | FACE.nz });
        kit.window(a + 0.12, 0.02, b - 0.12, height - 0.42, -1.85, 3, PANE.shop);
        metal.box((a + b) / 2 - 0.62, 0.95, -1.78, (a + b) / 2 - 0.58, 1.75, -1.72);
        metal.box((a + b) / 2 + 0.58, 0.95, -1.78, (a + b) / 2 + 0.62, 1.75, -1.72);
      } else if (gym && i >= gym[0] && i <= gym[1]) {
        band.box(a, 0, -0.42, b, 0.07, -0.3, { skip: FACE.ny | FACE.nz | FACE.px | FACE.nx });
        kit.window(a, 0.07, b, height - 0.32, -0.38, 2, CLEAR);
      } else {
        band.box(a, 0, -0.42, b, 0.28, -0.3, { skip: FACE.ny | FACE.nz | FACE.px | FACE.nx });
        kit.window(a, 0.28, b, height - 0.32, -0.38, 2, PANE.shop);
      }
    }
  };

  kit.frame.at(x0, 0, 0, 0, () => run(building.entranceBay, building.gym));
  kit.frame.at(x1, 0, -m.depth, Math.PI, () => run(bays - 1 - building.core[0]));

  const side = () => {
    wall.box(0, 0, -WALL, m.depth, height, 0, { skip: FACE.ny | FACE.nz, seg: [8, 4, 1] });
    for (const at of [3.2, 7.7, 12.2]) kit.window(at - 1, 1.7, at + 1, 2.7, 0.02, 2, PANE.shop);
  };
  kit.frame.at(x1, 0, 0, Math.PI / 2, side);
  kit.frame.at(x0, 0, -m.depth, -Math.PI / 2, side);
}

function storey(kit: Kit, building: BuildingConfig, m: Massing, l: Level, options: BuildingOptions): void {
  const { wall } = kit.parts;
  const y = l.y;
  const height = l.top - SLAB_BELOW - y;
  const [first, last] = l.config.bays;
  const lastFront = kindOf(l.config.front[l.config.front.length - 1]);
  const hasCorner = lastFront === 'corner';
  const loggia = building.loggiaDepth;
  const isShell = options.shell?.level === l.level && options.shell.bay === last;

  slab(kit, m, l.slabX0, l.slabX1, y, options.simple ?? false);

  // A quad window takes the following 'none' bay with it.
  const segments = (openings: readonly OpeningSpec[], reverse: boolean): Segment[] => {
    const list: Segment[] = [];
    openings.forEach((spec, i) => {
      const kind = kindOf(spec);
      const shift = typeof spec === 'string' ? 0 : spec.shift;
      const bay = first + i;
      const from = m.edges[bay];
      const to = m.edges[bay + 1];
      if (kind === 'none') {
        list[list.length - 1].to = to;
        return;
      }
      list.push({ from, to, kind, shift });
    });
    if (!reverse) return list.map((s) => ({ ...s, from: s.from - l.x0, to: s.to - l.x0 }));
    return list.map((s) => ({ ...s, from: l.x1 - s.to, to: l.x1 - s.from, shift: -(s.shift ?? 0) })).reverse();
  };

  const splitLast = (list: Segment[]): [Segment[], Segment[]] => [list.slice(0, -1), list.slice(-1)];

  const front = segments(l.config.front, false);
  const [frontMain, frontEnd] = isShell ? splitLast(front) : [front, []];
  kit.frame.at(l.x0, 0, 0, 0, () => {
    facadeRun(kit, frontMain, y, height, loggia);
    if (frontEnd.length) {
      kit.shell();
      facadeRun(kit, frontEnd, y, height, loggia);
      kit.floor(l.level);
    }
  });

  const rear = segments(l.config.rear, true);
  kit.frame.at(l.x1, 0, -m.depth, Math.PI, () => {
    if (isShell) {
      kit.shell();
      facadeRun(kit, rear.slice(0, 1), y, height, loggia);
      kit.floor(l.level);
      facadeRun(kit, rear.slice(1), y, height, loggia);
    } else {
      facadeRun(kit, rear, y, height, loggia);
    }
  });

  // Side walls run between the inner faces of the front and rear walls.
  const sideRun = (fromFront: number, mirrored: boolean) => {
    const list: Segment[] = [];
    let cursor = mirrored ? WALL : fromFront;
    const end = mirrored ? m.depth - fromFront : m.depth - WALL;
    const openings = building.sideOpenings
      .map((o) => (mirrored ? { from: m.depth - o.to, to: m.depth - o.from } : o))
      .sort((a, b) => a.from - b.from);
    for (const o of openings) {
      if (o.from < cursor || o.to > end) continue;
      const middle = (o.from + o.to) / 2;
      list.push({ from: cursor, to: o.from, kind: 'blank' });
      list.push({ from: middle - 1.2, to: middle + 1.2, kind: 'door' });
      cursor = o.to;
    }
    list.push({ from: cursor, to: end, kind: 'blank' });
    facadeRun(kit, list, y, height, loggia);
  };

  kit.frame.at(l.x0, 0, -m.depth, -Math.PI / 2, () => sideRun(WALL, true));
  if (isShell) kit.shell();
  kit.frame.at(l.x1, 0, 0, Math.PI / 2, () => sideRun(hasCorner ? loggia : WALL, false));

  if (hasCorner) {
    const x0 = m.edges[last];
    const x1 = l.x1;
    const rows = 4;
    wall.box(x1 - 0.45, y, -0.45, x1, y + height, 0, { seg: [1, rows, 1] });
    wall.box(x0 - 0.2, y, -loggia, x0, y + height, -WALL, { skip: FACE.nx | FACE.nz, seg: [1, rows, 2] });
    const z = -loggia;
    const g0 = x0 + 0.12;
    const g1 = x1 - WALL - 0.16;
    wall.box(x0, y, z - WALL, g0, y + height, z, { skip: FACE.nz, seg: [1, rows, 1] });
    wall.box(g1, y, z - WALL, x1, y + height, z, { skip: FACE.nz | FACE.px, seg: [1, rows, 1] });
    wall.box(g0, y + HEAD, z - WALL, g1, y + height, z, { skip: FACE.nz | FACE.px | FACE.nx, seg: [4, 1, 1] });
    kit.window(g0, y + 0.02, g1, y + HEAD, z - 0.14, 4);
    kit.parts.metal.boxAt((x0 + x1) / 2, y + HEAD + 0.16, z + 0.06, 0.1, 0.16, 0.1);
  }
  kit.floor(l.level);

  // Frosted screens between neighbouring balconies.
  for (const bay of l.config.screens) {
    const x = m.edges[bay];
    kit.parts.screen.box(x - 0.012, y + 0.04, 0.02, x + 0.012, y + 1.95, m.balcony - 0.14);
    kit.parts.metal.box(x - 0.02, y + 1.95, 0.02, x + 0.02, y + 1.98, m.balcony - 0.14);
  }
}

type Footprint = readonly [x0: number, z0: number, x1: number, z1: number];
const footprints = new WeakMap<Level, Footprint[]>();

/** Footprints of the outer walls that run from floor to ceiling, for the section of an opened storey. */
export function facadeWalls(building: BuildingConfig, m: Massing, l: Level): readonly Footprint[] {
  const known = footprints.get(l);
  if (known) return known;
  const kit = new Kit(1);
  const list: Footprint[] = [];
  const height = l.top - SLAB_BELOW - l.y - 0.01;
  // The storey is built as usual, only its tall boxes are noted instead of drawn.
  kit.parts.wall.box = (x0, y0, z0, x1, y1, z1) => {
    if (y1 - y0 < height) return;
    const a = new Vector3(x0, 0, z0);
    const b = new Vector3(x1, 0, z1);
    if (kit.frame.matrix) for (const p of [a, b]) p.applyMatrix4(kit.frame.matrix);
    list.push([Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z)]);
  };
  storey(kit, building, m, l, { simple: true });
  footprints.set(l, list);
  return list;
}

export function buildBuilding(building: BuildingConfig, options: BuildingOptions = {}): BuildingGeometry {
  const massing = computeMassing(building);
  const kit = new Kit(4021 + building.id.charCodeAt(0));
  kit.floor(0);
  groundFloor(kit, building, massing);
  for (const l of massing.levels) {
    kit.floor(l.level);
    storey(kit, building, massing, l, options);
  }

  const { roof, edges } = massing;
  if (building.pergola) {
    const l = massing.levels.find((item) => item.level === building.pergola!.level)!;
    // Leaves with the storey above, so that no stumps of its posts stay on the opened terrace.
    kit.floor(massing.levels.find((item) => item.level === l.level + 1)?.level ?? ROOF_INDEX);
    pergola(kit, edges[building.pergola.bays[0]] + 0.1, edges[building.pergola.bays[1] + 1] - 0.4, l.y, -5.4, massing.balcony - 0.35);
  }

  kit.floor(ROOF_INDEX);
  slab(kit, massing, roof.x0, roof.x1, roof.y, options.simple ?? false);
  // Lift overrun above the core.
  const c0 = edges[building.core[0]] + 0.4;
  const c1 = edges[building.core[1] + 1] - 0.4;
  if (c1 < roof.x1 && c0 > roof.x0) {
    const { wall, band } = kit.parts;
    wall.box(c0, roof.y, -massing.depth + 0.6, c1, roof.y + 2.5, -massing.depth + 5.4, { skip: FACE.ny, seg: [3, 3, 2] });
    band.box(c0 - 0.3, roof.y + 2.5, -massing.depth + 0.3, c1 + 0.3, roof.y + 2.85, -massing.depth + 5.7);
  }
  const pots = options.simple ? [] : furnishBalconies(kit.parts.decor, building, massing, options.shell, ROOF_INDEX);
  return { massing, parts: kit.parts, pots };
}

