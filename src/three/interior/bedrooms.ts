import { FACE, random, type V3 } from '../geometry/MeshBuilder.ts';
import { F, mix, noise, smooth, type Finish, type Kit } from './kit.ts';
import { mirrorWardrobe } from './kitchen.ts';
import { CEILING } from './shell.ts';

const grow = (p: V3, n: V3, amount: number): V3 => [p[0] + n[0] * amount, p[1] + n[1] * amount, p[2] + n[2] * amount];

/** Soft creases on top of the bed, hanging folds on its sides. */
const crease =
  (seed: number, amount: number) =>
  (p: V3, n: V3): V3 => {
    const top = smooth(0.2, 0.9, n[1]);
    const long = noise(p[0] * 2.1 + seed, p[2] * 5.5 + p[0] * 1.8, seed);
    const fine = noise(p[0] * 7 + seed, p[1] * 5, p[2] * 6);
    const drop = (1 - top) * noise((p[0] + p[2]) * 9 + seed, 0, seed) * 1.3;
    return grow(p, n, amount * (0.75 * long + 0.35 * fine + drop));
  };

/** Bed with clean linen. Local origin on the wall behind the head, the foot points to +z. */
function bed(k: Kit, w: number, length: number, base: Finish, cover: Finish): void {
  const start = 0.11;
  const middle = start + length / 2;
  k.use('fabric', base).roundedBox(0, 0.205, middle, 2 * w, 0.21, length, 0.03, { corner: 3 });
  for (const x of [-w + 0.09, w - 0.09]) for (const z of [start + 0.12, start + length - 0.1]) k.leg(F.oak, [x, z], [x, 0.11, z], 0.018, 0.026);
  k.use('fabric', F.bedding).roundedBox(0, 0.42, middle + 0.005, 2 * w - 0.03, 0.23, length - 0.03, 0.06, { corner: 4, mid: 8, puff: [0, 0.008, 0] });

  // Duvet, turned back below the pillows, and a throw across the foot.
  const from = start + 0.62;
  const end = start + length + 0.02;
  const cloth = k.use('fabric', F.bedding);
  cloth.roundedBox(0, 0.425, (from + end) / 2, 2 * w + 0.07, 0.31, end - from, 0.075, { corner: 5, mid: 14, puff: [0, 0.018, 0], warp: crease(1.7, 0.013), skip: FACE.ny });
  cloth.roundedBox(0, 0.592, from + 0.13, 2 * w + 0.05, 0.055, 0.34, 0.027, { corner: 4, mid: 14, puff: [0, 0.006, 0], warp: crease(5.1, 0.008) });
  k.use('fabric', cover).roundedBox(0, 0.43, end - 0.47, 2 * w + 0.096, 0.335, 0.56, 0.08, { corner: 5, mid: 12, puff: [0, 0.018, 0], warp: crease(1.7, 0.012), skip: FACE.ny });

  // Two sleeping pillows, two leaning ones and a small cushion.
  const seat = 0.545;
  for (const s of [-1, 1]) {
    k.at(s * w * 0.5, seat + 0.075, start + 0.29, s * 3, () => k.tilt(0, 0, 0, -72, () => k.pillow(k.use('fabric', F.bedding), w * 0.92, 0.48, 0.2, s)));
    k.at(s * w * 0.48, seat + 0.265, start + 0.2, s * -4, () => k.tilt(0, 0, 0, -24, () => k.pillow(k.use('fabric', cover), 0.56, 0.46, 0.17, s * 3)));
  }
  k.at(0.03, seat + 0.25, start + 0.36, 5, () => k.tilt(0, 0, 0, -30, () => k.pillow(k.use('fabric', base), 0.44, 0.32, 0.13, 4)));
}

/** Tufted headboard with an arched top. */
function archedHeadboard(k: Kit, w: number): void {
  const b = k.use('fabric', F.headGrey);
  const crown = (x: number) => 0.92 + 0.27 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x) / w, 2.6)), 0.62);
  const step = 0.17;
  // Diamond grid of buttons joined by soft seams.
  const relief = (x: number, y: number): number => {
    const a = (x + (y - 0.4)) / step;
    const c = (x - (y - 0.4)) / step;
    const da = Math.abs(a - Math.round(a));
    const dc = Math.abs(c - Math.round(c));
    return -0.012 * Math.exp(-((Math.min(da, dc) / 0.07) ** 2)) - 0.022 * Math.exp(-((Math.hypot(da, dc) / 0.17) ** 2));
  };
  b.surface(
    84,
    48,
    (u, v) => {
      const x = (u * 2 - 1) * w;
      const y = 0.1 + (crown(x) - 0.1) * v;
      const rim = Math.sqrt(Math.max(0, 1 - Math.pow(Math.abs(u * 2 - 1), 22))) * Math.sqrt(Math.max(0, 1 - Math.pow(v, 26)));
      return [x, y, 0.02 + rim * (0.085 + relief(x, y))];
    },
    { uv: [3, 2] },
  );
  // Plain edge back to the wall.
  b.surface(40, 1, (u, v) => {
    const x = (u * 2 - 1) * w;
    return [x, crown(x), mix(0.021, 0, v)];
  });
  b.box(-w, 0.1, 0, -w + 0.001, 0.93, 0.021);
  b.box(w - 0.001, 0.1, 0, w, 0.93, 0.021);
}

/** Charcoal headboard: horizontal channels with white piping. */
function channelHeadboard(k: Kit, w: number): void {
  const n = 6;
  const h = 0.175;
  for (let i = 0; i < n; i++) {
    const y = 0.12 + i * h;
    k.use('fabric', F.charcoal).roundedBox(0, y + h / 2, 0.055, 2 * w, h - 0.004, 0.1, 0.035, { corner: 4, mid: 8, puff: [0, 0, 0.012] });
    if (i > 0) k.use('fabric', F.bedding).tube([[-w + 0.01, y, 0.09], [w - 0.01, y, 0.09]], 0.0055, 7);
  }
  k.use('fabric', F.charcoal).box(-w + 0.01, 0.1, 0, w - 0.01, 0.12 + n * h - 0.02, 0.05);
}

function nightstand(k: Kit, wood: boolean): void {
  const body = () => (wood ? k.use('wood', F.oak) : k.use('solid', F.taupe));
  body().box(-0.21, 0.13, 0.01, 0.21, 0.485, 0.4);
  for (const [y0, y1] of [[0.135, 0.305], [0.31, 0.48]]) {
    body().box(-0.207, y0, 0.4, 0.207, y1, 0.415, { skip: FACE.nz });
    k.use('solid', F.black).box(-0.05, y1 - 0.02, 0.415, 0.05, y1 - 0.012, 0.428, { skip: FACE.nz });
  }
  k.use('stoneWhite', { ...F.plain, rough: 0.16 }).box(-0.217, 0.485, 0.004, 0.217, 0.507, 0.425, { skip: FACE.nz, density: 0.8 });
  for (const x of [-0.17, 0.17]) for (const z of [0.05, 0.36]) k.leg(F.black, [x * 1.08, z], [x, 0.13, z], 0.009, 0.014, false);
}

/** Bedside lamp with a linen shade that glows at night. */
function tableLamp(k: Kit, y: number, z: number): void {
  k.frame.at(0, y, z, 0, () => {
    k.loft(k.use('solid', F.terracotta), [{ y: 0, rx: 0.045 }, { y: 0.02, rx: 0.07 }, { y: 0.09, rx: 0.085 }, { y: 0.16, rx: 0.05 }, { y: 0.19, rx: 0.018 }], { seg: 24, rows: 3 });
    k.use('solid', F.bronze).cylinder(0, 0, 0.19, 0.24, 0.006, 0.006, 10, { top: false });
    k.loft(k.use('glow', F.warm).set('aFinish', 0, 0.5), [{ y: 0.225, rx: 0.13 }, { y: 0.415, rx: 0.1 }], { seg: 32, rows: 3, bottom: false, top: false });
    k.lamps.push({ kind: 'globe', at: k.place([0, 0.32, 0]), radius: 0.11, day: false, color: F.warm.tint, power: 0.8 });
  });
}

/** Curtain gathered to one side. Local x runs along the window, +z into the room. */
function drape(k: Kit, x0: number, x1: number, height: number, seed: number): void {
  const folds = Math.round((x1 - x0) / 0.075);
  const sheet =
    (side: number) =>
    (u: number, v: number): V3 => {
      const swing = Math.sin(u * folds * Math.PI * 2 + Math.sin(u * 7 + seed) * 0.8);
      const depth = mix(0.028, 0.042, v) * swing + 0.008 * noise(u * 6, v * 2, seed);
      const drift = 0.02 * (1 - v) * noise(u * 3, 1, seed);
      return [mix(x0, x1, u) + drift, 0.015 + (height - 0.015) * v, 0.07 + depth + side * 0.002];
    };
  const b = k.use('fabric', { ...F.bedding, rough: 0.9 });
  const uv = [(x1 - x0) * 3, height * 1.8] as const;
  b.surface(folds * 8, 10, sheet(1), { uv });
  b.surface(folds * 8, 10, sheet(-1), { uv, flip: true });
}

function curtains(k: Kit, width: number, height: number): void {
  const w = width / 2;
  k.use('solid', F.black).box(-w - 0.22, height, 0.045, w + 0.22, height + 0.022, 0.09);
  drape(k, -w - 0.2, -w + 0.22, height, 1);
  drape(k, w - 0.22, w + 0.2, height, 4);
}

function dresser(k: Kit): void {
  const w = 0.7;
  k.use('solid', F.taupe).box(-w, 0.17, 0.006, w, 0.78, 0.42);
  for (let row = 0; row < 3; row++) {
    for (const [a, c] of [[-w + 0.004, -0.004], [0.004, w - 0.004]]) {
      const y0 = 0.175 + row * 0.2;
      k.use('solid', F.taupe).box(a, y0, 0.42, c, y0 + 0.194, 0.436, { skip: FACE.nz });
      k.use('solid', F.black).box((a + c) / 2 - 0.07, y0 + 0.17, 0.436, (a + c) / 2 + 0.07, y0 + 0.178, 0.45, { skip: FACE.nz });
    }
  }
  k.use('stoneWhite', { ...F.plain, rough: 0.16 }).box(-w - 0.01, 0.78, 0.004, w + 0.01, 0.804, 0.445, { skip: FACE.nz, density: 0.8 });
  for (const s of [-1, 1]) {
    k.leg(F.black, [s * (w - 0.02), 0.4], [s * (w - 0.16), 0.17, 0.36], 0.01, 0.018, false);
    k.leg(F.black, [s * (w - 0.02), 0.05], [s * (w - 0.16), 0.17, 0.08], 0.01, 0.018, false);
  }
  // Vase with dry stems and a shallow bowl.
  k.frame.at(-0.45, 0.804, 0.22, 0, () => {
    k.loft(k.use('solid', F.charcoal), [{ y: 0, rx: 0.05 }, { y: 0.03, rx: 0.07 }, { y: 0.14, rx: 0.072 }, { y: 0.2, rx: 0.04 }, { y: 0.225, rx: 0.036 }], { seg: 24, rows: 3, top: false });
    const rand = random(17);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.05 + rand() * 0.11;
      const h = 0.36 + rand() * 0.16;
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      k.use('solid', F.beige).tube([[0, 0.12, 0], [x * 0.4, h * 0.7, z * 0.4], [x, h, z]], 0.0018, 5);
      const ear = [[-0.02, 0.004, 1], [0.025, 0.012, 1.05], [0.085, 0.003, 1.15]].map(([up, rx, out]) => ({ y: h + up, rx, x: x * out, z: z * out }));
      k.loft(k.use('solid', F.cream), ear, { seg: 8, rows: 2 });
    }
  });
  k.loft(k.use('solid', F.terracotta), [[0.805, 0.04], [0.82, 0.08], [0.85, 0.11]].map(([y, rx]) => ({ y, rx, x: 0.42, z: 0.24 })), { seg: 26, rows: 2 });
}

export function bedrooms(k: Kit): void {
  // Main bedroom, head against the kitchen wall.
  k.at(4.125, 0, -6.12, 180, () => {
    archedHeadboard(k, 0.9);
    bed(k, 0.81, 1.98, F.headGrey, F.throwTaupe);
  });
  k.at(3.06, 0, -6.12, 180, () => {
    nightstand(k, false);
    tableLamp(k, 0.507, 0.2);
  });
  k.at(5.195, 0, -6.12, 180, () => {
    nightstand(k, false);
    k.at(0, 0.507, 0.2, 14, () => {
      k.use('solid', F.trim).box(-0.09, 0, -0.065, 0.09, 0.02, 0.065);
      k.at(0.004, 0.02, 0, -10, () => k.use('solid', F.charcoal).box(-0.085, 0, -0.06, 0.085, 0.016, 0.06));
    });
  });
  k.at(2.2, 0, -7.335, 90, () => mirrorWardrobe(k, 2, 2.43, 0.6, CEILING.bed - 0.01, 3));
  k.at(4.6, 0, -9.72, 0, () => dresser(k));
  k.at(5.594, 0, -7.95, -90, () => curtains(k, 2.4, 2.42));

  // Second bedroom, head against the hall wall.
  k.at(2.2, 0, -12.335, 90, () => {
    channelHeadboard(k, 0.82);
    bed(k, 0.76, 1.94, F.charcoal, F.sofa);
  });
  k.at(2.2, 0, -11.27, 90, () => {
    nightstand(k, true);
    tableLamp(k, 0.507, 0.2);
  });
  k.at(5.6, 0, -11.4, -90, () => mirrorWardrobe(k, 3, 2.4, 0.6, CEILING.bed - 0.01, 3));
  k.at(3.7, 0, -13.594, 0, () => curtains(k, 2.4, 2.42));
}
