import { FACE, type V2, type V3 } from '../geometry/MeshBuilder.ts';
import { F, type Finish, type Kit } from './kit.ts';
import { DOOR_HEAD, roomAt, WALLS, WINDOW_HEAD, type Gap, type Wall } from './plan.ts';

// Walls, floors, ceilings, glazing and doors. The outer skin of the facade belongs to the
// building model, so only the inner faces and the window reveals are drawn here.

/** Heights above the finished floor of the apartment. */
export const CEILING = { top: 2.57, dropped: 2.4, bath: 2.42, bed: 2.52 } as const;
/** Raised centre of the living room ceiling. */
export const TRAY = [0.62, -3.62, 4.98, -0.87] as const;

const FLOOR_LIVING: V2[] = [
  [0, -10.86],
  [2.05, -10.86],
  [2.05, -4.2],
  [2.2, -4.2],
  [2.2, -6],
  [5.6, -6],
  [5.6, -0.25],
  [0, -0.25],
];
const FLOOR_BED1: V2[] = [
  [2.05, -9.64],
  [2.2, -9.64],
  [2.2, -9.72],
  [5.6, -9.72],
  [5.6, -6.12],
  [2.2, -6.12],
  [2.2, -8.81],
  [2.05, -8.81],
];
const FLOOR_BED2: V2[] = [
  [2.2, -13.6],
  [5.6, -13.6],
  [5.6, -9.84],
  [2.2, -9.84],
  [2.2, -9.92],
  [2.05, -9.92],
  [2.05, -10.75],
  [2.2, -10.75],
];
const FLOOR_BATH: V2[] = [
  [0, -13.6],
  [2.05, -13.6],
  [2.05, -10.97],
  [1.82, -10.97],
  [1.82, -10.86],
  [1.02, -10.86],
  [1.02, -10.97],
  [0, -10.97],
];

const box = (x0: number, z0: number, x1: number, z1: number): V2[] => [
  [x0, z0],
  [x1, z0],
  [x1, z1],
  [x0, z1],
];

/** Outline of a wall face with its openings cut out from the floor up. */
function face(from: number, to: number, gaps: readonly Gap[], height: number): V2[] {
  const points: V2[] = [[from, 0]];
  for (const gap of [...gaps].sort((a, b) => a.from - b.from)) {
    if (gap.to <= from || gap.from >= to) continue;
    points.push([gap.from, 0], [gap.from, gap.head], [gap.to, gap.head], [gap.to, 0]);
  }
  points.push([to, 0], [to, height], [from, height]);
  return points;
}

const inRoom = (x: number, z: number): boolean => roomAt(x, z) !== null;

function walls(k: Kit): void {
  const b = k.use('plaster', F.wall);
  const offset = 0.006;
  for (const wall of WALLS) {
    const [x0, z0, x1, z1] = wall.rect;
    const alongX = wall.along === 'x';
    const [from, to] = alongX ? [x0, x1] : [z0, z1];
    for (const side of [1, -1] as const) {
      const at = alongX ? (side > 0 ? z1 : z0) : side > 0 ? x1 : x0;
      let used = false;
      for (let i = 0; i <= 8; i++) {
        const s = from + ((to - from) * (i + 0.5)) / 9;
        used ||= alongX ? inRoom(s, at + side * 0.3) : inRoom(at + side * 0.3, s);
      }
      if (!used && wall.facade) continue;
      const plane = at + (wall.facade ? side * offset : 0);
      const outline = face(from, to, wall.gaps, CEILING.top + (wall.id === 'south' && side > 0 ? 0.02 : 0));
      // `a` runs to the right as seen from the room, so it is mirrored on two of the four sides.
      const flip = alongX ? side < 0 : side > 0;
      const points = flip ? outline.map(([a, y]): V2 => [-a, y]) : outline;
      const origin: V3 = alongX ? [0, 0, plane] : [plane, 0, 0];
      const u: V3 = alongX ? [flip ? -1 : 1, 0, 0] : [0, 0, flip ? -1 : 1];
      b.polygon(points, [], origin, u, [0, 1, 0], used ? 1 : 0.25);
    }
    // End of the wall between hall and kitchen.
    if (wall.id === 'spine') b.rect([x0, 0, z1], [x1 - x0, 0, 0], [0, CEILING.top, 0]);
    for (const gap of wall.gaps) if (gap.kind !== 'door') reveal(k, wall, gap);
  }
}

/** Plastered sides and head of a window opening. */
function reveal(k: Kit, wall: Wall, gap: Gap): void {
  const b = k.use('plaster', F.wall);
  const e = 0.005;
  const [x0, z0, x1, z1] = wall.rect;
  const { from, to, head } = gap;
  if (wall.along === 'x') {
    b.rect([from + e, 0, z1], [0, 0, z0 - z1], [0, head, 0]);
    b.rect([to - e, 0, z0], [0, 0, z1 - z0], [0, head, 0]);
    b.rect([from, head - e, z0], [to - from, 0, 0], [0, 0, z1 - z0]);
    k.use('stoneWhite', F.plain).rect([from, 0.003, z1], [to - from, 0, 0], [0, 0, z0 - z1]);
  } else {
    b.rect([x0, 0, from + e], [x1 - x0, 0, 0], [0, head, 0]);
    b.rect([x1, 0, to - e], [x0 - x1, 0, 0], [0, head, 0]);
    b.rect([x0, head - e, from], [x1 - x0, 0, 0], [0, 0, to - from]);
    k.use('stoneWhite', F.plain).rect([x0, 0.003, to], [x1 - x0, 0, 0], [0, 0, from - to]);
  }
}

/** Skirting along every solid stretch of wall inside the rooms with a marble floor. */
function skirting(k: Kit): void {
  const b = k.use('solid', F.trim);
  const h = 0.085;
  const t = 0.013;
  const rooms = new Set(['living', 'kitchen', 'hall', 'bed1', 'bed2']);
  for (const wall of WALLS) {
    const alongX = wall.along === 'x';
    const [x0, z0, x1, z1] = wall.rect;
    const [from, to] = alongX ? [x0, x1] : [z0, z1];
    const stops = [from, ...wall.gaps.flatMap((g) => (g.kind === 'door' ? [g.from - 0.07, g.to + 0.07] : [g.from, g.to])), to];
    for (const side of [1, -1] as const) {
      const at = alongX ? (side > 0 ? z1 : z0) : side > 0 ? x1 : x0;
      for (let i = 0; i < stops.length; i += 2) {
        // Long walls pass several rooms; each metre is checked on its own.
        const count = Math.max(1, Math.round((stops[i + 1] - stops[i]) / 0.4));
        let start: number | null = null;
        for (let j = 0; j <= count; j++) {
          const s = stops[i] + ((stops[i + 1] - stops[i]) * (j + 0.5)) / count;
          const room = j < count ? (alongX ? roomAt(s, at + side * 0.16) : roomAt(at + side * 0.16, s)) : null;
          const edge = stops[i] + ((stops[i + 1] - stops[i]) * j) / count;
          if (room && rooms.has(room)) {
            start ??= edge;
          } else if (start !== null) {
            const [a, c] = [Math.min(at, at + side * t), Math.max(at, at + side * t)];
            if (alongX) b.box(start, 0, a, edge, h, c, { skip: FACE.ny | (side > 0 ? FACE.nz : FACE.pz) });
            else b.box(a, 0, start, c, h, edge, { skip: FACE.ny | (side > 0 ? FACE.nx : FACE.px) });
            start = null;
          }
        }
      }
    }
  }
}

function floors(k: Kit): void {
  const X: V3 = [1, 0, 0];
  const Z: V3 = [0, 0, -1];
  const up = (points: V2[]): V2[] => points.map(([x, z]): V2 => [x, -z]);
  const marble = k.use('marble', { ...F.plain, rough: 0.07 });
  for (const outline of [FLOOR_LIVING, FLOOR_BED1, FLOOR_BED2]) marble.polygon(up(outline), [], [0, 0, 0], X, Z, 1.6);
  k.use('tileGrey', { ...F.plain, rough: 0.35 }).polygon(up(FLOOR_BATH), [], [0, 0, 0], X, Z);
  k.use('deck', { ...F.plain, rough: 0.6 }).polygon(
    up([
      [0, 0],
      [5.85, 0],
      [5.85, 1.15],
      [5.4, 1.15],
      [5.4, 1.6],
      [5.85, 1.6],
      [5.85, 2.66],
      [0, 2.66],
    ]),
    [],
    [0, 0, 0],
    X,
    Z,
  );
}

function ceilings(k: Kit): void {
  const b = k.use('plaster', F.ceiling);
  const X: V3 = [1, 0, 0];
  const Z: V3 = [0, 0, 1];
  const [x0, z0, x1, z1] = TRAY;
  const y = CEILING.dropped;
  const lip = 0.06;
  const cove = 0.15;
  b.polygon(FLOOR_LIVING, [box(x0, z0, x1, z1)], [0, y, 0], X, Z, 0.7);
  // Rim of the opening, the ledge behind it and the raised centre.
  b.rect([x0, y, z1], [0, 0, z0 - z1], [0, lip, 0]);
  b.rect([x1, y, z0], [0, 0, z1 - z0], [0, lip, 0]);
  b.rect([x0, y, z0], [x1 - x0, 0, 0], [0, lip, 0]);
  b.rect([x1, y, z1], [x0 - x1, 0, 0], [0, lip, 0]);
  const [a0, c0, a1, c1] = [x0 - cove, z0 - cove, x1 + cove, z1 + cove];
  const high = CEILING.top - y - lip;
  b.rect([a0, y + lip, c1], [0, 0, c0 - c1], [0, high, 0]);
  b.rect([a1, y + lip, c0], [0, 0, c1 - c0], [0, high, 0]);
  b.rect([a0, y + lip, c0], [a1 - a0, 0, 0], [0, high, 0]);
  b.rect([a1, y + lip, c1], [a0 - a1, 0, 0], [0, high, 0]);
  b.polygon(box(a0, c0, a1, c1), [], [0, CEILING.top, 0], X, Z, 0.8);
  b.polygon(box(a0, -c1, a1, -c0), [box(x0, -z1, x1, -z0)], [0, y + lip, 0], X, [0, 0, -1], 0.5);
  // LED line lying on the ledge, hidden from below.
  const w = 0.03;
  const s = 0.05;
  const ly = y + lip + 0.012;
  k.strip([a0 + s, ly, c1 - s], [0, 0, c0 - c1 + 2 * s], [-w, 0, 0], 1, { day: 0.42 });
  k.strip([a1 - s, ly, c0 + s], [0, 0, c1 - c0 - 2 * s], [w, 0, 0], 1, { day: 0.42 });
  k.strip([a0 + s, ly, c0 + s], [a1 - a0 - 2 * s, 0, 0], [0, 0, -w], 1, { day: 0.42 });
  k.strip([a1 - s, ly, c1 - s], [a0 - a1 + 2 * s, 0, 0], [0, 0, w], 1, { day: 0.42 });

  b.polygon(box(2.2, -9.72, 5.6, -6.12), [], [0, CEILING.bed, 0], X, Z, 0.6);
  b.polygon(box(2.2, -13.6, 5.6, -9.84), [], [0, CEILING.bed, 0], X, Z, 0.6);
  b.polygon(box(0, -13.6, 2.05, -10.97), [], [0, CEILING.bath, 0], X, Z, 0.7);

  for (const x of [0.75, 2.05, 3.45, 4.85]) {
    k.downlight(x, y, -0.56);
    k.downlight(x, y, -3.92);
  }
  for (const [x, z] of [[2.6, -4.72], [3.6, -5.1], [4.6, -5.1]]) k.downlight(x, y, z, 1.15);
  for (const z of [-5.2, -6.75, -8.3, -9.85]) k.downlight(1.28, y, z);
  for (const [x, z] of [[3.35, -7.1], [4.95, -7.1], [3.35, -8.95], [4.95, -8.95]]) k.downlight(x, CEILING.bed, z, 0.8);
  for (const [x, z] of [[3.2, -10.7], [4.7, -10.7], [3.2, -12.7], [4.7, -12.7]]) k.downlight(x, CEILING.bed, z, 0.8);
  for (const [x, z] of [[0.48, -13.1], [1.2, -12.1], [1.57, -13.15]]) k.downlight(x, CEILING.bath, z, 0.75);
}

interface SliderOptions {
  panels: number;
  /** Panel that stands open, pushed over a neighbour. */
  open?: { index: number; onto: number };
  height?: number;
}

/** Black aluminium sliding door. Local x runs along the opening, +z points outside. */
function slider(k: Kit, width: number, { panels, open, height = WINDOW_HEAD }: SliderOptions): void {
  const f = k.use('solid', F.frame);
  const t = 0.05;
  const d = 0.055;
  f.box(0, 0, -d, t, height, d);
  f.box(width - t, 0, -d, width, height, d);
  f.box(t, height - t, -d, width - t, height, d);
  f.box(t, 0.004, -d, width - t, 0.022, d);
  f.box(t, 0.022, -0.004, width - t, 0.032, 0.004);
  // Lining of the opening from the frame to the face of the wall.
  const [face, slim] = [-0.119, 0.012];
  f.box(0, height - slim, face, width, height + 0.004, -d, { skip: FACE.pz });
  for (const x of [0, width - slim]) f.box(x, 0, face, x + slim, height - slim, -d, { skip: FACE.pz | FACE.py | FACE.ny });
  const w = (width - 2 * t) / panels;
  for (let i = 0; i < panels; i++) {
    const moved = open?.index === i;
    const at = moved ? t + w * open.onto - (open.onto > i ? 0.07 : -0.07) : t + w * i;
    const z = i % 2 === 0 ? 0.026 : -0.026;
    sash(k, at - (i > 0 && !moved ? 0.025 : 0), at + w + (i < panels - 1 && !moved ? 0.025 : 0), 0.03, height - t, z, i > 0 && i < panels);
  }
}

function sash(k: Kit, x0: number, x1: number, y0: number, y1: number, z: number, handle: boolean): void {
  const f = k.use('solid', F.frame);
  const t = 0.058;
  const d = 0.021;
  f.box(x0, y0, z - d, x0 + t, y1, z + d);
  f.box(x1 - t, y0, z - d, x1, y1, z + d);
  f.box(x0 + t, y1 - t, z - d, x1 - t, y1, z + d, { skip: FACE.px | FACE.nx });
  f.box(x0 + t, y0, z - d, x1 - t, y0 + t, z + d, { skip: FACE.px | FACE.nx });
  k.use('glass', F.glass).rect([x0 + t, y0 + t, z], [x1 - x0 - 2 * t, 0, 0], [0, y1 - y0 - 2 * t, 0]);
  if (handle) f.box(x0 + 0.02, 0.92, z - d - 0.03, x0 + 0.036, 1.18, z - d);
}

function glazing(k: Kit): void {
  k.at(0.12, 0, -0.14, 0, () => slider(k, 5.32, { panels: 4, open: { index: 2, onto: 3 } }));
  // Side facade: local x runs from the street towards the rear.
  k.at(5.71, 0, -0.4, 90, () => slider(k, 2.4, { panels: 2 }));
  k.at(5.71, 0, -6.75, 90, () => slider(k, 2.4, { panels: 2, open: { index: 1, onto: 0 } }));
  k.at(4.9, 0, -13.71, 180, () => slider(k, 2.4, { panels: 2 }));
}

/**
 * Door with lining, architraves and an open or closed leaf. Local x runs along the wall from
 * the hinge, z = 0 is the middle of the wall and the leaf swings towards +z.
 */
function door(k: Kit, width: number, thickness: number, look: Finish, options: { open: boolean; mirrored?: boolean; grooves?: number }): void {
  const s = options.mirrored ? -1 : 1;
  const X = (a: number, b: number): [number, number] => (s > 0 ? [a, b] : [-b, -a]);
  const f = k.use('solid', look);
  const half = thickness / 2 + 0.002;
  const head = DOOR_HEAD;
  const lining = 0.03;
  const arch = 0.075;
  const proud = 0.014;
  const put = (a: number, y0: number, z0: number, b: number, y1: number, z1: number, skip = 0) => {
    const [x0, x1] = X(a, b);
    f.box(x0, y0, z0, x1, y1, z1, { skip });
  };
  put(0, 0, -half, lining, head, half);
  put(width - lining, 0, -half, width, head, half);
  put(lining, head - lining, -half, width - lining, head, half);
  // Threshold under a door that leads outside.
  if (!options.open) put(lining, 0, -half, width - lining, 0.01, half);
  for (const z of [-1, 1]) {
    const [z0, z1] = z > 0 ? [half, half + proud] : [-half - proud, -half];
    put(-arch + 0.01, 0, z0, 0.012, head + arch - 0.01, z1);
    put(width - 0.012, 0, z0, width + arch - 0.01, head + arch - 0.01, z1);
    put(0.012, head - 0.012, z0, width - 0.012, head + arch - 0.01, z1);
  }
  const leaf = () => {
    const l = width - 2 * lining - 0.006;
    const put2 = (a: number, y0: number, z0: number, b: number, y1: number, z1: number) => {
      const [x0, x1] = X(a, b);
      k.use('solid', look).box(x0, y0, z0, x1, y1, z1);
    };
    const n = options.grooves ?? 0;
    put2(0, 0.008, -0.04, l, head - lining - 0.004, 0);
    // Raised fields leave fine shadow lines between them.
    for (let i = 0; i < n; i++) {
      const y0 = 0.04 + ((head - 0.12) * i) / n;
      const y1 = 0.04 + ((head - 0.12) * (i + 1)) / n - 0.012;
      put2(0.03, y0, 0, l - 0.03, y1, 0.006);
      put2(0.03, y0, -0.046, l - 0.03, y1, -0.04);
    }
    for (const z of [0.004, -0.044]) {
      const out = z > 0 ? 1 : -1;
      const m = k.use('solid', F.black);
      const [a, b] = X(l - 0.075, l - 0.05);
      m.box(a, 0.94, Math.min(z, z + out * 0.012), b, 1.12, Math.max(z, z + out * 0.012));
      const [c, d] = X(l - 0.17, l - 0.054);
      m.box(c, 1.035, Math.min(z + out * 0.035, z + out * 0.05), d, 1.055, Math.max(z + out * 0.035, z + out * 0.05));
      const [e, g] = X(l - 0.07, l - 0.055);
      m.box(e, 1.037, Math.min(z, z + out * 0.04), g, 1.053, Math.max(z, z + out * 0.04));
    }
  };
  // A closed leaf sits flush in its lining, an open one is parked along the next wall.
  if (options.open) k.at(s * (lining + 0.003), 0, half - 0.002, s * -90, leaf);
  else k.at(s * (lining + 0.003), 0, half - 0.012, 0, leaf);
}

function doors(k: Kit): void {
  // Bedrooms: hinges next to the wall between the rooms, leaves folded back against it.
  k.at(2.125, 0, -9.64, 90, () => door(k, 0.83, 0.15, F.door, { open: true, mirrored: true, grooves: 1 }));
  k.at(2.125, 0, -9.92, 90, () => door(k, 0.83, 0.15, F.door, { open: true, grooves: 1 }));
  k.at(1.82, 0, -10.91, 180, () => door(k, 0.8, 0.12, F.door, { open: true, grooves: 1 }));
  // Entrance.
  k.at(-0.1, 0, -5, 90, () => door(k, 0.95, 0.2, F.black, { open: false, grooves: 5 }));
}

/** Small fittings on the walls. */
function fittings(k: Kit): void {
  const plate = (x: number, y: number, z: number, degrees: number, gangs = 1) =>
    k.at(x, y, z, degrees, () => {
      for (let i = 0; i < gangs; i++) {
        k.use('solid', F.black).box(i * 0.086 - 0.04, -0.04, 0, i * 0.086 + 0.04, 0.04, 0.009, { skip: FACE.nz });
        k.use('solid', F.blackMatt).box(i * 0.086 - 0.026, -0.03, 0.009, i * 0.086 + 0.026, 0.03, 0.013, { skip: FACE.nz });
      }
    });
  plate(0, 1.12, -4.72, 90, 2);
  plate(2.05, 1.12, -8.6, -90);
  plate(2.05, 1.12, -10.95 + 0.42, -90);
  plate(2.2, 1.12, -8.68, 90);
  plate(2.2, 1.12, -10.95, 90);
  plate(0.9, 1.12, -10.85, 0);
  for (const z of [-3.2, -1.1]) plate(0, 0.3, z, 90);
  plate(5.3, 0.3, -9.72, 0);
  // Consumer unit and intercom beside the entrance.
  k.at(0, 1.72, -4.62, 90, () => {
    k.use('solid', F.trim).box(-0.16, -0.24, 0, 0.16, 0.24, 0.016, { skip: FACE.nz });
    k.use('solid', F.trim).box(-0.145, -0.225, 0.016, 0.145, 0.225, 0.022, { skip: FACE.nz });
    k.use('solid', F.black).box(0.115, -0.02, 0.022, 0.13, 0.02, 0.028, { skip: FACE.nz });
  });
  k.at(0, 1.5, -6.2, 90, () => {
    k.use('solid', F.plastic).roundedBox(0, 0, 0.012, 0.15, 0.22, 0.024, 0.01, { corner: 2 });
    k.use('solid', F.blackGlass).box(-0.055, 0.0, 0.024, 0.055, 0.075, 0.0255, { skip: FACE.nz });
  });
}

/** Rendered walls and the corner column around the loggia. */
function loggiaShell(k: Kit): void {
  const b = k.use('plaster', F.wall);
  const h = CEILING.top + 0.02;
  b.rect([0.005, 0, 1.6], [0, 0, -1.6], [0, h, 0]);
  b.box(5.394, 0, 1.144, 5.856, h, 1.606, { skip: FACE.py | FACE.ny });
  // The storey above, the party wall in front of it and the screen towards the neighbour.
  const s = k.use('shade', F.wall);
  s.box(-4, CEILING.top + 0.02, -15.1, 7.1, 3.1, 2.85);
  s.box(-4, -0.5, -15.1, 7.1, -0.01, 2.85);
  s.box(-4, 0, 1.35, -0.005, h, 1.6);
  s.box(-0.012, 0, 1.6, 0.012, 1.95, 2.66);
}

export function shell(k: Kit): void {
  walls(k);
  floors(k);
  ceilings(k);
  loggiaShell(k);
  skirting(k);
  glazing(k);
  doors(k);
  fittings(k);
}
