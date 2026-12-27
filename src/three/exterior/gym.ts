import { Matrix4 } from 'three';
import type { BuildingConfig } from '../../config/types.ts';
import { lettering, outline } from '../../brand/lettering.ts';
import { FACE, MeshBuilder, type V3 } from '../geometry/MeshBuilder.ts';
import { SLAB_BELOW, type Massing } from './massing.ts';
import { painter, type Paint, type PaintName } from './props.ts';

// The fitness room behind the glazed ground floor: reception, treadmills and bikes facing
// the forecourt, weights along a mirrored wall and mats on the right. Its size follows the
// facade bays named in the configuration, the equipment is invented.

export interface GymSpace {
  x0: number;
  x1: number;
  /** Behind the glazing and in front of the mirrors. */
  front: number;
  back: number;
  floor: number;
  ceiling: number;
}

/** Lines of light on the ceiling, measured from the glazing. */
const LINES = [1.9, 4.1, 6.3];

export function gymSpace(building: BuildingConfig, m: Massing): GymSpace | null {
  if (!building.gym) return null;
  const [first, last] = building.gym;
  const end = last === building.bays.length - 1;
  return { x0: m.edges[first] + 0.16, x1: m.edges[last + 1] - (end ? 0.27 : 0.16), front: -0.47, back: -7.75, floor: 0.03, ceiling: m.levels[0].y - SLAB_BELOW - 0.05 };
}

/** Depth of the light lines, their height and both ends, for the shader. */
export const gymLines = (s: GymSpace): number[] => [...LINES.map((d) => s.front - d), s.ceiling - 0.03, s.x0 + 0.6, s.x1 - 0.6];

export function buildGym(building: BuildingConfig, m: Massing): MeshBuilder {
  const b = new MeshBuilder({ attributes: { aTint: 3, aSurface: 2, aGlow: 1 } });
  const s = gymSpace(building, m);
  if (!s) return b;
  const { x0, x1, front, back, floor, ceiling } = s;
  const { frame } = b;
  const paint = painter(b);
  const glow = (value: number, fn: () => void) => {
    b.set('aGlow', value);
    fn();
    b.set('aGlow', 0);
  };
  const at = (x: number, z: number, turn: number, fn: () => void) => frame.at(x, floor, z, turn, fn);
  const plain = (hex: PaintName) => paint(hex);

  // --- Room ---
  const lounge = x0 + 5.1;
  const turf: readonly [number, number] = [x1 - 6.9, x1 - 4.9];
  const cells = (a: number, c: number) => Math.max(1, Math.round((c - a) / 0.55));
  const ground = (name: PaintName, a: number, c: number, y = floor) => plain(name).rect([a, y, front + 0.42], [c - a, 0, 0], [0, 0, back - front - 0.42], { sx: cells(a, c), sy: 14 });
  for (let x = x0; x < lounge - 0.01; x += 0.3) plain(Math.round((x - x0) / 0.3) % 3 ? 'teakLight' : 'teak').rect([x, floor, front + 0.42], [Math.min(0.292, lounge - x), 0, 0], [0, 0, back - front - 0.42], { sx: 1, sy: 14 });
  ground('charcoal', lounge, turf[0]);
  ground('sage', turf[0], turf[1]);
  ground('charcoal', turf[1], x1);
  for (let z = front - 0.9; z > back + 0.3; z -= 1) plain('render').rect([turf[0] + 0.25, floor + 0.004, z], [turf[1] - turf[0] - 0.5, 0, 0], [0, 0, -0.05]);
  plain('sandstone').rect([x0, ceiling, back], [x1 - x0, 0, 0], [0, 0, front - back], { sx: 24, sy: 10 });
  const wall = (name: PaintName, p: V3, u: V3, h: number) => plain(name).rect(p, u, [0, h, 0], { sx: Math.max(1, Math.round(Math.hypot(...u) / 0.7)), sy: 6 });
  wall('sandstone', [x0, floor, front], [0, 0, back - front], ceiling - floor);
  wall('sandstone', [x1, floor, back], [0, 0, front - back], ceiling - floor);
  // The wall behind the desk is timber, the rest is mirror between two bands of timber.
  const mirrorFrom = lounge + 0.2;
  wall('teak', [x0, floor, back], [mirrorFrom - x0, 0, 0], ceiling - floor);
  for (let x = x0 + 0.06; x < mirrorFrom - 0.05; x += 0.13) plain('teakLight').box(x, floor, back, x + 0.07, ceiling, back + 0.05, { skip: FACE.nz | FACE.ny | FACE.py });
  plain('teak').box(mirrorFrom, floor, back, x1, floor + 0.34, back + 0.06, { skip: FACE.ny | FACE.nz, seg: [14, 1, 1] });
  plain('teak').box(mirrorFrom, 2.62, back, x1, ceiling, back + 0.06, { skip: FACE.py | FACE.nz, seg: [14, 1, 1] });
  glow(0.9, () => plain('render').box(mirrorFrom, 2.56, back + 0.02, x1, 2.6, back + 0.07, { skip: FACE.nz }));
  const panes = Math.round((x1 - mirrorFrom) / 2);
  for (let i = 0; i <= panes; i++) {
    const x = mirrorFrom + ((x1 - mirrorFrom) * i) / panes;
    plain('bronze').box(x - 0.012, floor + 0.34, back, x + 0.012, 2.56, back + 0.02, { skip: FACE.nz | FACE.ny | FACE.py });
  }
  // Inner side of the piers between the windows; the mirrors show them.
  for (let bay = building.gym![0]; bay <= building.gym![1] + 1; bay++) {
    const x = m.edges[bay];
    plain('sandstone').box(Math.max(x0, x - 0.28), floor, front - 0.12, Math.min(x1, x + 0.28), ceiling, front + 0.02, { skip: FACE.ny | FACE.py | FACE.pz, seg: [1, 6, 1] });
  }
  for (const d of LINES) {
    plain('black').box(x0 + 0.55, ceiling - 0.05, front - d - 0.07, x1 - 0.55, ceiling, front - d + 0.07, { skip: FACE.py });
    glow(1, () => plain('render').rect([x0 + 0.6, ceiling - 0.052, front - d - 0.045], [x1 - x0 - 1.2, 0, 0], [0, 0, 0.09]));
  }

  // --- Reception ---
  const desk = (x0 + lounge) / 2 - 0.2;
  at(desk, back + 1.9, 0, () => {
    const w = 3.1;
    plain('teak').box(-w / 2, 0.08, -0.3, w / 2, 1.04, 0.3, { skip: FACE.ny, seg: [6, 3, 1] });
    for (let x = -w / 2 + 0.02; x < w / 2 - 0.03; x += 0.085) plain('teakLight').box(x, 0.1, 0.3, x + 0.045, 1.0, 0.325, { skip: FACE.nz });
    plain('render').box(-w / 2 - 0.06, 1.04, -0.36, w / 2 + 0.06, 1.1, 0.38, { seg: [4, 1, 1] });
    glow(0.8, () => plain('render').box(-w / 2, 1.0, 0.33, w / 2, 1.03, 0.35));
    screen(paint, glow, -0.75, 1.1, -0.05, Math.PI);
    plain('render').cylinder(0.95, 0.05, 1.1, 1.3, 0.05, 0.05, 12);
    for (let i = 0; i < 4; i++) plain('linen').box(0.35, 1.1 + i * 0.055, -0.22, 0.67, 1.15 + i * 0.055, 0.1);
  });
  // Towels and bottles behind the desk, the name above them.
  for (const y of [1.0, 1.4]) {
    plain('charcoal').box(x0 + 0.7, y, back + 0.05, x0 + 4.1, y + 0.035, back + 0.36);
    for (let i = 0; i < 12; i++) {
      const x = x0 + 0.95 + i * 0.27;
      if (y < 1.2 && i > 5) plain(i % 2 ? 'bronze' : 'sage').cylinder(x, back + 0.2, y + 0.035, y + 0.27, 0.036, 0.03, 10);
      else frame.with(new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y + 0.115, back + 0.08), () => plain(i % 4 === 3 ? 'sage' : 'render').cylinder(0, 0, 0, 0.27, 0.078, 0.078, 12, { bottom: true }));
    }
  }
  const name = lettering('FITNESS', 0.2, 0.5);
  const size = 0.36;
  glow(1.1, () =>
    frame.with(new Matrix4().makeScale(size, size, 1).setPosition(x0 + 2.4 - (name.width * size) / 2, 2.12, back + 0.06), () => {
      const sign = plain('render');
      for (const stroke of name.strokes) sign.prism(outline(stroke, 0.13), 0, 0.03);
    }),
  );
  for (const dx of [-1, 0, 1]) {
    // High enough to leave the name behind them free.
    const y = 2.58;
    plain('bronze').cylinder(desk + dx, back + 1.9, y, y + 0.2, 0.17, 0.05, 18, { top: false });
    plain('black').cylinder(desk + dx, back + 1.9, y + 0.2, ceiling, 0.008, 0.008, 6, { top: false });
    glow(1.2, () => plain('render').disc(desk + dx, y + 0.02, back + 1.9, 0.15, 16, false));
  }
  // Seats by the window.
  at(x0 + 1.5, front - 1.5, Math.PI, () => {
    b.set('aTint', 0.56, 0.5, 0.42);
    b.roundedBox(0, 0.24, 0, 1.7, 0.28, 0.78, 0.08, { corner: 2 });
    b.roundedBox(0, 0.56, -0.34, 1.7, 0.42, 0.2, 0.08, { corner: 2 });
  });
  at(x0 + 1.5, front - 2.7, 0, () => plain('teak').cylinder(0, 0, 0, 0.36, 0.34, 0.34, 20));

  // --- Cardio, facing the forecourt ---
  for (let i = 0; i < 5; i++) at(lounge + 0.95 + i * 1.28, front - 1.55, 0, () => treadmill(paint, glow));
  for (let i = 0; i < 3; i++) at(lounge + 0.95 + i * 1.02, front - 4.05, 0, () => bike(paint, glow));

  // --- Weights along the mirrors ---
  const rack = lounge + 2.2;
  at(rack, back + 0.42, 0, () => dumbbellRack(paint, 3));
  at(rack - 0.7, back + 1.9, 0, () => weightBench(paint));
  at(rack + 0.9, back + 1.9, 0, () => weightBench(paint, 0.62));
  at(rack + 3.6, back + 1.25, 0, () => powerRack(paint));
  at(rack + 3.6, back + 1.2, 0, () => weightBench(paint));

  // --- Training lane and mats ---
  at((turf[0] + turf[1]) / 2, front - 5.6, 0, () => {
    // Sled with plates.
    const f = plain('bronze');
    for (const x of [-0.34, 0.28]) f.box(x, 0, -0.5, x + 0.06, 0.07, 0.5);
    f.box(-0.34, 0.07, -0.3, 0.34, 0.12, 0.3);
    f.cylinder(0, 0, 0.12, 0.7, 0.025, 0.025, 8);
    for (let k = 0; k < 3; k++) plain('black').cylinder(0, 0, 0.12 + k * 0.06, 0.17 + k * 0.06, 0.225, 0.225, 20);
    for (const x of [-0.3, 0.26]) f.box(x, 0.07, 0.36, x + 0.035, 0.95, 0.395);
  });
  const mats = x1 - 2.45;
  (['sandstone', 'sage', 'terracotta', 'sandstone'] as const).forEach((colour, i) => {
    at(mats + (i % 2 ? 1.15 : -0.95), front - 1.75 - Math.floor(i / 2) * 2.35, 0, () => plain(colour).roundedBox(0, 0.012, 0, 0.72, 0.024, 1.86, 0.012, { corner: 1, skip: FACE.ny }));
  });
  at(mats - 0.95, front - 1.75, 0, () => sphere(plain('bronze'), 0, 0.36, 0.3, 0.33));
  at(mats + 1.55, back + 0.7, 0, () => {
    const f = plain('teak');
    for (const y of [0.3, 0.75, 1.2]) f.box(-0.8, y, -0.2, 0.8, y + 0.035, 0.2);
    for (const x of [-0.8, 0.76]) f.box(x, 0, -0.2, x + 0.04, 1.55, 0.2, { skip: FACE.ny });
    const balls: PaintName[] = ['terracotta', 'charcoal', 'sage', 'sandstone', 'charcoal'];
    balls.forEach((c, i) => sphere(plain(c), -0.6 + i * 0.3, 0.335 + 0.135, 0, 0.135));
    for (let i = 0; i < 5; i++) kettlebell(paint, -0.6 + i * 0.3, 0.785, 0, 0.1 + i * 0.008, balls[(i + 2) % 5]);
    for (let i = 0; i < 6; i++) frame.with(new Matrix4().makeRotationX(Math.PI / 2).setPosition(-0.6 + i * 0.24, 1.32, -0.19), () => plain(balls[i % 5]).cylinder(0, 0, 0, 0.38, 0.08, 0.08, 14, { bottom: true }));
  });
  // Wall bars on the right.
  for (const z of [front - 2.2, front - 3.15]) {
    const f = plain('teakLight');
    for (const dz of [-0.45, 0.41]) f.box(x1 - 0.2, floor, z + dz, x1 - 0.02, 2.5, z + dz + 0.04, { skip: FACE.ny });
    for (let k = 0; k < 14; k++) f.box(x1 - 0.17, 0.2 + k * 0.165, z - 0.41, x1 - 0.13, 0.235 + k * 0.165, z + 0.41, { skip: FACE.pz | FACE.nz });
  }
  // Boxing bag at the end of the lane.
  at(turf[1] + 0.6, back + 1.2, 0, () => {
    plain('black').cylinder(0, 0, 0.85, 1.95, 0.17, 0.17, 18, { bottom: true });
    plain('bronze').cylinder(0, 0, 1.62, 1.68, 0.174, 0.174, 18, { top: false });
    plain('steel').cylinder(0, 0, 1.95, ceiling - floor, 0.012, 0.012, 6, { top: false });
  });
  return b;
}

type Glow = (value: number, fn: () => void) => void;

function sphere(b: MeshBuilder, x: number, y: number, z: number, r: number, seg = 14): void {
  b.surface(seg, Math.round(seg * 0.6), (u, v) => {
    const a = u * Math.PI * 2;
    const p = (v - 0.5) * Math.PI;
    return [x + Math.cos(a) * Math.cos(p) * r, y + Math.sin(p) * r, z - Math.sin(a) * Math.cos(p) * r];
  });
}

function kettlebell(paint: Paint, x: number, y: number, z: number, r: number, colour: PaintName): void {
  sphere(paint(colour), x, y + r * 0.92, z, r, 12);
  paint('charcoal').tube(Array.from({ length: 9 }, (_, i): V3 => [x + Math.cos(Math.PI * (i / 8)) * r * 0.72, y + r * 1.62 + Math.sin(Math.PI * (i / 8)) * r * 0.85, z]), 0.013, 6, false);
}

function screen(paint: Paint, glow: Glow, x: number, y: number, z: number, turn: number): void {
  const { frame } = paint('charcoal');
  frame.with(new Matrix4().makeRotationY(turn).setPosition(x, y, z), () => {
    paint('charcoal').box(-0.27, 0.12, -0.015, 0.27, 0.46, 0.015);
    paint('charcoal').box(-0.03, 0, -0.03, 0.03, 0.14, 0);
    glow(0.35, () => paint('render').rect([-0.25, 0.14, 0.017], [0.5, 0, 0], [0, 0.3, 0]));
  });
}

function treadmill(paint: Paint, glow: Glow): void {
  const body = paint('charcoal');
  body.box(-0.42, 0.05, -0.98, 0.42, 0.2, 0.9, { seg: [1, 1, 3] });
  paint('black').box(-0.27, 0.2, -0.95, 0.27, 0.214, 0.6, { skip: FACE.ny });
  const rail = paint('steel');
  for (const side of [-1, 1]) rail.box(side < 0 ? -0.42 : 0.29, 0.2, -0.95, side < 0 ? -0.29 : 0.42, 0.222, 0.62, { skip: FACE.ny });
  paint('charcoal').roundedBox(0, 0.27, 0.76, 0.76, 0.22, 0.36, 0.07, { corner: 2, skip: FACE.ny });
  const post = paint('steel');
  for (const side of [-1, 1]) {
    post.tube([[side * 0.38, 0.24, 0.66], [side * 0.37, 1.22, 0.86]], 0.03, 8);
    post.tube([[side * 0.37, 1.02, 0.8], [side * 0.37, 0.98, 0.2]], 0.022, 8);
  }
  post.frame.with(new Matrix4().makeRotationX(-0.55).setPosition(0, 1.32, 0.86), () => {
    paint('black').roundedBox(0, 0, 0, 0.8, 0.36, 0.05, 0.02, { corner: 1 });
    glow(0.55, () => paint('render').rect([0.22, -0.12, -0.027], [-0.44, 0, 0], [0, 0.24, 0]));
  });
}

function bike(paint: Paint, glow: Glow): void {
  const { frame } = paint('charcoal');
  const f = paint('charcoal');
  for (const z of [-0.52, 0.46]) f.box(-0.26, 0, z, 0.26, 0.05, z + 0.07);
  f.tube([[0, 0.05, -0.48], [0, 0.42, 0.02], [0, 0.05, 0.5]], 0.035, 8);
  f.tube([[0, 0.3, -0.1], [0, 0.9, -0.24]], 0.03, 8);
  f.tube([[0, 0.3, 0.16], [0, 1.0, 0.42]], 0.03, 8);
  frame.with(new Matrix4().makeRotationZ(Math.PI / 2).setPosition(0.02, 0.36, 0.4), () => {
    paint('steel').cylinder(0, 0, 0, 0.04, 0.25, 0.25, 24, { bottom: true });
    paint('bronze').cylinder(0, 0, -0.006, 0.046, 0.16, 0.16, 20, { bottom: true });
  });
  paint('black').roundedBox(0, 0.94, -0.26, 0.2, 0.07, 0.27, 0.03, { corner: 2 });
  paint('black').tube([[-0.23, 1.06, 0.22], [-0.2, 1.06, 0.44], [0.2, 1.06, 0.44], [0.23, 1.06, 0.22]], 0.02, 8);
  frame.with(new Matrix4().makeRotationX(-0.6).setPosition(0, 1.17, 0.46), () => {
    paint('black').box(-0.13, -0.09, -0.02, 0.13, 0.09, 0.02);
    glow(0.55, () => paint('render').rect([0.11, -0.07, -0.022], [-0.22, 0, 0], [0, 0.14, 0]));
  });
}

function dumbbellRack(paint: Paint, w: number): void {
  const f = paint('charcoal');
  for (const x of [-w / 2, w / 2 - 0.06]) f.box(x, 0, -0.3, x + 0.06, 1.2, 0.02, { skip: FACE.ny });
  for (let tier = 0; tier < 3; tier++) {
    const y = 0.26 + tier * 0.38;
    const z = 0.14 - tier * 0.14;
    for (const dz of [-0.11, 0.07]) f.box(-w / 2, y, z + dz, w / 2, y + 0.04, z + dz + 0.04);
    const r = 0.092 - tier * 0.018;
    const count = 11 + tier * 2;
    for (let i = 0; i < count; i++) {
      const x = -w / 2 + ((i + 0.5) * w) / count;
      const { frame } = f;
      frame.with(new Matrix4().makeRotationX(Math.PI / 2).setPosition(x, y + 0.04 + r, z - 0.15), () => {
        for (const from of [0, 0.2]) paint('black').cylinder(0, 0, from, from + 0.1, r, r, 8, { bottom: true });
        paint('steel').cylinder(0, 0, 0.1, 0.2, 0.017, 0.017, 6, { top: false });
        paint('bronze').disc(0, 0.302, 0, r * 0.55, 8);
      });
    }
  }
}

function weightBench(paint: Paint, back = 0.12): void {
  const f = paint('steel');
  for (const z of [-0.45, 0.45]) f.box(-0.28, 0, z - 0.03, 0.28, 0.06, z + 0.03);
  f.box(-0.035, 0.06, -0.45, 0.035, 0.36, 0.45);
  paint('black').roundedBox(0, 0.42, 0.33, 0.3, 0.09, 0.42, 0.03, { corner: 1 });
  f.frame.with(new Matrix4().makeRotationX(back).setPosition(0, 0.42, 0.1), () => paint('black').roundedBox(0, 0, -0.42, 0.3, 0.09, 0.84, 0.03, { corner: 1 }));
}

function powerRack(paint: Paint): void {
  const f = paint('charcoal');
  for (const x of [-0.62, 0.55]) for (const z of [-0.6, 0.5]) f.box(x, 0, z, x + 0.07, 2.35, z + 0.07, { skip: FACE.ny });
  for (const z of [-0.6, 0.5]) f.box(-0.62, 2.28, z, 0.62, 2.35, z + 0.07);
  for (const x of [-0.62, 0.55]) for (const y of [0, 2.28, 0.72]) f.box(x, y, -0.53, x + 0.07, y + 0.06, 0.5);
  // Barbell with plates on the hooks.
  f.frame.with(new Matrix4().makeRotationZ(Math.PI / 2).setPosition(1.1, 1.18, 0.62), () => {
    paint('steel').cylinder(0, 0, 0, 2.2, 0.016, 0.016, 8, { bottom: true });
    for (const y of [0.2, 0.27, 1.88, 1.95]) paint(y === 0.2 || y === 1.95 ? 'bronze' : 'black').cylinder(0, 0, y, y + 0.055, 0.225, 0.225, 24, { bottom: true });
  });
}
