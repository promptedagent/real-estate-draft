import { FACE, random, type V3 } from '../geometry/MeshBuilder.ts';
import { book, drape, fig, floorLamp, lantern, olive, pendant, picture, vessel } from './decor.ts';
import { F, hung, mix, noise, smooth, type Finish, type Kit, type Print } from './kit.ts';
import { CEILING } from './shell.ts';

// Living room, dining corner and loggia furniture, following the supplied photographs.

const TAU = Math.PI * 2;

/** Upholstery stitched into small squares. */
function tufted(k: Kit, look: Finish, x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, size: number): void {
  const b = k.use('fabric', look);
  const nx = Math.max(1, Math.round((x1 - x0) / size));
  const nz = Math.max(1, Math.round((z1 - z0) / size));
  const w = (x1 - x0) / nx;
  const d = (z1 - z0) / nz;
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      b.roundedBox(x0 + w * (i + 0.5), (y0 + y1) / 2, z0 + d * (j + 0.5), w - 0.002, y1 - y0, d - 0.002, 0.03, { corner: 2, mid: 2, puff: [0.004, 0.014, 0.004], skip: FACE.ny });
    }
  }
}

/** Where a cloth rests on such a seat: over the middle of the squares, dipping into the seams between them. */
function restsAt(x: number, z: number, x0: number, x1: number, z0: number, z1: number, y1: number, size: number): number {
  const square = (p: number, a: number, b: number): [number, number] => {
    const n = Math.max(1, Math.round((b - a) / size));
    const t = Math.min(n, Math.max(0, ((p - a) / (b - a)) * n));
    const line = Math.round(t);
    // The outer edges are no seams.
    return [(t - Math.min(n - 1, Math.floor(t))) * 2 - 1, line === 0 || line === n ? 1 : (Math.abs(t - line) * (b - a)) / n];
  };
  const [a, da] = square(x, x0, x1);
  const [c, dc] = square(z, z0, z1);
  const seam = (d: number) => Math.exp(-((d / 0.017) ** 2));
  return y1 + 0.014 * (1 - a * a) * (1 - c * c) - 0.012 * Math.max(seam(da), seam(dc));
}

/** Knitted throw, folded once, over the open side of the long seat. */
function blanket(k: Kit, x0: number, x1: number, z0: number, z1: number, y1: number, size: number): void {
  const [hem, r, side] = [0.17, 0.045, x0 - 0.026];
  const hang = y1 + 0.006 - r - hem;
  const bend = (r * Math.PI) / 2;
  const reach = hang + bend + 0.66;
  const middle = 1.4;
  const wave = (s: number, t: number): number => {
    const g = (c: number, w: number, a: number, b: number, p: number) => a * Math.exp(-(((t - c - b * Math.sin(s * 3.1 + p)) / w) ** 2));
    const loose = 0.6 + 0.75 * smooth(hang + bend + 0.1, 0, s);
    return loose * (g(0.2, 0.06, 0.017, 0.035, 0.4) + g(0.47, 0.05, 0.012, 0.05, 2.1) + g(0.76, 0.07, 0.019, 0.03, 4)) + 0.0025 * noise(s * 9, t * 7, 3);
  };
  /** `layer` 0 is the lower fold, which shows a little on all sides. */
  const at = (s: number, t: number, layer: number): V3 => {
    const width = 0.47 + 0.028 * (1 - layer);
    const z = middle + (t - 0.5) * width + 0.012 * Math.sin(s * 5 + t) + (layer - 1) * 0.004;
    const off = 0.003 + layer * 0.007 + wave(s, t);
    if (s < hang) return [side - off, hem + s, z];
    if (s < hang + bend) {
      const a = (s - hang) / r;
      return [side + r - Math.cos(a) * (r + off), hem + hang + Math.sin(a) * (r + off), z];
    }
    const x = side + r + s - hang - bend;
    return [x, mix(hem + hang + r, restsAt(x, z, x0, x1, z0, z1, y1, size), smooth(0, 0.07, s - hang - bend)) + off, z];
  };
  for (const layer of [0, 1]) {
    const from = layer ? 0 : 0.02;
    const to = reach + (layer ? 0 : 0.022);
    k.use('fabric', F.cream).surface(72, 36, (u, v) => at(mix(from, to, u), 1 - v, layer), { uv: [(to - from) / 0.55, 0.47 / 0.55] });
  }
  // Rolled edge along both long sides, fringe at both ends.
  for (const t of [0, 1]) k.use('fabric', F.cream).tube(Array.from({ length: 73 }, (_, i) => at((i / 72) * reach, t, 0.6)), 0.0055, 6);
  const rand = random(37);
  for (let i = 0; i < 44; i++) {
    const t = (i + 0.5) / 44;
    const [low, high] = [at(0, t, 1), at(reach, t, 1)];
    const drift = () => (rand() - 0.5) * 0.012;
    const l = 0.045 + rand() * 0.014;
    k.use('fabric', F.cream).tube([low, [low[0] - 0.002, low[1] - l, low[2] + drift()]], 0.0021, 4, false);
    const tip = high[0] + l;
    k.use('fabric', F.cream).tube([high, [tip, restsAt(tip, high[2], x0, x1, z0, z1, y1, size) + 0.004, high[2] + drift()]], 0.0021, 4, false);
  }
}

/** Corner sofa. Local x runs along the back, the seat faces +z, the long seat is on the left. */
function sofa(k: Kit): void {
  const W = 1.35;
  const D = 0.95;
  const L = 1.95;
  const split = -0.35;
  const base = k.use('fabric', F.sofaDark);
  base.roundedBox(0, 0.2, D / 2, 2 * W, 0.18, D, 0.03, { corner: 2, skip: FACE.ny });
  base.roundedBox((split - W) / 2, 0.2, (D + L) / 2 - 0.02, W + split, 0.18, L - D + 0.04, 0.03, { corner: 2, skip: FACE.ny });
  tufted(k, F.sofa, split, W - 0.2, 0.24, D + 0.01, 0.27, 0.44, 0.235);
  const long = [-W + 0.01, split - 0.004, 0.24, L + 0.01] as const;
  tufted(k, F.sofa, ...long, 0.27, 0.44, 0.235);
  const body = k.use('fabric', F.sofa);
  body.roundedBox(0, 0.51, 0.12, 2 * W, 0.6, 0.24, 0.07, { corner: 4, skip: FACE.ny });
  body.roundedBox(W - 0.1, 0.42, D / 2 + 0.02, 0.2, 0.4, D - 0.02, 0.08, { corner: 4, puff: [0.012, 0.01, 0], skip: FACE.ny });
  // Loose back cushions, pressed against each other.
  for (const [i, x] of [-0.86, 0, 0.84].entries()) {
    k.tilt(x, 0.44, 0.36, -13, () => {
      k.use('fabric', F.sofa).roundedBox(0, 0.21, 0, 0.89, 0.43, 0.2, 0.07, {
        corner: 4,
        mid: 5,
        puff: [0.01, 0.015, 0.035],
        warp: (p, n) => bump(p, n, 0.007 * noise(p[0] * 5 + i * 9, p[1] * 6, p[2] * 4)),
      });
    });
  }
  // Bolsters at both ends.
  for (const [x, z] of [[W - 0.31, 0.62], [-W + 0.13, 0.62]]) {
    k.frame.at(x, 0.535, z - 0.24, 0, () => k.tilt(0, 0, 0, 90, () => {
      k.loft(k.use('fabric', F.sofaDark), [{ y: 0, rx: 0.075 }, { y: 0.015, rx: 0.09 }, { y: 0.465, rx: 0.09 }, { y: 0.48, rx: 0.075 }], { seg: 18, rows: 2 });
    }));
  }
  const cushions: [number, number, number, number, number, Print | Finish][] = [
    [-1, 0.49, -23, 12, 0.5, F.ochre],
    [-0.62, 0.57, -20, -9, 0.42, 'lattice'],
    [0.33, 0.52, -22, 11, 0.46, 'lattice'],
    [0.78, 0.53, -21, -13, 0.46, 'stripe'],
  ];
  cushions.forEach(([x, z, lean, yaw, size, look], i) => {
    const cover = (): void => (typeof look === 'string' ? k.pillow(k.use('print', { ...F.plain, rough: 0.95 }), size, size, 0.17, i, F.cream, look) : k.pillow(k.use('fabric', look), size, size, 0.18, i, look));
    k.at(x, 0.45, z, yaw, () => k.tilt(0, 0, 0, lean, () => k.roll(0, size * 0.49, 0, i % 2 ? 4 : -5, cover)));
  });
  blanket(k, ...long, 0.44, 0.235);
  for (const [x, z] of [[W - 0.1, 0.1], [W - 0.1, D - 0.1], [-W + 0.1, 0.1], [-W + 0.1, L - 0.1], [split - 0.1, L - 0.1]]) {
    k.leg(F.walnut, [x * 1.015, z + (z > 0.5 ? 0.02 : -0.01)], [x, 0.12, z], 0.012, 0.024);
  }
}

const bump = (p: V3, n: V3, amount: number): V3 => [p[0] + n[0] * amount, p[1] + n[1] * amount, p[2] + n[2] * amount];

function coffeeTable(k: Kit): void {
  const r = 0.42;
  const top = k.use('solid', F.blackGlass);
  top.cylinder(0, 0, 0.415, 0.427, r - 0.003, r, 48, { top: false });
  top.disc(0, 0.427, 0, r, 48, true, 3);
  const b = k.use('solid', F.bronze);
  b.cylinder(0, 0, 0.402, 0.414, r - 0.012, r - 0.012, 48, { bottom: true });
  const ring = (radius: number, y: number) =>
    b.tube(Array.from({ length: 41 }, (_, i): V3 => [Math.cos((i / 40) * TAU) * radius, y, Math.sin((i / 40) * TAU) * radius]), 0.006, 6, false);
  ring(0.3, 0.1);
  for (let i = 0; i < 6; i++) {
    const a = ((Math.floor(i / 2) + (i % 2 ? 0.16 : -0.16)) / 3) * TAU + 0.4;
    b.tube([[Math.cos(a) * 0.36, 0.404, Math.sin(a) * 0.36], [Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3], [Math.cos(a) * 0.33, 0.004, Math.sin(a) * 0.33]], 0.0065, 6);
  }
  // Small potted plant and two books.
  k.frame.at(-0.12, 0.427, -0.1, 0, () => {
    k.loft(k.use('solid', F.terracotta), [{ y: 0, rx: 0.042 }, { y: 0.02, rx: 0.052 }, { y: 0.09, rx: 0.06 }, { y: 0.095, rx: 0.058 }], { seg: 22, rows: 2, top: false });
    k.use('solid', F.soil).disc(0, 0.085, 0, 0.056, 18);
    const rand = random(11);
    for (let i = 0; i < 26; i++) {
      const t = i / 26;
      k.leaf(i % 3 ? F.leaf : F.leafDark, mix(0.17, 0.1, t), mix(0.036, 0.028, t), i * 2.4 + rand() * 0.6, mix(0.75, 0.12, t), 0.9 + rand() * 0.6, [0, 0.08, 0]);
    }
  });
  k.at(0.14, 0.427, 0.13, 24, () => {
    book(k, 0.27, 0.2, 0.028, F.greige);
    k.at(0.008, 0.028, 0, -9, () => book(k, 0.24, 0.17, 0.02, F.clay));
    k.at(0.02, 0.048, 0.01, 30, () => vessel(k, F.brass, 0.048, 0.03, 0.45));
  });
}

/** Barrel chair in aubergine; its open side faces +z. */
function tubChair(k: Kit): void {
  const cloth = k.use('fabric', F.aubergine);
  const span = 2.28;
  const R = 0.31;
  cloth.surface(
    40,
    18,
    (u, v) => {
      const a = mix(span, -span, u);
      const end = Math.abs(a) / span;
      const thick = 0.062 * Math.sqrt(Math.max(0.0004, 1 - smooth(0.93, 1, end)));
      const y0 = 0.09;
      const y1 = mix(0.73, 0.6, smooth(0.25, 1, end)) - 0.05 * smooth(0.95, 1, end);
      const t = v * TAU;
      const half = (y1 - y0) / 2;
      const c = Math.sign(Math.cos(t)) * Math.pow(Math.abs(Math.cos(t)), 0.55);
      const s = Math.sign(Math.sin(t)) * Math.pow(Math.abs(Math.sin(t)), 0.35);
      const y = (y0 + y1) / 2 + half * s;
      const r = R + thick * c + 0.03 * ((y - y0) / 0.6);
      return [Math.sin(a) * r, y, -Math.cos(a) * r];
    },
    { uv: [3.4, 1.4] },
  );
  k.loft(cloth, [{ y: 0.09, rx: 0.27, e: 2.3 }, { y: 0.32, rx: 0.275, e: 2.3 }], { seg: 28, rows: 2, top: false });
  k.loft(cloth, [{ y: 0.32, rx: 0.262, z: 0.02, e: 2.3 }, { y: 0.335, rx: 0.285, z: 0.02, e: 2.3 }, { y: 0.41, rx: 0.288, z: 0.02, e: 2.3 }, { y: 0.44, rx: 0.262, z: 0.02, e: 2.3 }, { y: 0.45, rx: 0.2, z: 0.02, e: 2.2 }], { seg: 28, rows: 2 });
  k.loft(k.use('solid', F.black), [{ y: 0, rx: 0.24 }, { y: 0.09, rx: 0.25 }], { seg: 28, rows: 1, top: false });
}

/** Timber battens on a floating board behind the television, with light washing the wall on both sides. */
function battens(k: Kit): void {
  const w = 1.15;
  const h = CEILING.dropped;
  k.use('solid', F.blackMatt).box(-w, 0, 0.036, w, h, 0.05, { skip: FACE.nz | FACE.ny | FACE.py });
  const n = 50;
  for (let i = 0; i < n; i++) {
    const x = -w + ((i + 0.5) / n) * 2 * w;
    k.use('wood', F.batten).box(x - 0.0155, 0, 0.05, x + 0.0155, h, 0.072, { skip: FACE.nz | FACE.ny | FACE.py });
  }
  for (const x of [-w + 0.004, w - 0.018]) k.strip([x, 0.02, 0.034], [0, h - 0.04, 0], [0.014, 0, 0], 0.9, { day: 0.5 });
}

/** Low black console with two metal clasps and the television. */
function media(k: Kit): void {
  const w = 0.85;
  const s = k.use('solid', F.black);
  s.box(-w, 0.16, 0.004, w, 0.5, 0.4);
  s.box(-w - 0.012, 0.5, 0, w + 0.012, 0.522, 0.42);
  for (const [a, b] of [[-w + 0.006, -0.292], [-0.284, 0.284], [0.292, w - 0.006]]) s.box(a, 0.168, 0.4, b, 0.492, 0.417, { skip: FACE.nz });
  for (const x of [-0.288, 0.288]) {
    k.use('solid', F.steel).roundedBox(x, 0.36, 0.424, 0.062, 0.12, 0.014, 0.005, { corner: 2 });
    k.use('solid', F.black).box(x - 0.002, 0.3, 0.43, x + 0.002, 0.42, 0.4325, { skip: FACE.nz });
  }
  for (const x of [-w + 0.1, w - 0.1]) for (const z of [0.07, 0.35]) k.leg(F.black, [x * 1.03, z], [x, 0.16, z], 0.012, 0.02, false);
  // Television.
  s.box(-0.24, 0.522, 0.12, 0.24, 0.53, 0.32);
  s.box(-0.03, 0.53, 0.185, 0.03, 0.62, 0.21);
  k.use('solid', F.blackMatt).box(-0.625, 0.585, 0.185, 0.625, 1.295, 0.222);
  k.use('solid', F.blackGlass).box(-0.618, 0.595, 0.222, 0.618, 1.29, 0.2245, { skip: FACE.nz, seg: [6, 4, 1] });
  // Vase and a stack of books.
  k.frame.at(0.7, 0.522, 0.2, 0, () => {
    k.loft(k.use('solid', F.terracotta), [
      { y: 0, rx: 0.045 }, { y: 0.03, rx: 0.075 }, { y: 0.1, rx: 0.088 }, { y: 0.17, rx: 0.062 }, { y: 0.215, rx: 0.028 }, { y: 0.27, rx: 0.026 }, { y: 0.28, rx: 0.031 },
    ], { seg: 24, rows: 3 });
  });
  k.frame.at(-0.72, 0.522, 0.2, 0, () => {
    book(k, 0.18, 0.25, 0.03, F.card);
    k.at(0, 0.03, 0, 8, () => book(k, 0.165, 0.23, 0.022, F.aubergine));
    k.frame.at(0, 0.052, 0, 0, () => vessel(k, F.brass, 0.05, 0.045));
  });
}

function airConditioner(k: Kit, x: number, y: number): void {
  k.frame.at(x, y, 0, 0, () => {
    k.use('solid', { ...F.plastic, rough: 0.72 }).roundedBox(0, 0.145, 0.105, 0.92, 0.29, 0.21, 0.035, { corner: 4, mid: 4 });
    k.use('solid', F.greyPanel).box(-0.4, 0.028, 0.196, 0.4, 0.05, 0.2075, { skip: FACE.nz });
    k.use('solid', F.plastic).box(-0.4, 0.036, 0.206, 0.4, 0.04, 0.214, { skip: FACE.nz });
  });
}

function fringedRug(k: Kit): void {
  const [x0, z0, x1, z1] = [1.92, -3.3, 4.62, -0.86];
  const b = k.use('rug', { ...F.plain, rough: 1 });
  b.rect([x0, 0.01, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], { uv: [0, 0, 1, 1] });
  const edge = k.use('fabric', { ...F.cream, tint: [0.36, 0.33, 0.28] });
  edge.box(x0, 0.001, z0, x1, 0.0095, z1, { skip: FACE.py | FACE.ny });
  // Fringe on the two short ends.
  const rand = random(3);
  const count = 96;
  for (const side of [-1, 1]) {
    const x = side < 0 ? x0 : x1;
    for (let i = 0; i < count; i++) {
      const z = z0 + ((z1 - z0) * (i + 0.5)) / count;
      const l = 0.045 + rand() * 0.02;
      const drift = (rand() - 0.5) * 0.016;
      const out = side * l;
      const p: V3 = [x, 0.006, z + (side < 0 ? -0.0045 : 0.0045)];
      k.use('fabric', F.cream).rect(p, [out, -0.004, drift], [0, 0, side < 0 ? 0.009 : -0.009], { sx: 1, sy: 1 });
    }
  }
}

function dining(k: Kit): void {
  // Table: local origin in the middle, long side along z.
  k.frame.at(2.59, 0, -4.7, 0, () => {
    k.use('solid', { ...F.trim, rough: 0.28 }).roundedBox(0, 0.747, 0, 0.74, 0.026, 1.12, 0.012, { corner: 3 });
    const wood = k.use('wood', F.walnut);
    wood.box(-0.29, 0.68, -0.46, 0.29, 0.734, -0.435);
    wood.box(-0.29, 0.68, 0.435, 0.29, 0.734, 0.46);
    wood.box(-0.305, 0.68, -0.435, -0.28, 0.734, 0.435);
    wood.box(0.28, 0.68, -0.435, 0.305, 0.734, 0.435);
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.leg(F.walnut, [x * 0.325, z * 0.5], [x * 0.285, 0.72, z * 0.44], 0.013, 0.026);
    // Bowl of citrus fruit.
    k.frame.at(0.02, 0.76, 0.06, 0, () => {
      const bowl = [{ y: 0.002, rx: 0.05 }, { y: 0.012, rx: 0.075 }, { y: 0.045, rx: 0.125 }, { y: 0.075, rx: 0.15 }];
      k.loft(k.use('solid', F.charcoal), bowl, { seg: 28, rows: 3, top: false });
      k.loft(k.use('solid', F.charcoal), bowl.map((s) => ({ y: s.y + 0.004, rx: s.rx - 0.004 })), { seg: 28, rows: 3, top: false, inside: true });
      const fruit: [number, number, number, boolean][] = [[-0.055, 0.052, 0.02, true], [0.035, 0.05, -0.05, true], [0.05, 0.053, 0.045, false], [-0.02, 0.05, -0.075, false], [-0.01, 0.098, -0.005, true]];
      for (const [x, y, z, lemon] of fruit) {
        const r = 0.036;
        k.frame.at(x, y, z, x * 40, () =>
          k.loft(k.use('solid', lemon ? F.lemon : F.lime), Array.from({ length: 9 }, (_, i) => {
            const a = (i / 8) * Math.PI;
            return { y: -Math.cos(a) * r, rx: Math.max(0.002, Math.sin(a) * r * 1.15), rz: Math.max(0.002, Math.sin(a) * r) };
          }), { seg: 14, rows: 1 }),
        );
      }
    });
  });
  chair(k, 3.07, -4.97, -90);
  chair(k, 3.07, -4.43, -90);
  // Lamp over the table and two prints on the pier.
  k.frame.at(2.6, 0, -4.7, 0, () => pendant(k, CEILING.dropped, 0.78));
  k.at(2.2, 1.52, -4.99, 90, () => picture(k, 'forms', 0.52, F.walnutFrame, 0.045));
  k.at(2.2, 1.52, -4.41, 90, () => picture(k, 'lines', 0.52, F.walnutFrame, 0.045));
}

/** Upholstered dining chair facing +z. */
function chair(k: Kit, x: number, z: number, degrees: number): void {
  k.at(x, 0, z, degrees, () => {
    const b = k.use('fabric', F.beige);
    b.roundedBox(0, 0.452, 0, 0.44, 0.075, 0.43, 0.032, { corner: 3, puff: [0, 0.014, 0], skip: 0 });
    k.tilt(0, 0.44, -0.185, -10, () => {
      b.roundedBox(0, 0.22, 0, 0.42, 0.4, 0.055, 0.026, {
        corner: 3,
        mid: 6,
        puff: [0, 0, 0.006],
        warp: (p) => [p[0], p[1] - 0.03 * (p[0] / 0.21) ** 2 * smooth(-0.1, 0.2, p[1]), p[2] + 0.045 * (p[0] / 0.21) ** 2],
      });
    });
    for (const sx of [-1, 1]) {
      k.leg(F.walnut, [sx * 0.205, 0.2], [sx * 0.165, 0.43, 0.16], 0.01, 0.018);
      k.leg(F.walnut, [sx * 0.2, -0.23], [sx * 0.165, 0.43, -0.17], 0.01, 0.018);
    }
  });
}

/** Zebra blind on the side window: opaque bands with sheer gaps, half lowered. */
function blind(k: Kit): void {
  k.at(5.592, 0, -1.6, -90, () => {
    const w = 1.23;
    k.use('solid', hung(F.plastic)).roundedBox(0, 2.32, 0.045, 2 * w + 0.04, 0.1, 0.085, 0.012, { corner: 2 });
    const cloth = k.use('fabric', hung(F.blindTaupe));
    for (let i = 0; i < 9; i++) {
      const y = 2.262 - i * 0.112;
      cloth.box(-w, y - 0.07, 0.04, w, y, 0.0425, { seg: [10, 1, 1] });
    }
    k.use('solid', hung(F.taupe)).box(-w, 2.262 - 9 * 0.112 + 0.02, 0.034, w, 2.262 - 9 * 0.112 + 0.042, 0.048);
    for (let i = 0; i < 9; i++) k.use('glass', hung(F.taupe)).rect([-w, 2.262 - i * 0.112 - 0.112, 0.041], [2 * w, 0, 0], [0, 0.042, 0]);
  });
}

/** Outdoor sofa and slatted table on the loggia. */
function loggia(k: Kit): void {
  k.at(0.06, 0, 1.35, 90, () => {
    const w = 1.11;
    const d = 0.78;
    const f = k.use('solid', F.black);
    for (const x of [-w, w - 0.035]) {
      f.box(x, 0, 0.02, x + 0.035, 0.62, 0.055);
      f.box(x, 0, d - 0.055, x + 0.035, 0.56, d - 0.02);
      f.box(x, 0.56, 0.02, x + 0.035, 0.595, d - 0.02);
      f.box(x, 0.2, 0.055, x + 0.035, 0.235, d - 0.055);
    }
    f.box(-w + 0.035, 0.2, 0.02, w - 0.035, 0.235, 0.055);
    f.box(-w + 0.035, 0.2, d - 0.055, w - 0.035, 0.235, d - 0.02);
    f.box(-w + 0.035, 0.62 - 0.035, 0.02, w - 0.035, 0.62, 0.055);
    for (let i = 1; i < 12; i++) f.box(-w + (2 * w * i) / 12 - 0.02, 0.215, 0.055, -w + (2 * w * i) / 12 + 0.02, 0.23, d - 0.055);
    const c = k.use('fabric', F.cream);
    for (const x of [-0.535, 0.535]) {
      c.roundedBox(x, 0.315, d / 2 + 0.03, 1.05, 0.155, d - 0.08, 0.045, { corner: 3, mid: 4, puff: [0.004, 0.018, 0.006] });
      k.tilt(x, 0.39, 0.17, -11, () =>
        k.use('fabric', F.cream).roundedBox(0, 0.2, 0, 1.03, 0.42, 0.16, 0.06, { corner: 4, mid: 5, puff: [0.005, 0.01, 0.03], warp: (p, n) => bump(p, n, 0.006 * noise(p[0] * 4 + x * 8, p[1] * 6, 2)) }),
      );
    }
    for (const [x, yaw] of [[-0.82, 12], [0.8, -14]]) {
      k.at(x, 0.395, 0.36, yaw, () => k.tilt(0, 0, 0, -20, () => k.frame.at(0, 0.21, 0, 0, () => k.pillow(k.use('fabric', F.cushionGrey), 0.44, 0.44, 0.15, x))));
    }
  });
  k.frame.at(1.45, 0, 1.4, 0, () => {
    const f = k.use('solid', F.black);
    const [w, d] = [0.3, 0.5];
    for (const x of [-w, w - 0.03]) for (const z of [-d, d - 0.03]) f.box(x, 0, z, x + 0.03, 0.36, z + 0.03);
    f.box(-w, 0.33, -d + 0.03, -w + 0.03, 0.36, d - 0.03);
    f.box(w - 0.03, 0.33, -d + 0.03, w, 0.36, d - 0.03);
    f.box(-w + 0.03, 0.33, -d, w - 0.03, 0.36, -d + 0.03);
    f.box(-w + 0.03, 0.33, d - 0.03, w - 0.03, 0.36, d);
    const t = k.use('wood', F.teak);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const z = -d + (2 * d * i) / n;
      t.box(-w - 0.004, 0.36, z + 0.004, w + 0.004, 0.382, z + (2 * d) / n - 0.004);
    }
    // Tray with two cups and a small carafe.
    k.at(0.02, 0.382, 0.08, 8, () => {
      const tray = k.use('wood', F.walnut);
      tray.box(-0.15, 0, -0.21, 0.15, 0.008, 0.21);
      for (const x of [-0.15, 0.142]) tray.box(x, 0.008, -0.21, x + 0.008, 0.026, 0.21);
      for (const z of [-0.21, 0.202]) tray.box(-0.142, 0.008, z, 0.142, 0.026, z + 0.008);
      for (const [x, z] of [[-0.06, 0.1], [0.06, 0.04]]) k.frame.at(x, 0.008, z, 0, () => vessel(k, F.ceramic, 0.038, 0.07));
      k.frame.at(0, 0.008, -0.1, 0, () => vessel(k, F.charcoal, 0.05, 0.16, 0.9));
    });
  });
  // Tall leaves in a stone pot between the glazing and the column. They lean into the loggia, never towards the glass.
  k.frame.at(5.41, 0, 0.62, 0, () => {
    k.loft(k.use('solid', F.charcoal), [{ y: 0, rx: 0.13, e: 4 }, { y: 0.02, rx: 0.14, e: 4 }, { y: 0.4, rx: 0.17, e: 4 }, { y: 0.405, rx: 0.165, e: 4 }], { seg: 28, rows: 2, top: false });
    k.use('solid', F.soil).disc(0, 0.37, 0, 0.155, 20);
    const rand = random(29);
    for (let i = 0; i < 17; i++) {
      const t = i / 16;
      const yaw = i * 2.4 + rand() * 0.5;
      const length = mix(0.62, 1.05, 1 - Math.abs(t - 0.6)) * (0.85 + rand() * 0.25);
      const free = mix(0.28, 1, smooth(0, 0.9, -Math.cos(yaw)));
      k.leaf(i % 4 === 0 ? F.leaf : F.leafDark, length, 0.11 + rand() * 0.05, yaw, mix(0.45, 0.06, t) * free, (0.35 + rand() * 0.45) * free, [Math.cos(yaw) * 0.04, 0.36, Math.sin(yaw) * 0.04]);
    }
  });
}

export function living(k: Kit): void {
  k.at(5.05, 0, -2.1, -90, () => sofa(k));
  k.frame.at(3.14, 0.008, -1.72, 0, () => coffeeTable(k));
  k.at(1.2, 0, -0.84, 138, () => tubChair(k));
  k.at(0.002, 0, -2.15, 90, () => battens(k));
  k.at(0.076, 0, -2.15, 90, () => media(k));
  k.at(0.002, 0, -3.86, 90, () => airConditioner(k, 0, 2.05));
  fringedRug(k);
  dining(k);
  blind(k);
  loggia(k);
  k.frame.at(0.42, 0, -0.7, 0, () => floorLamp(k));
  k.frame.at(0.36, 0, -3.7, 0, () => fig(k, 1.72, 5));
  k.at(5.594, 1.5, -3.22, -90, () => picture(k, 'palm', 0.5, F.walnutFrame, 0.045));
  // Curtains drawn back to both ends of the glazing, on a rail below the ceiling.
  k.at(2.78, 0, -0.256, 180, () => {
    k.use('solid', hung(F.black)).box(-2.76, CEILING.dropped - 0.014, 0.055, 2.74, CEILING.dropped, 0.085, { skip: FACE.py });
    drape(k, -2.76, -2.26, CEILING.dropped - 0.016, 2);
    drape(k, 2.3, 2.74, CEILING.dropped - 0.016, 7);
  });
  k.frame.at(4.75, 0, 2.4, 0, () => olive(k, 1.72, 9));
  k.at(4.34, 0, 2.43, 12, () => lantern(k, 0.16, 0.34));
  k.at(4.16, 0, 2.36, -20, () => lantern(k, 0.13, 0.24));
}
