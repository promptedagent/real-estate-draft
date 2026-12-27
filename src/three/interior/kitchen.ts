import { FACE, type V3 } from '../geometry/MeshBuilder.ts';
import { bottle, picture, rug, vessel } from './decor.ts';
import { F, type Finish, type Kit } from './kit.ts';

// L-shaped kitchen and the utility end of the hall.

const TAU = Math.PI * 2;
const GAP = 0.0025;

/** Flat door or drawer front. Local axes: x along the run, y up, +z towards the room. */
function front(k: Kit, look: Finish, x0: number, x1: number, y0: number, y1: number, z: number): void {
  k.use('solid', look).box(x0 + GAP, y0 + GAP, z, x1 - GAP, y1 - GAP, z + 0.019, { skip: FACE.nz });
}

/** Black base units with a recessed grip channel under the worktop. */
function base(k: Kit, units: readonly { from: number; to: number; rows: readonly number[] }[], x0: number, x1: number, depth: number): void {
  const b = k.use('solid', F.blackMatt);
  // Open at the top, where the stone lies on it and the sink hangs into it.
  b.box(x0, 0.1, 0, x1, 0.88, depth - 0.02, { skip: FACE.nz | FACE.ny | FACE.py });
  b.box(x0 + 0.01, 0, 0, x1 - 0.01, 0.1, depth - 0.075, { skip: FACE.nz | FACE.ny | FACE.py });
  k.use('solid', F.darkSteel).box(x0, 0.845, depth - 0.02, x1, 0.849, depth - 0.006, { skip: FACE.nz });
  for (const unit of units) {
    unit.rows.slice(0, -1).forEach((y, i) => {
      front(k, F.graphite, unit.from, unit.to, y, unit.rows[i + 1], depth - 0.02);
      // Fine horizontal grooves, as on the photographed fronts.
      const lines = Math.floor((unit.rows[i + 1] - y) / 0.125);
      for (let j = 1; j <= lines; j++) {
        const gy = y + ((unit.rows[i + 1] - y) * j) / (lines + 1);
        k.use('solid', F.darkSteel).box(unit.from + GAP, gy - 0.0012, depth - 0.001, unit.to - GAP, gy + 0.0012, depth, { skip: FACE.nz });
      }
    });
  }
  // Line of light under the overhang of the worktop.
  k.strip([x0 + 0.02, 0.8785, depth + 0.004], [x1 - x0 - 0.04, 0, 0], [0, 0, 0.01], 0.34, { day: 0.6 });
}

/** Slanted bar of light in the corner under the wall units; it washes the stone behind the worktop. */
function washLight(k: Kit, x0: number, x1: number): void {
  k.strip([x0, 1.466, 0.05], [x1 - x0, 0, 0], [0, -0.011, 0.011], 2, { day: 0.8 });
}

/** Run along the bedroom wall. Local x is apartment x, z = 0 lies on the wall. */
function mainRun(k: Kit): void {
  base(k, [{ from: 3.05, to: 3.6, rows: [0.1, 0.35, 0.6, 0.84] }, { from: 4.2, to: 5.02, rows: [0.1, 0.84] }], 3.05, 5.02, 0.58);
  k.use('solid', F.blackMatt).box(3.03, 0, 0, 3.05, 0.88, 0.58);
  const stone = k.use('stoneBlack', { ...F.plain, rough: 0.16 });
  stone.box(3.03, 0.88, 0.004, 5.595, 0.92, 0.61, { skip: FACE.nz | FACE.px });
  stone.rect([3.05, 0.92, 0.012], [2.545, 0, 0], [0, 0.56, 0]);
  stone.rect([3.6, 1.48, 0.012], [0.6, 0, 0], [0, 0.14, 0]);
  // Post that closes the inner corner of the two runs.
  k.use('solid', F.blackMatt).box(5, 0.1, 0.55, 5.05, 0.88, 0.6, { skip: FACE.ny | FACE.py });

  // Oven under the hob.
  k.use('solid', F.blackGlass).box(3.603, 0.16, 0.56, 4.197, 0.7, 0.581, { skip: FACE.nz });
  k.use('solid', F.darkSteel).box(3.603, 0.705, 0.56, 4.197, 0.842, 0.581, { skip: FACE.nz });
  front(k, F.graphite, 3.6, 4.2, 0.1, 0.16, 0.56);
  const bar = k.use('solid', F.steel);
  bar.tube([[3.67, 0.655, 0.622], [4.13, 0.655, 0.622]], 0.0085, 10);
  for (const x of [3.7, 4.1]) bar.box(x - 0.006, 0.648, 0.58, x + 0.006, 0.662, 0.622);
  for (const x of [3.7, 4.1]) k.tilt(x, 0.773, 0.581, 90, () => k.use('solid', F.steel).cylinder(0, 0, 0, 0.022, 0.021, 0.019, 20));
  k.use('solid', F.blackGlass).box(3.82, 0.745, 0.581, 3.98, 0.8, 0.583, { skip: FACE.nz });

  // Hob.
  k.use('solid', F.blackGlass).box(3.61, 0.92, 0.06, 4.19, 0.926, 0.56, { skip: FACE.ny });
  for (const [x, z, r] of [[3.76, 0.19, 0.075], [4.04, 0.2, 0.095], [3.76, 0.43, 0.095], [4.04, 0.43, 0.075]]) {
    const ring = Array.from({ length: 33 }, (_, i): V3 => [x + Math.cos((i / 32) * TAU) * r, 0.9262, z + Math.sin((i / 32) * TAU) * r]);
    k.use('solid', F.greyPanel).tube(ring, 0.0011, 4, false);
  }

  // Upper cabinets with a light line below, and the hood between them.
  const uppers = (x0: number, x1: number, doors: number, y0 = 1.48) => {
    k.use('solid', F.sage).box(x0, y0, 0, x1, 2.392, 0.33, { skip: FACE.nz });
    for (let i = 0; i < doors; i++) front(k, F.sage, x0 + ((x1 - x0) * i) / doors, x0 + ((x1 - x0) * (i + 1)) / doors, y0 - 0.012, 2.392, 0.33);
  };
  uppers(3.05, 3.6, 1);
  uppers(3.6, 4.2, 1, 1.72);
  uppers(4.2, 5.25, 2);
  k.use('solid', F.sage).box(5.25, 1.48, 0, 5.6, 2.392, 0.33, { skip: FACE.nz });
  const hood = k.use('solid', { ...F.taupe, rough: 0.55, metal: 0.35 });
  hood.box(3.602, 1.6, 0.012, 4.198, 1.7, 0.36, { skip: FACE.nz });
  hood.box(3.602, 1.575, 0.012, 4.198, 1.6, 0.47, { skip: FACE.nz });
  k.use('solid', F.darkSteel).box(3.66, 1.571, 0.05, 4.14, 1.575, 0.42, { skip: FACE.py });
  washLight(k, 3.06, 3.59);
  washLight(k, 4.21, 5.55);

  // Towel over the bar of the oven.
  const cloth = k.use('fabric', F.drape);
  cloth.roundedBox(3.9, 0.515, 0.6345, 0.2, 0.3, 0.007, 0.003, { corner: 2, mid: 6, warp: (p) => [p[0], p[1], p[2] + Math.sin(p[0] * 60) * 0.0022] });
  cloth.roundedBox(3.9, 0.56, 0.609, 0.2, 0.21, 0.006, 0.003, { corner: 2, mid: 4 });
  cloth.roundedBox(3.9, 0.667, 0.622, 0.2, 0.012, 0.03, 0.006, { corner: 3 });

  // Coffee machine in the corner, oil and vinegar beside the hob.
  k.at(5.24, 0.92, 0.31, -38, () => {
    const m = k.use('solid', F.steel);
    m.roundedBox(0, 0.165, -0.07, 0.25, 0.31, 0.16, 0.012, { corner: 3 });
    m.roundedBox(0, 0.275, 0.075, 0.25, 0.09, 0.15, 0.012, { corner: 3 });
    m.roundedBox(0, 0.022, 0.07, 0.25, 0.036, 0.17, 0.008, { corner: 2 });
    const d = k.use('solid', F.black);
    d.box(-0.105, 0.0405, 0.0, 0.105, 0.043, 0.145);
    d.cylinder(0, 0.085, 0.195, 0.232, 0.03, 0.03, 24, { bottom: true });
    d.tube([[0, 0.212, 0.11], [0, 0.205, 0.2]], 0.0095, 10);
    d.box(-0.08, 0.255, 0.15, 0.08, 0.3, 0.1525);
    k.tilt(0.095, 0.277, 0.15, 90, () => k.use('solid', F.chrome).cylinder(0, 0, 0, 0.014, 0.012, 0.011, 18));
    k.frame.at(0, 0.043, 0.085, 0, () => vessel(k, F.ceramic, 0.032, 0.055));
    for (const x of [-0.06, 0.03]) k.frame.at(x, 0.32, -0.05, 0, () => vessel(k, F.ceramic, 0.034, 0.06));
  });
  k.frame.at(4.31, 0.92, 0.12, 0, () => bottle(k, F.darkGlass, 0.031, 0.29));
  k.frame.at(4.385, 0.92, 0.16, 0, () => bottle(k, F.amber, 0.027, 0.23));

  // Kettle, boards and a jar of wooden spoons.
  k.frame.at(4.7, 0.92, 0.26, 0, () => {
    k.loft(k.use('solid', F.steel), [{ y: 0.004, rx: 0.078 }, { y: 0.02, rx: 0.082 }, { y: 0.13, rx: 0.07 }, { y: 0.185, rx: 0.05 }, { y: 0.2, rx: 0.018 }], { seg: 26, rows: 3 });
    k.use('solid', F.black).tube([[0.045, 0.19, 0], [0.09, 0.2, 0], [0.112, 0.15, 0], [0.1, 0.07, 0], [0.078, 0.05, 0]], 0.008, 8);
    k.use('solid', F.steel).tube([[-0.066, 0.12, 0], [-0.1, 0.15, 0], [-0.118, 0.172, 0]], 0.011, 8);
  });
  k.tilt(3.24, 0.92, 0.075, -9, () => {
    k.use('wood', F.oak).roundedBox(0, 0.17, 0, 0.24, 0.34, 0.018, 0.012, { corner: 3 });
    k.use('wood', F.walnut).roundedBox(0.075, 0.13, 0.022, 0.18, 0.26, 0.016, 0.012, { corner: 3 });
  });
  k.frame.at(3.47, 0.92, 0.16, 0, () => {
    k.loft(k.use('solid', F.ceramic), [{ y: 0, rx: 0.045 }, { y: 0.012, rx: 0.05 }, { y: 0.13, rx: 0.05 }], { seg: 22, rows: 1, top: false });
    for (const [x, z, h, lean] of [[0.01, 0.01, 0.27, 0.05], [-0.015, 0, 0.25, -0.07], [0, -0.018, 0.29, 0.01]]) {
      k.use('wood', F.oak).tube([[x, 0.02, z], [x + lean * 0.6, h * 0.7, z], [x + lean, h, z]], 0.0055, 7);
    }
  });
}

/** Return along the side facade with the sink and the tall housing. */
function sideRun(k: Kit): void {
  // Local x points towards the street, so everything lies at negative x.
  const X = (z: number) => z + 3.62;
  base(k, [{ from: X(-4.9), to: X(-4.42), rows: [0.1, 0.84] }, { from: X(-5.38), to: X(-4.9), rows: [0.1, 0.84] }], X(-5.42), X(-4.42), 0.58);
  const [hx0, hx1, hz0, hz1] = [X(-5.3), X(-4.56), 0.1, 0.5];
  const top = k.use('stoneBlack', { ...F.plain, rough: 0.16 });
  top.box(X(-5.39), 0.88, 0.004, hx0, 0.92, 0.61, { skip: FACE.nz | FACE.nx });
  top.box(hx1, 0.88, 0.004, X(-4.42), 0.92, 0.61, { skip: FACE.nz });
  top.box(hx0, 0.88, 0.004, hx1, 0.92, hz0, { skip: FACE.nz | FACE.px | FACE.nx });
  top.box(hx0, 0.88, hz1, hx1, 0.92, 0.61, { skip: FACE.px | FACE.nx });
  // Another part of the slab, turned round, so that the veins of the two walls differ.
  top.rect([X(-5.99), 0.92, 0.012], [1.57, 0, 0], [0, 0.56, 0], { uv: [1.42, 0.1, 0.44, 0.45] });

  // Double bowl.
  const bowl = k.use('solid', F.sink);
  const mid = (hx0 + hx1) / 2;
  for (const [a, b] of [[hx0, mid - 0.012], [mid + 0.012, hx1]]) {
    bowl.rect([a, 0.72, hz1], [b - a, 0, 0], [0, 0, hz0 - hz1]);
    bowl.rect([a, 0.72, hz0], [b - a, 0, 0], [0, 0.2, 0]);
    bowl.rect([b, 0.72, hz1], [a - b, 0, 0], [0, 0.2, 0]);
    bowl.rect([a, 0.72, hz1], [0, 0, hz0 - hz1], [0, 0.2, 0]);
    bowl.rect([b, 0.72, hz0], [0, 0, hz1 - hz0], [0, 0.2, 0]);
    k.use('solid', F.darkSteel).disc((a + b) / 2, 0.7215, (hz0 + hz1) / 2, 0.042, 20);
    k.use('solid', F.sink);
  }
  bowl.box(mid - 0.012, 0.72, hz0, mid + 0.012, 0.915, hz1);
  const tap = k.use('solid', F.chrome);
  tap.cylinder(mid, 0.062, 0.92, 0.955, 0.024, 0.022, 20);
  const spout = Array.from({ length: 11 }, (_, i): V3 => {
    if (i < 3) return [mid, 0.95 + i * 0.1, 0.062];
    const a = ((i - 2) / 8) * Math.PI;
    return [mid, 1.15 + Math.sin(a) * 0.1, 0.162 - Math.cos(a) * 0.1];
  });
  tap.tube(spout, 0.0115, 12);
  tap.tube([[mid + 0.02, 0.945, 0.062], [mid + 0.07, 0.975, 0.062]], 0.007, 8);
  k.frame.at(mid + 0.2, 0.92, 0.055, 0, () => bottle(k, F.ceramic, 0.029, 0.17));

  // Upper cabinet beside the tall housing.
  k.use('solid', F.sage).box(X(-5.67), 1.48, 0, X(-4.42), 2.392, 0.33, { skip: FACE.nz });
  front(k, F.sage, X(-5.67), X(-5.05), 1.468, 2.392, 0.33);
  front(k, F.sage, X(-5.05), X(-4.42), 1.468, 2.392, 0.33);
  washLight(k, X(-5.94), X(-4.44));

  // Housing with the dark fridge.
  const h = k.use('solid', F.graphite);
  h.box(X(-4.42), 0, 0.004, X(-4.39), 2.392, 0.62, { skip: FACE.nz });
  h.box(X(-3.65), 0, 0.004, X(-3.62), 2.392, 0.62, { skip: FACE.nz });
  h.box(X(-4.39), 1.86, 0.004, X(-3.65), 2.392, 0.6, { skip: FACE.nz | FACE.px | FACE.nx });
  front(k, F.graphite, X(-4.39), X(-4.02), 1.86, 2.392, 0.6);
  front(k, F.graphite, X(-4.02), X(-3.65), 1.86, 2.392, 0.6);
  const fridge = k.use('solid', F.darkSteel);
  fridge.box(X(-4.375), 0.05, 0.02, X(-3.665), 1.83, 0.56, { skip: FACE.nz });
  fridge.roundedBox(X(-4.02), 1.595, 0.59, 0.7, 0.46, 0.06, 0.012, { corner: 3 });
  fridge.roundedBox(X(-4.02), 0.708, 0.59, 0.7, 1.28, 0.06, 0.012, { corner: 3 });
  for (const [y0, y1] of [[1.4, 1.62], [0.95, 1.3]]) k.use('solid', F.steel).box(X(-4.335), y0, 0.62, X(-4.32), y1, 0.645);
  k.use('solid', F.blackMatt).box(X(-4.39), 0, 0.06, X(-3.65), 0.05, 0.54, { skip: FACE.nz });
}

export function kitchen(k: Kit): void {
  k.frame.at(0, 0, -6, 0, () => mainRun(k));
  k.at(5.6, 0, -3.62, -90, () => sideRun(k));
}

/** Mirrored wardrobe: slim black frames around tinted glass. Local +z faces the room. */
export function mirrorWardrobe(k: Kit, id: number, width: number, depth: number, height: number, doors: number): void {
  const w = width / 2;
  const b = k.use('solid', F.blackMatt);
  b.box(-w, 0, 0.004, w, height, depth - 0.024, { skip: FACE.nz | FACE.ny });
  b.box(-w, 0, depth - 0.024, w, 0.05, depth - 0.012, { skip: FACE.nz });
  const t = 0.016;
  for (let i = 0; i < doors; i++) {
    const x0 = -w + (width * i) / doors + GAP;
    const x1 = -w + (width * (i + 1)) / doors - GAP;
    const f = k.use('solid', F.black);
    const [y0, y1] = [0.055, height - 0.008];
    f.box(x0, y0, depth - 0.022, x0 + t, y1, depth, { skip: FACE.nz });
    f.box(x1 - t, y0, depth - 0.022, x1, y1, depth, { skip: FACE.nz });
    f.box(x0 + t, y0, depth - 0.022, x1 - t, y0 + t, depth, { skip: FACE.nz });
    f.box(x0 + t, y1 - t, depth - 0.022, x1 - t, y1, depth, { skip: FACE.nz });
    k.mirror(id, F.mirror, [x0 + t, y0 + t, depth - 0.004], [x1 - x0 - 2 * t, 0, 0], [0, y1 - y0 - 2 * t, 0]);
  }
}

function washer(k: Kit): void {
  k.use('solid', F.plastic).roundedBox(0, 0.425, 0.3, 0.6, 0.85, 0.56, 0.012, { corner: 2, skip: FACE.ny });
  k.tilt(0, 0.4, 0.58, 90, () => {
    k.use('solid', F.trim).cylinder(0, 0, 0, 0.02, 0.2, 0.19, 40);
    k.use('solid', F.darkSteel).cylinder(0, 0, 0.02, 0.032, 0.165, 0.16, 40);
    k.use('solid', F.blackGlass).cylinder(0, 0, 0.032, 0.036, 0.145, 0.135, 40);
  });
  k.use('solid', F.greyPanel).box(-0.28, 0.735, 0.58, -0.09, 0.82, 0.583, { skip: FACE.nz });
  k.use('solid', F.blackGlass).box(0.06, 0.745, 0.58, 0.27, 0.81, 0.583, { skip: FACE.nz });
  k.tilt(0, 0.778, 0.58, 90, () => k.use('solid', F.chrome).cylinder(0, 0, 0, 0.022, 0.03, 0.027, 24));
}

export function hall(k: Kit): void {
  // Wardrobe along the party wall. Local x runs towards the rear.
  k.at(0, 0, -8.7, 90, () => mirrorWardrobe(k, 1, 2.8, 0.6, 2.39, 4));
  // Washing machine in the niche behind it, with a mirrored cabinet above.
  k.at(0, 0, -10.475, 90, () => {
    washer(k);
    k.use('wood', F.oak).box(-0.345, 0.88, 0.01, 0.345, 0.905, 0.6);
    k.use('solid', F.blackMatt).box(-0.345, 1.35, 0.004, 0.345, 2.39, 0.576, { skip: FACE.nz });
    for (const x of [-0.345, 0.005]) {
      k.use('solid', F.black).box(x, 1.35, 0.578, x + 0.34, 2.386, 0.592, { skip: FACE.nz });
      k.mirror(1, F.mirror, [x + 0.012, 1.362, 0.596], [0.316, 0, 0], [0, 1.012, 0]);
    }
    k.at(0.2, 0.905, 0.3, 0, () => {
      const t = k.use('fabric', F.cream);
      for (let i = 0; i < 3; i++) t.roundedBox(0, 0.03 + i * 0.055, 0, 0.24, 0.05, 0.32, 0.022, { corner: 2, puff: [0, 0.004, 0.004] });
    });
    const bottle = [[0.905, 0.04], [1.05, 0.04], [1.07, 0.014], [1.1, 0.012]].map(([y, rx]) => ({ y, rx, x: -0.18, z: 0.32 }));
    k.loft(k.use('solid', F.ceramic), bottle, { seg: 18, rows: 1 });
  });
  k.use('fabric', F.mat).box(0.12, 0, -5.85, 0.72, 0.012, -5.1, { skip: FACE.ny });
  // Runner and one large picture on the long wall opposite the wardrobe.
  rug(k, 'rug', 0.98, -9.75, 1.78, -6.35, 'z');
  k.at(2.05, 1.5, -7.72, -90, () => picture(k, 'dunes', 0.86, F.walnutFrame, 0.06));
}
