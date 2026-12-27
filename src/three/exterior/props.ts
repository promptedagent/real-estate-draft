import { Color, Matrix4 } from 'three';
import { FACE, type MeshBuilder } from '../geometry/MeshBuilder.ts';

// Furniture and small things used outdoors, on balconies and in the gym. Each one stands
// on y = 0 around the origin and faces +z.

/** Colour, roughness, metalness. */
export const PAINT = {
  render: ['#ece9e3', 0.93, 0],
  charcoal: ['#34363b', 0.5, 0.3],
  black: ['#17181a', 0.55, 0.2],
  kerbDark: ['#1d1e21', 0.85, 0],
  kerbLight: ['#e4e2dc', 0.85, 0],
  silver: ['#d5d6d8', 0.26, 1],
  steel: ['#9da0a3', 0.32, 0.85],
  bronze: ['#a9804c', 0.35, 0.8],
  soil: ['#3b2f26', 1, 0],
  mulch: ['#5d4634', 1, 0],
  gravel: ['#c9bda6', 1, 0],
  stone: ['#a8a196', 0.85, 0],
  sandstone: ['#cdb996', 0.92, 0],
  fieldstone: ['#a99c86', 0.95, 0],
  teak: ['#8d6a49', 0.7, 0],
  teakLight: ['#a5805a', 0.7, 0],
  linen: ['#ded8cc', 0.95, 0],
  sage: ['#8c9880', 0.95, 0],
  terracotta: ['#b0694a', 0.9, 0],
  tile: ['#7fb9bd', 0.4, 0],
  line: ['#d9d6cf', 0.9, 0],
  solar: ['#17233c', 0.18, 0.4],
  carWhite: ['#dfe0e0', 0.28, 0.1],
  carGrey: ['#5a5e63', 0.3, 0.5],
  carBlack: ['#141517', 0.25, 0.3],
  carSand: ['#b7a78c', 0.3, 0.4],
  carGlass: ['#0c0e10', 0.08, 0.2],
  tyre: ['#131314', 0.9, 0],
} as const satisfies Record<string, readonly [string, number, number]>;
export type PaintName = keyof typeof PAINT;
export type Paint = (name: PaintName) => MeshBuilder;

/** Sets the colour of what `builder` receives next. */
export const painter = (builder: MeshBuilder): Paint => (name) => {
  const [hex, roughness, metalness] = PAINT[name];
  const c = new Color(hex);
  return builder.set('aTint', c.r, c.g, c.b).set('aSurface', roughness, metalness);
};

const NO_BOTTOM = { skip: FACE.ny };

export function chair(paint: Paint, cloth: PaintName = 'linen', frame: PaintName = 'charcoal'): void {
  const f = paint(frame);
  for (const x of [-0.27, 0.24]) {
    f.box(x, 0, 0.2, x + 0.03, 0.64, 0.23, NO_BOTTOM);
    f.box(x, 0, -0.25, x + 0.03, 0.84, -0.22, NO_BOTTOM);
    f.box(x, 0.61, -0.22, x + 0.03, 0.64, 0.2);
  }
  const c = paint(cloth);
  c.box(-0.24, 0.36, -0.22, 0.24, 0.45, 0.24);
  c.box(-0.24, 0.45, -0.24, 0.24, 0.84, -0.17);
}

export function table(paint: Paint, r = 0.32, h = 0.72, top: PaintName = 'teak'): void {
  paint(top).cylinder(0, 0, h - 0.03, h, r, r, 16, { bottom: true });
  const f = paint('charcoal');
  f.cylinder(0, 0, 0.02, h - 0.03, 0.03, 0.03, 8, { top: false });
  f.cylinder(0, 0, 0, 0.02, r * 0.62, r * 0.62, 14);
}

export function lounger(paint: Paint, cloth: PaintName = 'linen'): void {
  const wood = paint('teak');
  wood.box(-0.33, 0.24, -0.95, 0.33, 0.3, 0.95);
  for (const x of [-0.29, 0.23]) for (const z of [-0.85, 0.75]) wood.box(x, 0, z, x + 0.06, 0.24, z + 0.06, { skip: FACE.ny | FACE.py });
  const c = paint(cloth);
  c.box(-0.3, 0.3, -0.35, 0.3, 0.39, 0.92);
  c.frame.with(new Matrix4().makeRotationX(0.75).setPosition(0, 0.34, -0.36), () => c.box(-0.3, -0.04, -0.72, 0.3, 0.05, 0));
  // Rolled towel at the foot end.
  const towel = paint('render');
  towel.frame.with(new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.2, 0.45, 0.72), () => towel.cylinder(0, 0, 0, 0.4, 0.06, 0.06, 10, { bottom: true }));
}

export function parasol(paint: Paint, cloth: PaintName = 'linen', r = 1.55): void {
  paint('teak').cylinder(0, 0, 0, 2.62, 0.03, 0.03, 8);
  paint('stone').cylinder(0, 0, 0, 0.09, 0.3, 0.3, 16);
  const c = paint(cloth);
  c.cylinder(0, 0, 2.28, 2.72, r, 0.04, 8, { top: false });
  c.cylinder(0, 0, 2.14, 2.28, r, r, 8, { top: false });
  c.disc(0, 2.28, 0, r, 8, false);
}

export function sofa(paint: Paint, w: number, cloth: PaintName = 'linen'): void {
  paint('charcoal').box(-w / 2, 0.06, -0.42, w / 2, 0.2, 0.42);
  const c = paint(cloth);
  const seats = Math.max(1, Math.round(w / 0.8));
  for (let i = 0; i < seats; i++) {
    const x = -w / 2 + (i * w) / seats;
    c.roundedBox(x + w / seats / 2, 0.32, 0.05, w / seats - 0.02, 0.22, 0.74, 0.05, { corner: 2 });
    c.roundedBox(x + w / seats / 2, 0.6, -0.32, w / seats - 0.02, 0.44, 0.18, 0.06, { corner: 2 });
  }
}

/** Lamp post whose head carries a luminous plate, leaning to +z or -z. */
export function lampPost(paint: Paint, light: MeshBuilder, x: number, z: number, h: number, out: 1 | -1 = 1): void {
  const b = paint('black');
  const span = (from: number, to: number): [number, number] => (out > 0 ? [z + from, z + to] : [z - to, z - from]);
  const [a0, a1] = span(-0.09, 0.62);
  const [l0, l1] = span(0.07, 0.6);
  b.box(x - 0.045, 0, z - 0.045, x + 0.045, h + 0.12, z + 0.045, NO_BOTTOM);
  b.box(x - 0.1, h + 0.05, a0, x + 0.1, h + 0.12, a1);
  light.box(x - 0.085, h, l0, x + 0.085, h + 0.05, l1, { skip: FACE.py });
}

/** Slatted timber seat on two stone blocks. */
export function bench(paint: Paint, w = 1.9): void {
  for (const x of [-w / 2 + 0.22, w / 2 - 0.42]) paint('stone').box(x, 0, -0.22, x + 0.2, 0.38, 0.22, NO_BOTTOM);
  const wood = paint('teakLight');
  for (let i = 0; i < 5; i++) wood.box(-w / 2, 0.38, -0.25 + i * 0.102, w / 2, 0.43, -0.25 + i * 0.102 + 0.086, NO_BOTTOM);
}

/** Straight-sided container with soil inside. */
export function trough(paint: Paint, w: number, d: number, h: number, colour: PaintName): void {
  const t = 0.05;
  const b = paint(colour);
  b.box(-w / 2, 0, d / 2 - t, w / 2, h, d / 2, NO_BOTTOM);
  b.box(-w / 2, 0, -d / 2, w / 2, h, -d / 2 + t, NO_BOTTOM);
  b.box(-w / 2, 0, -d / 2 + t, -w / 2 + t, h, d / 2 - t, { skip: FACE.ny | FACE.pz | FACE.nz });
  b.box(w / 2 - t, 0, -d / 2 + t, w / 2, h, d / 2 - t, { skip: FACE.ny | FACE.pz | FACE.nz });
  paint('soil').rect([-w / 2 + t, h - 0.05, d / 2 - t], [w - 2 * t, 0, 0], [0, 0, -d + 2 * t]);
}

/** Round pot, wider at the top. */
export function pot(paint: Paint, r: number, h: number, colour: PaintName): void {
  const b = paint(colour);
  b.cylinder(0, 0, 0, h, r * 0.72, r, 16, { top: false });
  b.cylinder(0, 0, h - 0.05, h, r * 1.05, r * 1.05, 16);
  paint('soil').disc(0, h + 0.004, 0, r * 0.9, 14);
}

export function solarPanel(paint: Paint): void {
  const b = paint('solar');
  const tilt = new Matrix4().makeRotationX(-Math.PI / 2 + 1.12).setPosition(0, 0.52, 0);
  b.frame.with(tilt, () => {
    b.box(-0.49, -0.95, -0.02, 0.49, 0.95, 0.02);
    const s = paint('steel');
    for (const x of [-0.5, 0.48]) s.box(x, -0.96, -0.025, x + 0.02, 0.96, 0.026);
    for (const y of [-0.96, -0.32, 0.32, 0.94]) s.box(-0.5, y, 0.018, 0.5, y + 0.02, 0.026, { skip: FACE.nz });
  });
  const f = paint('steel');
  for (const x of [-0.4, 0.37]) f.box(x, 0, -0.42, x + 0.03, 0.9, -0.39, NO_BOTTOM);
}

export function car(paint: Paint, colour: PaintName): void {
  // Profile drawn along x, extruded across the width.
  const body = paint(colour);
  body.prism([[-2.15, 0.3], [2.12, 0.3], [2.18, 0.62], [2.02, 0.82], [1.0, 0.95], [-1.9, 0.98], [-2.14, 0.86]], -0.88, 0.88, { back: true });
  body.prism([[0.98, 0.94], [0.2, 1.42], [-1.05, 1.46], [-1.86, 0.98]], -0.72, 0.72, { back: true });
  const glass = paint('carGlass');
  glass.prism([[0.82, 0.98], [0.16, 1.37], [-1.0, 1.4], [-1.62, 1.0]], -0.735, 0.735, { back: true, sides: false });
  glass.rect([1.0, 0.96, 0.64], [0, 0, -1.28], [-0.76, 0.45, 0]);
  const tyre = paint('tyre');
  for (const x of [-1.38, 1.36]) {
    for (const z of [-0.9, 0.72]) {
      tyre.frame.with(new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, 0.32, z), () => tyre.cylinder(0, 0, 0, 0.18, 0.32, 0.32, 14, { bottom: true }));
    }
  }
}
