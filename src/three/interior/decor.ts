import { FACE, random, type V3 } from '../geometry/MeshBuilder.ts';
import { F, mix, noise, PRINT, printWindow, type Finish, type Kit, type Print } from './kit.ts';

// Small things that make rooms look lived in: pictures, lamps, plants, books and crockery.
// Each one stands on its local origin or hangs on the wall behind it, facing +z.

const TAU = Math.PI * 2;

/** Framed print; the local origin is the middle of the picture on the wall. */
export function picture(k: Kit, print: Print, height: number, frame: Finish = F.blackMatt, mount = 0.05): void {
  const [, , pw, ph] = PRINT[print];
  const h = height / 2;
  const w = (h * pw) / ph;
  const [W, H] = [w + mount, h + mount];
  const t = 0.013;
  const d = 0.03;
  const f = k.use('solid', frame);
  f.box(-W - t, -H - t, 0, W + t, -H, d, { skip: FACE.nz });
  f.box(-W - t, H, 0, W + t, H + t, d, { skip: FACE.nz });
  f.box(-W - t, -H, 0, -W, H, d, { skip: FACE.nz | FACE.ny | FACE.py });
  f.box(W, -H, 0, W + t, H, d, { skip: FACE.nz | FACE.ny | FACE.py });
  if (mount > 0) k.use('solid', F.card).rect([-W, -H, 0.014], [2 * W, 0, 0], [0, 2 * H, 0]);
  const [u, v, su, sv] = printWindow(print);
  k.use('print', { ...F.plain, rough: 0.55 }).rect([-w, -h, 0.0155], [2 * w, 0, 0], [0, 2 * h, 0], { uv: [u, v, u + su, v + sv] });
}

/** Opal glass globe that glows, with the light it gives. */
function globe(k: Kit, x: number, y: number, z: number, r: number, power: number, day: number): void {
  const rings = Array.from({ length: 11 }, (_, i) => {
    const a = (i / 10) * Math.PI;
    return { y: y - Math.cos(a) * r, rx: Math.max(0.001, Math.sin(a) * r), x, z };
  });
  k.loft(k.use('glow', F.warm).set('aFinish', day, 0.5), rings, { seg: 24, rows: 1, top: false, bottom: false });
  k.lamps.push({ kind: 'globe', at: k.place([x, y, z]), radius: r, day, color: F.warm.tint, power });
}

/** Brass bar with two globes, hanging from a ceiling at `top` along the local z axis. */
export function pendant(k: Kit, top: number, length: number): void {
  const b = k.use('solid', F.brass);
  const y = top - 0.46;
  b.cylinder(0, 0, top - 0.022, top, 0.055, 0.055, 28, { bottom: true, top: false });
  b.tube([[0, top - 0.02, 0], [0, y, 0]], 0.0055, 8);
  b.tube([[0, y, -length / 2], [0, y, length / 2]], 0.008, 10);
  for (const s of [-1, 0, 1]) {
    const z = (s * length) / 2;
    k.use('solid', F.brass).cylinder(0, z, y - 0.055, y, 0.021, 0.012, 20, { bottom: true });
    globe(k, 0, y - 0.12, z, 0.074, 0.3, 0.42);
  }
}

/** Standing lamp with a linen shade. */
export function floorLamp(k: Kit): void {
  const b = k.use('solid', F.blackMatt);
  b.cylinder(0, 0, 0, 0.016, 0.145, 0.14, 40);
  k.use('solid', F.brass).tube([[0, 0.016, 0], [0, 1.44, 0]], 0.0085, 10);
  shade(k, 1.33, 1.63, 0.2, 0.155, 1, 0.5);
}

/** Drum of cloth around a bulb. */
export function shade(k: Kit, y0: number, y1: number, r0: number, r1: number, power: number, day: number): void {
  k.loft(k.use('glow', F.warm).set('aFinish', day, 0.5), [{ y: y0, rx: r0 }, { y: y1, rx: r1 }], { seg: 36, rows: 4, bottom: false, top: false });
  const rim = k.use('solid', F.cream);
  for (const [y, r] of [[y0, r0], [y1, r1]]) rim.tube(Array.from({ length: 37 }, (_, i): V3 => [Math.cos((i / 36) * TAU) * r, y, Math.sin((i / 36) * TAU) * r]), 0.0028, 5, false);
  k.lamps.push({ kind: 'globe', at: k.place([0, (y0 + y1) / 2, 0]), radius: (r0 + r1) * 0.46, day, color: F.warm.tint, power });
}

/** Round pot with soil. Returns the height of the soil. */
function pot(k: Kit, r: number, h: number, look: Finish): number {
  k.loft(k.use('solid', look), [{ y: 0, rx: r * 0.78 }, { y: 0.015, rx: r * 0.82 }, { y: h * 0.7, rx: r }, { y: h, rx: r }, { y: h, rx: r * 0.92 }, { y: h - 0.05, rx: r * 0.9 }], { seg: 30, rows: 2, top: false, bottom: false });
  k.use('solid', F.soil).disc(0, h - 0.05, 0, r * 0.9, 24);
  return h - 0.05;
}

/** Fiddle-leaf fig: a few bare stems and broad leaves. */
export function fig(k: Kit, height: number, seed: number): void {
  const rand = random(seed);
  const y0 = pot(k, 0.17, 0.34, F.terracotta);
  const stems: [number, number, number][] = [[0.04, 0.03, 1], [-0.1, 0.07, 0.8], [0.07, -0.11, 0.68]];
  let turn = 0;
  for (const [dx, dz, share] of stems) {
    const top = y0 + (height - y0 - 0.16) * share;
    const at = (t: number): V3 => [dx * t * 1.6 * t, mix(y0, top, t), dz * t * 1.6 * t];
    k.use('solid', F.soil).tube([at(0), at(0.35), at(0.7), at(1)], 0.0085, 7);
    const count = Math.round(15 * share);
    for (let i = 0; i < count; i++) {
      const t = i / (count - 1);
      const size = mix(0.25, 0.17, t) * (0.85 + rand() * 0.3);
      turn += 2.4 + rand() * 0.5;
      k.leaf(rand() < 0.35 ? F.leaf : F.leafDark, size, size * 0.66, turn, mix(1.15, 0.25, t), 0.7 + rand() * 0.5, at(mix(0.42, 1, t)));
    }
  }
}

/** Olive tree in a square planter for the open air. */
export function olive(k: Kit, height: number, seed: number): void {
  const rand = random(seed);
  k.loft(k.use('solid', F.charcoal), [{ y: 0, rx: 0.17, e: 7 }, { y: 0.44, rx: 0.2, e: 7 }, { y: 0.44, rx: 0.185, e: 7 }, { y: 0.4, rx: 0.183, e: 7 }], { seg: 32, rows: 1, top: false, bottom: false });
  k.use('solid', F.soil).disc(0, 0.4, 0, 0.19, 20);
  const bark = k.use('solid', { ...F.taupe, rough: 0.9 });
  bark.tube([[0, 0.38, 0], [0.02, 0.7, 0.015], [-0.01, 0.98, 0.02], [0.02, 1.2, 0]], 0.021, 9);
  const tips: V3[] = [];
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4 + rand();
    const r = 0.14 + rand() * 0.24;
    const tip: V3 = [Math.cos(a) * r, mix(1.22, height, rand()), Math.sin(a) * r];
    k.use('solid', { ...F.taupe, rough: 0.9 }).tube([[0.005, 1.02 + (i % 4) * 0.05, 0.01], [tip[0] * 0.5, mix(1.1, tip[1], 0.55), tip[2] * 0.5], tip], 0.0055, 5);
    tips.push(tip);
  }
  for (const [x, y, z] of tips) {
    for (let i = 0; i < 26; i++) {
      const s = rand();
      const look = rand() < 0.5 ? { ...F.leaf, tint: [0.33, 0.39, 0.25] as V3 } : { ...F.leafDark, tint: [0.19, 0.25, 0.14] as V3 };
      k.leaf(look, 0.075 + rand() * 0.04, 0.021, rand() * TAU, 0.3 + rand() * 1.5, 0.3, [x * mix(0.62, 1, s) + (rand() - 0.5) * 0.05, mix(y - 0.17, y, s), z * mix(0.62, 1, s) + (rand() - 0.5) * 0.05]);
    }
  }
}

/** Lying book: cover, back and the block of pages between them. */
export function book(k: Kit, w: number, d: number, h: number, look: Finish): void {
  const [x, z] = [w / 2, d / 2];
  const c = k.use('solid', { ...look, rough: 0.55 });
  c.box(-x, 0, -z, x, 0.003, z);
  c.box(-x, h - 0.003, -z, x, h, z);
  c.box(-x, 0.003, -z, -x + 0.004, h - 0.003, z);
  k.use('solid', F.card).box(-x + 0.004, 0.003, -z + 0.004, x - 0.005, h - 0.003, z - 0.004, { skip: FACE.py | FACE.ny });
}

/** Thin-walled round vessel, open at the top. */
export function vessel(k: Kit, look: Finish, r: number, h: number, foot = 0.7): void {
  const wall = Math.min(0.004, r * 0.12);
  const at = (t: number) => r * mix(foot, 1, Math.sin((t * Math.PI) / 2));
  const outer = [0, 0.15, 0.45, 1].map((t) => ({ y: t * h, rx: at(t) }));
  k.loft(k.use('solid', look), outer, { seg: 24, rows: 1, top: false });
  k.loft(k.use('solid', look), outer.map((s) => ({ y: Math.max(wall, s.y), rx: s.rx - wall })), { seg: 24, rows: 1, top: false, inside: true });
  k.use('solid', look).tube(Array.from({ length: 25 }, (_, i): V3 => [Math.cos((i / 24) * TAU) * (r - wall / 2), h, Math.sin((i / 24) * TAU) * (r - wall / 2)]), wall * 0.55, 5, false);
}

/** Bottle with a pump or a stopper. */
export function bottle(k: Kit, look: Finish, r: number, h: number, cap: Finish = F.black): void {
  k.loft(k.use('solid', look), [{ y: 0, rx: r * 0.94 }, { y: 0.006, rx: r }, { y: h * 0.74, rx: r }, { y: h * 0.83, rx: r * 0.4 }, { y: h * 0.9, rx: r * 0.36 }], { seg: 22, rows: 2 });
  k.use('solid', cap).cylinder(0, 0, h * 0.89, h, r * 0.42, r * 0.38, 16);
}

/** Lantern with a candle that glows after dark. */
export function lantern(k: Kit, w: number, h: number): void {
  const f = k.use('solid', F.black);
  const s = w / 2;
  const t = 0.012;
  f.box(-s, 0, -s, s, 0.014, s);
  f.box(-s, h - 0.014, -s, s, h, s);
  for (const x of [-s, s - t]) for (const z of [-s, s - t]) f.box(x, 0.014, z, x + t, h - 0.014, z + t, { skip: FACE.py | FACE.ny });
  f.tube(Array.from({ length: 13 }, (_, i): V3 => [Math.cos((i / 12) * Math.PI) * s * 0.7, h + Math.sin((i / 12) * Math.PI) * s * 0.9, 0]), 0.004, 6);
  k.use('solid', F.cream).cylinder(0, 0, 0.014, h * 0.42, 0.034, 0.034, 20);
  const y = h * 0.42 + 0.024;
  k.loft(k.use('glow', F.warm).set('aFinish', 0.35, 0), [{ y: y - 0.02, rx: 0.003 }, { y: y - 0.008, rx: 0.0075 }, { y: y + 0.02, rx: 0.0015 }], { seg: 10, rows: 2, top: false, bottom: false });
  k.lamps.push({ kind: 'globe', at: k.place([0, y, 0]), radius: 0.02, day: 0.1, color: F.warm.tint, power: 1.6 });
}

/** Curtain gathered to one side. Local x runs along the window, +z into the room. */
export function drape(k: Kit, x0: number, x1: number, height: number, seed: number): void {
  const folds = Math.round((x1 - x0) / 0.075);
  const sheet =
    (side: number) =>
    (u: number, v: number): V3 => {
      const swing = Math.sin(u * folds * TAU + Math.sin(u * 7 + seed) * 0.8);
      const depth = mix(0.028, 0.042, v) * swing + 0.008 * noise(u * 6, v * 2, seed);
      const drift = 0.02 * (1 - v) * noise(u * 3, 1, seed);
      return [mix(x0, x1, u) + drift, 0.015 + (height - 0.015) * v, 0.07 + depth + side * 0.002];
    };
  const b = k.use('fabric', F.drape);
  const uv = [(x1 - x0) * 3, height * 1.8] as const;
  b.surface(folds * 8, 10, sheet(1), { uv });
  b.surface(folds * 8, 10, sheet(-1), { uv, flip: true });
  // Rings on the rail, one for every second fold.
  for (let i = 0; i <= folds; i += 2) k.use('solid', F.black).box(mix(x0, x1, i / folds) - 0.004, height - 0.004, 0.06, mix(x0, x1, i / folds) + 0.004, height + 0.006, 0.08);
}

/** Rug on the floor. `sheet` picks the painted one or the net from the sheet of prints. */
export function rug(k: Kit, sheet: 'rug' | 'net', x0: number, z0: number, x1: number, z1: number, along: 'x' | 'z' = 'x'): void {
  const y = 0.01;
  const [u, v, su, sv] = sheet === 'net' ? printWindow('net') : [0, 0, 1, 1];
  const b = sheet === 'net' ? k.use('print', { ...F.plain, rough: 1 }) : k.use('rug', { ...F.plain, rough: 1 });
  const uv = [u, v, u + su, v + sv] as const;
  if (along === 'x') b.rect([x0, y, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], { uv });
  else b.rect([x1, y, z1], [0, 0, z0 - z1], [x0 - x1, 0, 0], { uv });
  k.use('fabric', { ...F.cream, tint: [0.36, 0.33, 0.28] }).box(x0, 0.001, z0, x1, y - 0.0005, z1, { skip: FACE.py | FACE.ny });
}

/** Cloth laid over a line of points, `width` wide along the local z axis; a fringe hangs from the first one. */
export function draped(k: Kit, look: Finish, path: readonly (readonly [number, number])[], width: number, ripple: number, fringe = 0): void {
  const lengths = path.map((p, i) => (i ? Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]) : 0));
  const total = lengths.reduce((a, b) => a + b, 0);
  const along = (t: number): [number, number] => {
    let left = t * total;
    for (let i = 1; i < path.length; i++) {
      if (left <= lengths[i] || i === path.length - 1) {
        const s = Math.min(1, left / lengths[i]);
        return [mix(path[i - 1][0], path[i][0], s), mix(path[i - 1][1], path[i][1], s)];
      }
      left -= lengths[i];
    }
    return [...path[0]] as [number, number];
  };
  // Averages a short stretch of the line, so the cloth bends softly over edges.
  const soft = (t: number): [number, number] => {
    const e = 0.035 / total;
    const p = [-2, -1, 0, 1, 2].map((i) => along(Math.min(1, Math.max(0, t + i * e))));
    return [p.reduce((a, q) => a + q[0], 0) / 5, p.reduce((a, q) => a + q[1], 0) / 5];
  };
  const point = (u: number, v: number): V3 => {
    const [x, y] = soft(u);
    const fold = Math.sin(v * 23 + u * 2) * 0.5 + Math.sin(v * 41 + 1.7) * 0.3;
    return [x, y + ripple * (0.6 + fold), (v - 0.5) * width + Math.sin(u * 5) * 0.012];
  };
  const columns = Math.max(12, Math.round(total / 0.035));
  k.use('fabric', look).surface(columns, 22, (u, v) => point(u, 1 - v), { uv: [total / 0.55, width / 0.55] });
  if (!fringe) return;
  const rand = random(37);
  for (let i = 0; i < 46; i++) {
    const [x, y, z] = point(0, (i + 0.5) / 46);
    k.use('fabric', look).tube([[x, y, z], [x + (rand() - 0.5) * 0.008, y - fringe * (0.85 + rand() * 0.3), z + (rand() - 0.5) * 0.008]], 0.0019, 4, false);
  }
}
