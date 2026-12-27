import type { Frame, MeshBuilder } from '../geometry/MeshBuilder.ts';
import { FACE, random } from '../geometry/MeshBuilder.ts';
import type { PlantKind } from './plants.ts';
import { bench, car, chair, lampPost, pot, table, trough, type Paint, type PaintName } from './props.ts';
import { landHeight } from './world.ts';

// Gardens, paths and small things around the block. The planting is invented; it leaves the
// view from the usual camera places to the building free.

export interface Tools {
  paint: Paint;
  frame: Frame;
  parts: Record<'solid' | 'pavers' | 'stone' | 'asphalt' | 'lawn' | 'water' | 'lamp' | 'glazing', MeshBuilder>;
  rand: () => number;
  plant: (kind: PlantKind, x: number, z: number, scale?: number, y?: number, turn?: number) => void;
  /** Fills a strip with plants, evenly but not in rows. */
  bed: (kinds: readonly PlantKind[], x0: number, z0: number, x1: number, z1: number, y: number, spacing: number, scale: readonly [number, number]) => void;
  ground: (part: 'pavers' | 'stone' | 'asphalt' | 'lawn', x0: number, z0: number, x1: number, z1: number, y?: number, cell?: number) => void;
  /** Plants placed meanwhile are the first to be left out on slower machines. */
  filler: (fn: () => void) => void;
  /** Soft light on the ground at night. */
  glim: (x: number, z: number, reach: number, y?: number) => void;
  /** Glow around a lamp. */
  halo: (x: number, y: number, z: number) => void;
}

const LAND = -0.22;
/** Middle of each pair of sunbeds beside the pool. */
export const SUNBEDS = [-28.4, -23.8, -19.2, -14.6] as const;

export function buildGardens(t: Tools): void {
  forecourt(t);
  gymTerrace(t);
  street(t);
  meadow(t);
  openLand(t);
  eastGarden(t);
  westGarden(t);
  rearGarden(t);
  poolside(t);
}

/** Raised lawn or bed with a stone border. */
function island({ paint, parts, ground }: Tools, x0: number, z0: number, x1: number, z1: number, h: number, fill: 'lawn' | 'mulch' | 'gravel'): void {
  const w = 0.16;
  const b = paint('stone');
  const across = Math.max(1, Math.round((x1 - x0) / 2.4));
  const deep = Math.max(1, Math.round((z1 - z0) / 2.4));
  b.box(x0, 0, z1 - w, x1, h, z1, { skip: FACE.ny, seg: [across, 1, 1] });
  b.box(x0, 0, z0, x1, h, z0 + w, { skip: FACE.ny, seg: [across, 1, 1] });
  b.box(x0, 0, z0 + w, x0 + w, h, z1 - w, { skip: FACE.ny | FACE.pz | FACE.nz, seg: [1, 1, deep] });
  b.box(x1 - w, 0, z0 + w, x1, h, z1 - w, { skip: FACE.ny | FACE.pz | FACE.nz, seg: [1, 1, deep] });
  if (fill === 'lawn') ground('lawn', x0 + w, z0 + w, x1 - w, z1 - w, h - 0.03, 1.6);
  else paint(fill).rect([x0 + w, h - 0.03, z1 - w], [x1 - x0 - 2 * w, 0, 0], [0, 0, z0 - z1 + 2 * w], { sx: across * 2, sy: deep * 2 });
  void parts;
}

/** Knee-high light beside a path. */
function bollard({ paint, frame, parts, glim }: Tools, x: number, z: number, y = 0): void {
  frame.at(x, y, z, 0, () => {
    const b = paint('charcoal');
    b.box(-0.045, 0, -0.045, 0.045, 0.5, 0.045, { skip: FACE.ny });
    b.box(-0.06, 0.58, -0.06, 0.06, 0.61, 0.06);
    parts.lamp.box(-0.045, 0.5, -0.045, 0.045, 0.58, 0.045, { skip: FACE.ny | FACE.py });
  });
  glim(x, z, 2.3, y);
}

/** Weathered block of limestone. */
function boulder({ paint, frame, rand }: Tools, x: number, z: number, size: number, y: number): void {
  const [a, b, c] = [rand() * 6, rand() * 6, rand() * 6];
  const colour: PaintName = rand() < 0.5 ? 'fieldstone' : 'sandstone';
  frame.at(x, y - size * 0.16, z, rand() * 6.3, () =>
    paint(colour).roundedBox(0, size * 0.32, 0, size * 1.25, size * 0.72, size * 0.9, size * 0.24, {
      corner: 2,
      mid: 2,
      skip: FACE.ny,
      warp: ([px, py, pz]) => {
        const k = 1 + 0.13 * Math.sin(px * 5.1 / size + a) + 0.11 * Math.sin(py * 6.3 / size + b) + 0.12 * Math.sin(pz * 4.7 / size + c);
        return [px * k, py * k, pz * k];
      },
    }),
  );
}

/** Flat stones along a line of points, about one step apart. */
function steppingStones({ paint, rand }: Tools, points: readonly (readonly [number, number])[], y: number, r = 0.4): void {
  const b = paint('sandstone');
  for (let k = 1; k < points.length; k++) {
    const [ax, az] = points[k - 1];
    const [bx, bz] = points[k];
    const count = Math.round(Math.hypot(bx - ax, bz - az) / 0.92);
    for (let i = 0; i < count; i++) {
      const s = i / count;
      b.cylinder(ax + (bx - ax) * s + (rand() - 0.5) * 0.18, az + (bz - az) * s + (rand() - 0.5) * 0.18, y, y + 0.045, r * (0.86 + rand() * 0.3), undefined, 9);
    }
  }
}

/** Two small gardens on the forecourt; the drive runs between them and the gate. */
function forecourt(t: Tools): void {
  const { frame, paint, plant, bed, filler } = t;
  const west = { x0: -31.4, x1: -9, z0: 8.3, z1: 14.2 };
  island(t, west.x0, west.z0, west.x1, west.z1, 0.2, 'lawn');
  paint('gravel').rect([-21.3, 0.185, west.z1 - 0.16], [2.4, 0, 0], [0, 0, west.z0 - west.z1 + 0.32], { sx: 2, sy: 4 });
  frame.at(-21.9, 0.17, 11.3, Math.PI / 2, () => bench(paint));
  frame.at(-18.3, 0.17, 11.3, -Math.PI / 2, () => bench(paint));
  for (const [x, z, s] of [[-27.4, 11.5, 1.02], [-13.6, 11.3, 1.08]] as const) plant('tree', x, z, s, 0.15);
  plant('olive', -24.3, 10.4, 0.86, 0.15);
  plant('olive', -10.8, 12.2, 0.8, 0.15);
  for (const [a, b] of [[west.x0 + 0.4, -21.6], [-18.6, west.x1 - 0.4]] as const) {
    bed(['lavender', 'lavender', 'lavender', 'grass'], a, west.z1 - 1.25, b, west.z1 - 0.3, 0.16, 0.55, [0.7, 0.95]);
    bed(['shrub', 'strap', 'flowers', 'shrub', 'agave'], a, west.z0 + 0.3, b, west.z0 + 1.15, 0.16, 0.8, [0.6, 0.85]);
  }
  boulder(t, -29.6, 10.2, 0.8, 0.17);
  boulder(t, -16.2, 9.9, 0.62, 0.17);
  for (const x of [-30.6, -24.6, -16, -9.8]) bollard(t, x, 14.7);

  // Beside the guard house.
  const east = { x0: 22.8, x1: 33.6, z0: 8.6, z1: 18.9 };
  island(t, east.x0, east.z0, east.x1, east.z1, 0.2, 'lawn');
  plant('tree', 26.4, 15.6, 1.05, 0.15);
  plant('palm', 31, 11.8, 0.82, 0.15);
  plant('olive', 31.2, 16.6, 0.85, 0.15);
  bed(['lavender', 'grass', 'lavender'], east.x0 + 0.3, east.z0 + 0.4, east.x0 + 1.3, east.z1 - 0.4, 0.16, 0.6, [0.65, 0.9]);
  bed(['agave', 'strap', 'flowers', 'grass'], east.x0 + 1.6, east.z0 + 0.3, east.x1 - 0.4, east.z0 + 1.5, 0.16, 0.85, [0.6, 0.95]);
  frame.at(28.6, 0.17, 17.6, Math.PI, () => bench(paint));
  boulder(t, 28.8, 10.9, 0.9, 0.17);
  filler(() => bed(['shrub', 'grass'], 27.4, 13.2, 33.2, 18.6, 0.16, 1.9, [0.4, 0.62]));
  for (const [x, z] of [[22.3, 9.4], [22.3, 14], [34.1, 14.2]]) bollard(t, x, z);

  // Pots on both sides of the entrance.
  for (const x of [-3.1, 2.15]) {
    frame.at(x, 0, 3.6, 0, () => pot(paint, 0.42, 0.72, 'charcoal'));
    plant('olive', x, 3.6, 0.5, 0.66);
    for (let i = 0; i < 4; i++) plant('strap', x + Math.cos(i * 1.6) * 0.24, 3.6 + Math.sin(i * 1.6) * 0.24, 0.42, 0.62);
  }
}

/** Timber terrace in front of the fitness room, with mats laid out. */
function gymTerrace(t: Tools): void {
  const { frame, paint, plant, bed } = t;
  const [x0, x1, z0, z1] = [8.8, 25, 0.12, 4.9];
  const boards = Math.round((z1 - z0) / 0.16);
  for (let i = 0; i < boards; i++) {
    const z = z0 + ((z1 - z0) * i) / boards;
    paint(i % 4 === 1 ? 'teak' : 'teakLight').box(x0, 0, z, x1, 0.08, z + (z1 - z0) / boards - 0.012, { skip: FACE.ny | FACE.nz, seg: [9, 1, 1] });
  }
  (['sandstone', 'sage', 'terracotta', 'sage'] as const).forEach((colour, i) => {
    frame.at(14.6 + i * 1.35, 0.08, 2.95, 0, () => paint(colour).roundedBox(0, 0.012, 0, 0.7, 0.024, 1.84, 0.012, { corner: 1, skip: FACE.ny }));
  });
  frame.at(11.3, 0.08, 3.1, 0.4, () => {
    paint('teak').box(-0.45, 0, -0.45, 0.45, 0.4, 0.45, { skip: FACE.ny });
    for (const [x, z, c] of [[-0.2, -0.1, 'terracotta'], [0.16, 0.12, 'charcoal']] as const) paint(c).cylinder(x, z, 0.4, 0.56, 0.09, 0.08, 14);
  });
  frame.at(22, 0.08, 4.1, Math.PI, () => bench(paint));
  for (const x of [9.5, 24.3]) {
    frame.at(x, 0.08, 4.2, 0, () => trough(paint, 0.9, 0.9, 0.6, 'charcoal'));
    plant('olive', x, 4.2, 0.56, 0.62);
    for (let i = 0; i < 4; i++) plant('lavender', x + Math.cos(i * 1.57 + 0.8) * 0.3, 4.2 + Math.sin(i * 1.57 + 0.8) * 0.3, 0.6, 0.6);
  }
  island(t, x0, 5.1, x1, 6.4, 0.26, 'mulch');
  bed(['lavender', 'grass', 'lavender', 'strap', 'agave'], x0 + 0.3, 5.3, x1 - 0.3, 6.2, 0.22, 0.52, [0.46, 0.72]);
  for (const x of [10.6, 14.6, 18.6, 22.6]) bollard(t, x, 6.8);
}

/** Trees, parked cars and a crossing. */
function street({ paint, frame, plant, rand, parts, glim, halo }: Tools): void {
  const pit = (x: number, z: number, scale: number) => {
    paint('charcoal').box(x - 0.72, -0.02, z - 0.72, x + 0.72, 0.012, z + 0.72, { skip: FACE.ny });
    paint('mulch').rect([x - 0.6, 0.02, z + 0.6], [1.2, 0, 0], [0, 0, -1.2]);
    plant('tree', x, z, scale, 0);
  };
  for (const x of [-44, -55, -66, -78, -91, -105, -120, 39, 50, 61, 73, 86, 100, 115]) pit(x, 29.5, 0.95 + rand() * 0.22);
  for (const x of [-30, -41, -52, -63, -75, -88, -102, -118, 47, 58, 69, 81, 95, 110]) pit(x, 42.1, 0.95 + rand() * 0.22);
  // The avenue goes on into the haze.
  for (const x of [-136, -153, -171, -190, -210, -232, 132, 149, 167, 186, 206]) for (const z of [29.5, 42.1]) plant('tree', x + (rand() - 0.5) * 3, z, 0.95 + rand() * 0.3, 0);
  const cars: [number, number, PaintName, number][] = [[-71, 32.4, 'carWhite', 0], [-61.5, 32.4, 'carSand', 0], [-49.5, 32.4, 'carBlack', 0], [45, 32.4, 'carGrey', 0], [54.5, 32.4, 'carWhite', 0], [79, 32.4, 'carBlack', 0], [-36, 39.3, 'carWhite', Math.PI], [64, 39.3, 'carSand', Math.PI]];
  for (const [x, z, colour, turn] of cars) frame.at(x, -0.15, z, turn, () => car(paint, colour));
  for (let i = 0; i < 9; i++) paint('line').rect([0.6, -0.136, 32.35 + i * 0.95], [3.2, 0, 0], [0, 0, -0.5]);
  for (const [x, z] of [[-60, 29.3], [58, 29.3], [-47, 42.6], [42, 42.6]]) {
    const out = z > 36 ? -1 : 1;
    lampPost(paint, parts.lamp, x, z, 5.2, out);
    halo(x, 5.2, z + out * 0.33);
    glim(x, z + out * 0.4, 7);
  }
}

/** Open land across the street: a sandy path between lavender and tall grass. */
function meadow(t: Tools): void {
  const { paint, plant, rand, filler } = t;
  const path = (z: number) => 2.4 + ((z - 43) / 34) ** 1.6 * 13;
  const b = paint('sandstone');
  const first = b.vertexCount;
  const rows = 18;
  for (let i = 0; i <= rows; i++) {
    const z = 43.1 + (i / rows) * 40;
    const x = path(z);
    const w = 1.15 + 0.16 * Math.sin(i * 1.7);
    for (const s of [-1, 0, 1]) b.vertex(x + s * w, LAND + 0.03, z, 0, 1, 0, 0, 0);
  }
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < 2; k++) {
      const a = first + i * 3 + k;
      b.triangle(a, a + 3, a + 4);
      b.triangle(a, a + 4, a + 1);
    }
  }

  // Dry stone wall along the pavement, open at the path.
  for (const [from, to] of [[-116, -0.8], [5.4, 118]] as const) {
    for (let x = from; x < to; ) {
      const near = Math.abs(x - 2) < 46;
      const w = near ? 0.42 + rand() * 0.42 : 1.1 + rand() * 1.1;
      const h = 0.34 + rand() * 0.16;
      const d = 0.22 + rand() * 0.06;
      const colours: PaintName[] = ['fieldstone', 'sandstone', 'fieldstone', 'stone'];
      paint(colours[Math.floor(rand() * 4)]).box(x, LAND, 44.3 - d, x + w - 0.025, LAND + h, 44.3 + d, { skip: FACE.ny });
      if (rand() < 0.72) paint(colours[Math.floor(rand() * 4)]).box(x + 0.05, LAND + h + 0.012, 44.3 - d * 0.86, x + w * 0.9, LAND + h + 0.2 + rand() * 0.12, 44.3 + d * 0.86, { skip: FACE.ny });
      x += w;
    }
  }
  for (const [x, s] of [[6.6, 1.2], [-27, 1.1], [33, 0.9], [-69, 1], [84, 1.05]] as const) plant('bougainvillea', x, 45.2, s, LAND);
  for (const [x, s] of [[-1.9, 1.2], [-12.5, 1.05], [21, 1.15], [-46, 1.2], [58, 1.1]] as const) plant('shrub', x, 45.2, s, LAND);

  // Lavender on the left of the path.
  for (let row = 0; row < 8; row++) {
    const z = 47.2 + row * 1.85;
    const place = (from: number, step: number) => {
      for (let x = from; x < path(z) - 2.2; x += step) plant('lavender', x + (rand() - 0.5) * 0.2, z + (rand() - 0.5) * 0.24, 0.92 + rand() * 0.32, LAND);
    };
    place(-44 + row * 1.5, 1.44);
    filler(() => place(-43.28 + row * 1.5, 1.44));
  }
  // Tall grass, stones and agaves on the right.
  const wild = (count: number, kinds: readonly PlantKind[], x0: number, x1: number, z0: number, z1: number, scale: readonly [number, number]) => {
    for (let i = 0; i < count; i++) {
      const [x, z] = [x0 + rand() * (x1 - x0), z0 + rand() ** 1.25 * (z1 - z0)];
      if (Math.abs(x - path(z)) < 1.7 || (x < path(z) && x > -46 && z > 46.2 && z < 61.4)) continue;
      plant(kinds[Math.floor(rand() * kinds.length)], x, z, scale[0] + rand() * (scale[1] - scale[0]), landHeight(x, z));
    }
  };
  wild(170, ['grass', 'grass', 'grass', 'strap'], 4, 64, 45.4, 80, [0.7, 1.25]);
  wild(46, ['shrub', 'agave', 'shrub', 'flowers'], -70, 100, 45.6, 82, [0.6, 1.2]);
  filler(() => {
    wild(560, ['grass', 'grass', 'grass', 'lavender'], -80, 110, 45.4, 84, [0.6, 1.2]);
    wild(90, ['shrub', 'grass'], -80, 110, 45.6, 84, [0.5, 1]);
  });
  for (const [x, z, s] of [[7.2, 46.8, 1.1], [8.6, 47.6, 0.7], [15, 53, 0.9], [-0.4, 63.2, 0.8], [26, 49, 1.2], [38, 57, 1]] as const) boulder(t, x, z, s, LAND);
  for (const [x, z, s] of [[-58, 50, 1.4], [-66, 60, 1.3], [-78, 53, 1.5], [-56, 70, 1.2], [58, 54, 1.4], [70, 62, 1.5], [83, 54, 1.3], [66, 76, 1.3], [96, 63, 1.4]] as const) plant('olive', x, z, s, landHeight(x, z));
  for (const [x, z, s] of [[-90, 49, 1], [-93.5, 50.5, 0.86], [104, 49.5, 1], [107, 51, 0.88]] as const) plant('cypress', x, z, s, landHeight(x, z));
}

/** Tufts and low bushes on the land behind the hedges, which the roof and the view from above look down on. */
function openLand({ plant, filler }: Tools): void {
  const rand = random(77);
  const scatter = (count: number, kinds: readonly PlantKind[], from: number, to: number) => {
    for (let i = 0; i < count; i++) {
      const [x, z, scale, turn] = [-120 + rand() * 250, 22 - rand() * 157, from + rand() * (to - from), rand() * 6.3];
      const kind = kinds[Math.floor(rand() * kinds.length)];
      // Neither on the plot nor around the second block.
      if ((x > -47.5 && x < 64.5 && z > -63) || (x > 50 && x < 124 && z > -76 && z < 6)) continue;
      plant(kind, x, z, scale, landHeight(x, z), turn);
    }
  };
  scatter(170, ['shrub', 'grass', 'grass', 'agave'], 0.8, 1.5);
  filler(() => scatter(900, ['grass', 'grass', 'grass', 'grass', 'shrub'], 0.8, 1.5));
}

/** Between the forecourt and the pool. */
function eastGarden(t: Tools): void {
  const { frame, paint, plant, bed, filler } = t;
  steppingStones(t, [[34.4, 8.4], [38.6, 10.6], [43.4, 11.4], [48.6, 10.4], [53.4, 8.4], [56.6, 6.6]], -0.02);
  for (const [x, z, s] of [[37.4, 14.2, 1.08], [47.4, 15.6, 1.14], [57.2, 12.2, 1.05], [41, 7.9, 0.92]] as const) plant('tree', x, z, s);
  plant('pine', 58.8, 24.4, 0.92);
  plant('pine', 31.4, 24.6, 0.84);
  bed(['lavender', 'grass', 'lavender', 'strap'], 35, 18.2, 61, 19.5, 0, 0.95, [0.8, 1.15]);
  bed(['agave', 'grass', 'flowers', 'lavender'], 39, 12.4, 53, 13.6, 0, 1.15, [0.7, 1.05]);
  bed(['shrub', 'flowers', 'grass'], 42.4, 7, 52, 8.3, 0, 1.2, [0.7, 1]);
  filler(() => {
    bed(['shrub', 'grass', 'strap'], 35, 15.6, 60, 18, 0, 1.5, [0.5, 0.95]);
    bed(['shrub', 'flowers', 'lavender'], 28.5, 21.2, 62, 27.4, 0, 2, [0.7, 1.15]);
  });
  frame.at(50.4, 0, 12.1, Math.PI, () => bench(paint));
  for (const [x, z, s] of [[36, 11.8, 0.9], [44.8, 13.9, 1.1], [54.8, 10.9, 0.8]] as const) boulder(t, x, z, s, 0);
  for (const [x, z] of [[36.8, 8.6], [41.6, 12.2], [46.6, 9.9], [52, 10.2], [56, 8.4]]) bollard(t, x, z);
}

/** Drive along the west side to the parking places. */
function westGarden(t: Tools): void {
  const { paint, ground, plant, bed, filler } = t;
  ground('pavers', -40.2, 14.6, -34, 19.4, 0, 2.4);
  ground('pavers', -40.2, -38, -35.4, 14.6, 0, 2.4);
  ground('pavers', -35.4, -38, -30, -32.6, 0, 2.4);
  for (const x of [-40.36, -35.4]) paint('stone').box(x, 0, x < -40 ? -38 : -32.4, x + 0.16, 0.12, 14.4, { skip: FACE.ny, seg: [1, 1, 16] });
  for (const [kind, z, s] of [['tree', 6, 1.05], ['olive', -1, 1.3], ['pine', -9.5, 0.95], ['tree', -18, 1.1], ['olive', -26, 1.4], ['tree', -34.5, 1.05], ['pine', -44, 1]] as const) plant(kind, -43, z, s);
  bed(['lavender', 'grass', 'shrub', 'flowers'], -42, -37, -40.7, 14, 0, 1.25, [0.7, 1.1]);
  filler(() => bed(['shrub', 'grass', 'strap'], -44.6, -44, -42.2, 12, 0, 1.7, [0.7, 1.2]));
  for (const z of [10, 0, -10, -20, -30]) bollard(t, -34.9, z);
}

function rearGarden(t: Tools): void {
  const { frame, paint, plant, bed, filler } = t;
  paint('gravel').rect([-42, 0, -50.2], [100, 0, 0], [0, 0, -1.7], { sx: 40, sy: 1 });
  for (const [kind, x, z, s] of [
    ['tree', -28.5, -48.4, 1.05], ['pine', -12, -57, 1.05], ['tree', -1.4, -48.2, 1.1], ['pine', 20, -57.4, 1.1], ['tree', 25.6, -48.4, 1.05],
    ['tree', 36.5, -55.6, 1.1], ['pine', -29, -57.6, 1], ['tree', 50, -47.8, 1.05], ['cypress', 60.4, -56, 0.95], ['cypress', 60.4, -52.6, 0.85],
  ] as const) plant(kind, x, z, s);
  bed(['lavender', 'flowers', 'grass', 'shrub'], -40, -49.8, 56, -48.9, 0, 1.3, [0.7, 1.05]);
  filler(() => {
    bed(['shrub', 'grass', 'strap', 'flowers'], -43, -59.6, 60, -53.2, 0, 2.3, [0.7, 1.25]);
    bed(['shrub', 'strap', 'grass'], -29, -25.6, 29, -22.4, 0, 1.5, [0.55, 0.95]);
  });
  for (const x of [-22, 8, 42]) frame.at(x, 0, -52.8, 0, () => bench(paint));
  for (const x of [-34, -18, -6, 14, 30, 48]) bollard(t, x, -49.7);
}

/** What makes the pool terrace look used. */
function poolside(t: Tools): void {
  const { frame, paint, plant, bed, filler, rand } = t;
  const rim = 46.5;
  for (const z of SUNBEDS) frame.at(rim + 2.7, 0, z, 0, () => table(paint, 0.2, 0.42));
  // Handrails of the ladder.
  const rail = paint('steel');
  for (const z of [-10.6, -11.2]) rail.tube([[rim - 0.1, -0.4, z], [rim - 0.1, 0.55, z], [rim + 0.12, 0.78, z], [rim + 0.42, 0.62, z], [rim + 0.42, 0.04, z]], 0.022, 7);
  // Shower with a timber back.
  frame.at(55.6, 0, -6, -0.5, () => {
    const wood = paint('teakLight');
    for (let i = 0; i < 6; i++) wood.box(-0.42 + i * 0.142, 0, -0.03, -0.42 + i * 0.142 + 0.128, 2.15, 0.03, { skip: FACE.ny });
    paint('steel').tube([[0, 0.9, 0.06], [0, 2.3, 0.06], [0, 2.36, 0.3]], 0.018, 7);
    paint('steel').cylinder(0, 0.34, 2.3, 2.34, 0.11, 0.09, 14, { bottom: true });
    paint('stone').box(-0.6, 0, -0.1, 0.6, 0.05, 1, { skip: FACE.ny });
  });
  for (const [x, z, kind, s] of [[35.6, -9.2, 'agave', 0.85], [35.6, -18, 'olive', 0.5], [35.6, -27, 'agave', 0.9], [48.8, -32.4, 'olive', 0.55], [37.2, -34.4, 'agave', 0.85], [47.6, -7, 'agave', 0.9]] as const) {
    frame.at(x, 0, z, 0, () => pot(paint, 0.4, 0.62, kind === 'olive' ? 'charcoal' : 'terracotta'));
    plant(kind, x, z, s, 0.58);
  }
  // Everything that grows on the terrace has its own bed with a low kerb.
  island(t, 57, -40.2, 60, 4.4, 0.14, 'mulch');
  bed(['shrub', 'lavender', 'flowers', 'grass'], 58.4, -40, 59.8, 4, 0.1, 1.05, [0.7, 1.1]);
  bed(['lavender', 'agave', 'lavender', 'strap'], 57.2, -39.8, 58.3, 4.1, 0.1, 1.2, [0.55, 0.8]);
  island(t, 49.2, -41.9, 57, -37.2, 0.14, 'mulch');
  bed(['shrub', 'lavender', 'strap'], 49.5, -41.6, 56.8, -40.4, 0.1, 1.1, [0.7, 1.05]);
  filler(() => bed(['shrub', 'flowers', 'grass'], 49.8, -39.8, 56.6, -37.6, 0.1, 1.4, [0.6, 1]));
  for (const [x, z, s] of [[37.2, -40.8, 1.25], [46.8, -40.6, 1.2], [32.2, -41, 1.1]] as const) {
    frame.at(x, 0, z, 0, () => trough(paint, 0.8, 0.6, 0.4, 'charcoal'));
    plant('bougainvillea', x, z, s, 0.36);
  }
  for (const [x, z] of [[35.2, -33.5], [49.4, -34], [35, -4.4], [35.4, 3.6]] as const) {
    island(t, x - 0.8, z - 0.8, x + 0.8, z + 0.8, 0.14, 'mulch');
    for (let i = 0; i < 5; i++) plant(i % 2 ? 'strap' : 'lavender', x + Math.cos(i * 1.26 + 0.5) * 0.52, z + Math.sin(i * 1.26 + 0.5) * 0.52, 0.55 + rand() * 0.2, 0.1);
  }
  // Lawn with a palm in the wide part of the terrace.
  island(t, 47.4, -5.4, 52.6, -1.4, 0.16, 'lawn');
  bed(['lavender', 'grass', 'lavender', 'flowers'], 47.7, -5.1, 52.3, -4.3, 0.12, 0.62, [0.6, 0.85]);
  bed(['agave', 'strap'], 50.6, -3.4, 52.2, -1.8, 0.12, 0.9, [0.6, 0.9]);
  // A place to sit in the shade of the palms.
  frame.at(53.6, 0, 1.4, 0, () => table(paint, 0.5, 0.72));
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + 0.4;
    frame.at(53.6 + Math.sin(a) * 0.95, 0, 1.4 + Math.cos(a) * 0.95, a + Math.PI, () => chair(paint, 'render', 'teak'));
  }
  for (const z of [-8, -14, -20, -26, -32]) bollard(t, 34.6, z);
  for (const z of [-12, -20, -28]) bollard(t, 56.4, z);
}
