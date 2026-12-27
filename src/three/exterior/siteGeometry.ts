import { Matrix4 } from 'three';
import { lettering, MARK, outline } from '../../brand/lettering.ts';
import { FACE, Frame, MeshBuilder, random } from '../geometry/MeshBuilder.ts';
import { buildGardens, SUNBEDS } from './gardens.ts';
import type { PlantKind } from './plants.ts';
import { car, lampPost, lounger, painter, parasol, type Paint, type PaintName } from './props.ts';

// Everything around the main block: forecourt, gate, guard house, planting, pool terrace
// and street. The street side follows the supplied photograph; the rear is an assumption.
// Metres, y = 0 is the forecourt, the main facade stands on z = 0.

export const SITE_PARTS = ['solid', 'pavers', 'stone', 'asphalt', 'lawn', 'water', 'lamp', 'glazing'] as const;
export type SitePart = (typeof SITE_PARTS)[number];

export interface Plant {
  kind: PlantKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  turn: number;
  /** Left out first when the machine is slow. */
  extra: boolean;
}

export interface Site {
  parts: Record<SitePart, MeshBuilder>;
  plants: Plant[];
  /** x, y, z and reach of every outdoor light. */
  lamps: readonly (readonly [number, number, number, number])[];
  /** Small lights: place on the ground and reach. */
  glims: (readonly [number, number, number, number])[];
  /** Heads of the lamp posts, which glow in the night air. */
  halos: (readonly [number, number, number])[];
}

/** East of the building, below the loggia of the apartment with a tour. */
export const POOL = { x0: 37.5, x1: 46.5, z0: -31, z1: -8 } as const;
const STREET = { z0: 31, z1: 40.5, y: -0.15 } as const;
const GATE_Z = 20;

/** Length of the street to either side. It ends in the haze, not in a field. */
const STREET_END = 1000;

/** None of them stands close to a camera place or behind the headline of the page. */
const LAMPS: readonly (readonly [number, number, number, number])[] = [
  [-20, 4.3, 9.6, 9], [-6.5, 4.3, 9.6, 9], [9, 4.3, 9.6, 9], [27.6, 4.3, 7.4, 9],
  [-49.5, 5.2, 29.4, 12], [30, 5.2, 29.4, 12],
  [14.2, 3.0, 18.6, 7],
  [34, 3.6, -5, 9], [34, 3.6, -20, 9], [34, 3.6, -34.5, 9], [57.5, 3.6, -4.6, 9],
  [-14, 3.6, -20.5, 9], [12, 3.6, -20.5, 9],
];

/** Metal letters, centred on a point of a wall that faces the street. */
export interface Sign {
  text: string;
  x: number;
  y: number;
  z: number;
}

export function buildSite(gateText: string, signs: readonly Sign[]): Site {
  const frame = new Frame();
  const solid = new MeshBuilder({ frame, attributes: { aTint: 3, aSurface: 2 } });
  const make = (uvScale: number) => new MeshBuilder({ frame, uvScale });
  const parts: Record<SitePart, MeshBuilder> = {
    solid,
    pavers: make(1 / 2.4),
    stone: make(1 / 2.4),
    asphalt: make(1 / 3),
    lawn: make(1 / 4),
    water: make(1),
    lamp: make(1),
    glazing: make(1),
  };
  const rand = random(7);
  const plants: Plant[] = [];
  const glims: Site['glims'] = [];
  const halos: Site['halos'] = [];
  let extra = false;
  const paint = painter(solid);

  /** Flat ground, divided finely enough to carry baked shade. */
  const ground = (part: SitePart, x0: number, z0: number, x1: number, z1: number, y = 0, cell = 1.6) =>
    parts[part].rect([x0, y, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], { sx: Math.max(1, Math.round((x1 - x0) / cell)), sy: Math.max(1, Math.round((z1 - z0) / cell)) });

  const plant = (kind: PlantKind, x: number, z: number, scale = 1, y = 0, turn = rand() * Math.PI * 2) => plants.push({ kind, x, y, z, scale, turn, extra });

  /** Fills a strip with plants, evenly but not in rows. */
  const bed = (kinds: readonly PlantKind[], x0: number, z0: number, x1: number, z1: number, y: number, spacing: number, scale: readonly [number, number]) => {
    const nx = Math.max(1, Math.round((x1 - x0) / spacing));
    const nz = Math.max(1, Math.round((z1 - z0) / spacing));
    for (let i = 0; i < nx; i++) {
      for (let k = 0; k < nz; k++) {
        const x = x0 + ((i + 0.5 + (rand() - 0.5) * 0.7) * (x1 - x0)) / nx;
        const z = z0 + ((k + 0.5 + (rand() - 0.5) * 0.7) * (z1 - z0)) / nz;
        plant(kinds[Math.floor(rand() * kinds.length)], x, z, scale[0] + rand() * (scale[1] - scale[0]), y);
      }
    }
  };

  /** Rendered planter wall with soil inside. */
  const planter = (x0: number, z0: number, x1: number, z1: number, h: number, wall: PaintName = 'render') => {
    const t = 0.16;
    const w = paint(wall);
    w.box(x0, 0, z1 - t, x1, h, z1, { skip: FACE.ny });
    w.box(x0, 0, z0, x1, h, z0 + t, { skip: FACE.ny });
    w.box(x0, 0, z0 + t, x0 + t, h, z1 - t, { skip: FACE.ny | FACE.pz | FACE.nz });
    w.box(x1 - t, 0, z0 + t, x1, h, z1 - t, { skip: FACE.ny | FACE.pz | FACE.nz });
    paint('soil').rect([x0 + t, h - 0.07, z1 - t], [x1 - x0 - 2 * t, 0, 0], [0, 0, z0 - z1 + 2 * t]);
  };

  /** Alternating black and white kerb stones between two points. */
  const kerb = (x0: number, z0: number, x1: number, z1: number, y: number, h: number, w = 0.24, piece = 1) => {
    const l = Math.hypot(x1 - x0, z1 - z0);
    const count = Math.max(1, Math.round(l / piece));
    frame.at(x0, y, z0, Math.atan2(-(z1 - z0), x1 - x0), () => {
      for (let i = 0; i < count; i++) {
        paint(i % 2 ? 'kerbLight' : 'kerbDark').box((i * l) / count + 0.008, 0, -w / 2, ((i + 1) * l) / count - 0.008, h, w / 2, { skip: FACE.ny });
      }
    });
  };

  // Ground surfaces.
  ground('pavers', -34, 6.4, 34, 28);
  ground('stone', -30, -2, 30, 6.4);
  ground('stone', -30, -15.45, -25.175, -2);
  ground('stone', 25.175, -15.45, 30, -2);
  ground('stone', -30, -22, 30, -15.45);
  // Pool terrace, a frame of paving around the water.
  ground('stone', 30, POOL.z1, 60, 6.4);
  ground('stone', 30, POOL.z0, POOL.x0, POOL.z1);
  ground('stone', POOL.x1, POOL.z0, 60, POOL.z1);
  ground('stone', 30, -42, 60, POOL.z0);
  ground('lawn', -46, -62, 63, -46, -0.02, 4);
  ground('lawn', -46, -46, -30, 6.4, -0.02, 4);
  ground('lawn', -46, 6.4, -34, 28, -0.02, 4);
  ground('lawn', 34, 6.4, 63, 28, -0.02, 4);
  ground('lawn', 60, -46, 63, 6.4, -0.02, 3);
  ground('lawn', 30, -46, 60, -42, -0.02, 4);
  ground('lawn', -30, -26, 30, -22, -0.02, 2);
  ground('asphalt', -30, -46, 30, -26, -0.01, 4);
  ground('pavers', -150, 28, 150, STREET.z0 - 0.2, -0.02, 6);
  for (const s of [-1, 1]) ground('pavers', s < 0 ? -STREET_END : 150, 28, s < 0 ? -150 : STREET_END, STREET.z0 - 0.2, -0.02, 40);
  ground('asphalt', -STREET_END, STREET.z0, STREET_END, STREET.z1, STREET.y, 14);
  ground('pavers', -STREET_END, STREET.z1 + 0.2, STREET_END, STREET.z1 + 2.6, -0.02, 14);
  kerb(-80, STREET.z0 - 0.08, 80, STREET.z0 - 0.08, STREET.y, 0.17);
  kerb(-80, STREET.z1 + 0.1, 80, STREET.z1 + 0.1, STREET.y, 0.17);
  for (let i = -26; i <= 26; i++) paint('line').rect([i * 6 - 1.3, STREET.y + 0.012, 35.82], [2.6, 0, 0], [0, 0, -0.14]);

  // Planted walk along the glazed ground floor, open at the entrance.
  for (const [x0, x1] of [[-24.5, -3.6], [2.7, 8.3]] as const) {
    planter(x0, 4.4, x1, 6.4, 0.55);
    bed(['shrub', 'shrub', 'strap', 'shrub', 'strap', 'flowers'], x0 + 0.3, 4.6, x1 - 0.3, 6.2, 0.45, 0.85, [0.75, 1.15]);
  }

  // Stone bowl by the entrance.
  frame.at(5.6, 0, 9.6, 0, () => {
    const s = paint('stone');
    s.cylinder(0, 0, 0, 0.16, 0.95, 0.95, 28);
    s.cylinder(0, 0, 0.16, 0.42, 0.42, 0.55, 24, { top: false });
    s.cylinder(0, 0, 0.42, 0.86, 0.7, 1.18, 32, { top: false });
    s.cylinder(0, 0, 0.86, 0.96, 1.2, 1.2, 32, { top: false });
    paint('soil').disc(0, 0.92, 0, 1.18, 28);
  });
  plant('olive', 5.6, 9.6, 0.62, 0.86, 1.2);
  for (let i = 0; i < 7; i++) plant('strap', 5.6 + Math.cos(i * 0.9) * 0.72, 9.6 + Math.sin(i * 0.9) * 0.72, 0.62, 0.86);

  // Planting island beside the drive with its striped kerb.
  const island = { x0: -31, x1: -8.6, z0: 21.6, z1: 27.4 };
  paint('soil').rect([island.x0, 0.26, island.z1], [island.x1 - island.x0, 0, 0], [0, 0, island.z0 - island.z1], { sx: 12, sy: 4 });
  kerb(island.x0, island.z1, island.x1, island.z1, 0, 0.36);
  kerb(island.x1, island.z1, island.x1, island.z0, 0, 0.36);
  kerb(island.x1, island.z0, island.x0, island.z0, 0, 0.36);
  kerb(island.x0, island.z0, island.x0, island.z1, 0, 0.36);
  for (const [x, z, s] of [[-10.2, 25.8, 1.15], [-13.4, 24.2, 1.3], [-17.2, 25.7, 1.2], [-21.3, 24.1, 1.35], [-25.4, 25.6, 1.15], [-28.8, 24, 1.25]] as const) plant('ear', x, z, s, 0.24);
  bed(['shrub', 'strap', 'shrub', 'flowers', 'strap'], island.x0 + 0.5, island.z0 + 0.5, island.x1 - 0.5, island.z1 - 0.4, 0.22, 1.15, [0.8, 1.25]);

  for (const { text, x, y, z } of signs) {
    const line = lettering(text, 0.4, 0.6);
    const size = 0.32;
    frame.with(new Matrix4().makeScale(size, size, 1).setPosition(x - (line.width * size) / 2, y - size / 2, z), () => {
      for (const stroke of line.strokes) paint('silver').prism(outline(stroke, 0.16), 0, 0.03);
    });
  }

  gate(paint, frame, gateText);
  gatehouse(paint, frame, parts);

  // Low street wall on both sides of the entrance.
  for (const [x0, x1] of [[-46, -33], [27.5, 63]] as const) {
    paint('render').box(x0, 0, GATE_Z - 0.12, x1, 0.9, GATE_Z + 0.12, { skip: FACE.ny, seg: [6, 1, 1] });
    for (let k = 0; k < 6; k++) paint('black').box(x0, 1.0 + k * 0.13, GATE_Z - 0.03, x1, 1.06 + k * 0.13, GATE_Z + 0.03);
  }
  bed(['shrub', 'strap', 'shrub', 'flowers'], 28.5, 21.5, 62, 27, 0, 1.8, [0.9, 1.4]);

  poolTerrace(paint, frame, parts);
  parking(paint, frame);
  buildGardens({
    paint,
    frame,
    parts,
    rand,
    plant,
    bed,
    ground,
    filler: (fn) => {
      extra = true;
      fn();
      extra = false;
    },
    glim: (x, z, reach, y = 0) => glims.push([x, y + 0.03, z, reach]),
    halo: (x, y, z) => halos.push([x, y, z]),
  });

  // Boundary hedge.
  for (let x = -45; x <= 62; x += 1.35) plant('shrub', x, -61.2 + rand() * 0.4, 1.7 + rand() * 0.3);
  for (let z = -60; z <= 18; z += 1.35) {
    plant('shrub', -45.3 + rand() * 0.4, z, 1.6 + rand() * 0.3);
    plant('shrub', 62.3 - rand() * 0.4, z, 1.5 + rand() * 0.3);
  }
  // Trees, lowest on the camera's usual path at the front corner.
  for (const [x, z, s] of [[35.2, -33.5, 1.05], [49.4, -34, 1.12], [57.6, -28, 1], [57.8, -16, 1.1], [35, -4.4, 0.98], [49.5, -3.6, 1.04], [58, 2.6, 0.92], [35.4, 3.6, 0.9]] as const) plant('palm', x, z, s);
  for (const [x, z, s] of [[-36, -53, 1.4], [-20, -55, 1.3], [-4, -54, 1.45], [12, -55, 1.3], [28, -53, 1.4], [44, -54, 1.35], [55, -50, 1.3], [-24, -24, 0.95], [-10, -24, 1], [4, -24, 0.95], [18, -24, 1]] as const) plant('olive', x, z, s);
  for (const [x, z, s] of [[-43, 12, 0.8], [-43.4, 15.4, 0.88], [-43, 18.8, 0.78], [61, 10, 0.8], [61, 13.6, 0.88], [61, 17.2, 0.8]] as const) plant('cypress', x, z, s);
  for (const [x, z] of [[-39.5, 23.5], [42.6, 16.8], [53, 16]] as const) plant('olive', x, z, 1.2);
  bed(['shrub', 'strap', 'shrub', 'flowers'], -33.5, -40, -30.8, 3, 0, 2.6, [0.8, 1.3]);
  // Raised beds between the block and the pool, with a way through.
  for (const [z0, z1] of [[-41.2, -23.6], [-19.6, -1.8]] as const) {
    planter(30.5, z0, 32.4, z1, 0.36, 'stone');
    bed(['shrub', 'lavender', 'strap', 'grass', 'shrub'], 30.8, z0 + 0.3, 32.1, z1 - 0.3, 0.28, 0.95, [0.7, 1.1]);
  }

  // Living roof of the guard house, which many balconies look down on.
  bed(['grass', 'lavender', 'grass', 'strap', 'shrub'], 9.3, 15.3, 20.1, 23.2, 3.68, 0.92, [0.42, 0.74]);

  for (const [x, y, z] of LAMPS) {
    if (z === 18.6) continue;
    lampPost(paint, parts.lamp, x, z, y);
    halos.push([x, y, z + 0.33]);
  }
  return { parts, plants, lamps: LAMPS, glims, halos };
}

/** Charcoal beam with metal lettering on a white portal leg, and the slatted sliding gate. */
function gate(paint: Paint, frame: Frame, text: string): void {
  const z = GATE_Z;
  const top = 6.35;
  const bottom = 5.05;
  paint('charcoal').box(-7.6, bottom, z - 0.42, 27.2, top, z + 0.42, { seg: [16, 1, 1] });
  // Leg with a tall slot.
  const leg = paint('render');
  leg.box(-7.3, 0, z - 0.4, -6.35, bottom, z + 0.4, { skip: FACE.ny, seg: [1, 4, 1] });
  leg.box(-5.35, 0, z - 0.4, -4.4, bottom, z + 0.4, { skip: FACE.ny, seg: [1, 4, 1] });
  leg.box(-6.35, 0, z - 0.4, -5.35, 0.9, z + 0.4, { skip: FACE.ny | FACE.px | FACE.nx });
  leg.box(-6.35, 3.3, z - 0.4, -5.35, bottom, z + 0.4, { skip: FACE.px | FACE.nx });
  leg.box(25.4, 0, z - 0.4, 26.6, bottom, z + 0.4, { skip: FACE.ny, seg: [1, 4, 1] });

  const { width, strokes } = lettering(text, 0.24, 0.6);
  const size = 0.66;
  const start = 3.4 - (width * size) / 2;
  const base = (top + bottom) / 2 - size / 2;
  const silver = paint('silver');
  frame.with(new Matrix4().makeScale(size, size, 1).setPosition(start, base, z + 0.42), () => {
    for (const stroke of strokes) silver.prism(outline(stroke, 0.115), 0, 0.07);
  });
  for (const x of [start - 0.95, start + width * size + 0.95]) {
    frame.with(new Matrix4().makeScale(0.5, 0.5, 1).setPosition(x, (top + bottom) / 2, z + 0.42), () => {
      for (const stroke of MARK) silver.prism(outline(stroke, 0.17), 0, 0.06);
    });
  }

  const slats = (x0: number, x1: number, h: number) => {
    const b = paint('black');
    const rows = 11;
    for (let k = 0; k < rows; k++) {
      const y = 0.12 + (k * (h - 0.16)) / (rows - 1);
      b.box(x0, y, z - 0.025, x1, y + 0.075, z + 0.025);
    }
    for (const x of [x0, (x0 + x1) / 2 - 0.035, x1 - 0.07]) b.box(x, 0.05, z - 0.045, x + 0.07, h + 0.06, z + 0.045, { skip: FACE.ny });
  };
  slats(-32.8, -7.5, 1.5);
  slats(-4.3, 8.4, 1.62);
  // Diamond plate in the middle of the gate.
  const plate = paint('black');
  frame.at(2.05, 0.9, z + 0.05, 0, () => {
    plate.prism([[0, 0.72], [-0.72, 0], [0, -0.72], [0.72, 0]], 0, 0.03);
    const mark = paint('silver');
    frame.with(new Matrix4().makeScale(0.46, 0.46, 1).setPosition(0, 0, 0.03), () => {
      for (const stroke of MARK) mark.prism(outline(stroke, 0.16), 0, 0.02);
    });
  });
}

/** White guard house with an overhanging roof and the checkerboard counter. */
function gatehouse(paint: Paint, frame: Frame, parts: Record<SitePart, MeshBuilder>): void {
  frame.at(9.6, 0, 15.2, 0, () => {
    const w = 9.8;
    const d = 6.4;
    const h = 3.3;
    const wall = paint('render');
    const sill = 1.1;
    const head = 2.65;
    wall.box(0, 0, 0, w, h, 0.2, { skip: FACE.ny, seg: [4, 2, 1] });
    wall.box(0, 0, d - 0.2, w, sill, d, { skip: FACE.ny, seg: [4, 1, 1] });
    wall.box(0, head, d - 0.2, w, h, d, { seg: [4, 1, 1] });
    wall.box(0, 0, 0.2, 0.2, h, d - 0.2, { skip: FACE.ny, seg: [1, 2, 3] });
    wall.box(w - 0.2, 0, 0.2, w, h, d - 0.2, { skip: FACE.ny, seg: [1, 2, 3] });
    wall.box(0, sill, d - 0.2, 0.35, head, d);
    wall.box(w - 0.35, sill, d - 0.2, w, head, d);
    parts.glazing.rect([0.35, sill, d - 0.1], [w - 0.7, 0, 0], [0, head - sill, 0]);
    const f = paint('black');
    f.box(0.35, sill, d - 0.14, w - 0.35, sill + 0.07, d - 0.02);
    f.box(0.35, head - 0.07, d - 0.14, w - 0.35, head, d - 0.02);
    for (const x of [0.35, 1.7, 3.0, 6.7, 8.1, w - 0.42]) f.box(x, sill, d - 0.14, x + 0.07, head, d - 0.02);
    // Door and side windows towards the drive.
    for (const [z0, z1, y0] of [[1.0, 1.95, 0.05], [2.5, 3.5, 1.1], [4.1, 5.4, 1.1]] as const) {
      f.box(-0.03, y0, z0, 0.02, 2.45, z1);
      parts.glazing.rect([-0.035, y0 + 0.07, z0 + 0.07], [0, 0, z1 - z0 - 0.14], [0, 2.38 - y0 - 0.07, 0]);
    }
    // Roof, thin at the edge, on two slender posts.
    const roof = paint('render');
    const [r0, r1, r2, r3] = [-1.2, -0.8, w + 1.6, d + 2.5];
    const e = 0.18;
    roof.box(r0, h, r1, r2, h + 0.3, r3, { skip: FACE.py, seg: [5, 1, 4] });
    roof.box(r0, h + 0.3, r3 - e, r2, h + 0.52, r3, { skip: FACE.ny, seg: [5, 1, 1] });
    roof.box(r0, h + 0.3, r1, r2, h + 0.52, r1 + e, { skip: FACE.ny, seg: [5, 1, 1] });
    roof.box(r0, h + 0.3, r1 + e, r0 + e, h + 0.52, r3 - e, { skip: FACE.ny | FACE.pz | FACE.nz, seg: [1, 1, 4] });
    roof.box(r2 - e, h + 0.3, r1 + e, r2, h + 0.52, r3 - e, { skip: FACE.ny | FACE.pz | FACE.nz, seg: [1, 1, 4] });
    paint('gravel').rect([r0 + e, h + 0.38, r3 - e], [r2 - r0 - 2 * e, 0, 0], [0, 0, r1 - r3 + 2 * e], { sx: 10, sy: 8 });
    paint('mulch').rect([r0 + 0.62, h + 0.4, r3 - 0.62], [r2 - r0 - 1.24, 0, 0], [0, 0, r1 - r3 + 1.24], { sx: 10, sy: 8 });
    for (const x of [-0.9, w - 0.6]) paint('render').box(x, 1.2, d + 2.05, x + 0.13, h, d + 2.18, { skip: FACE.py | FACE.ny });
    // Counter with raised dark squares.
    const cw = 0.62;
    const count = 15;
    const x0 = -1.1;
    roof.box(x0, 0, d + 1.75, x0 + cw * count + 0.1, 1.24, d + 2.4, { skip: FACE.ny, seg: [6, 1, 1] });
    const dark = paint('charcoal');
    for (let i = 0; i < count; i++) {
      const row = i % 2;
      dark.box(x0 + 0.05 + i * cw, 0.12 + row * 0.55, d + 2.4, x0 + 0.05 + (i + 1) * cw - 0.02, 0.66 + row * 0.55, d + 2.45);
    }
    parts.lamp.rect([1.2, h - 0.004, d + 0.4], [w - 2.4, 0, 0], [0, 0, 0.05]);
  });
}

function poolTerrace(paint: Paint, frame: Frame, parts: Record<SitePart, MeshBuilder>): void {
  const { x0, x1, z0, z1 } = POOL;
  parts.water.rect([x0, -0.12, z1], [x1 - x0, 0, 0], [0, 0, z0 - z1], { sx: 5, sy: 12 });
  const tile = paint('tile');
  tile.rect([x1, -0.5, z0], [x0 - x1, 0, 0], [0, 0.5, 0]);
  tile.rect([x0, -0.5, z0], [0, 0, z1 - z0], [0, 0.5, 0]);
  tile.rect([x1, -0.5, z1], [0, 0, z0 - z1], [0, 0.5, 0]);
  tile.rect([x0, -0.5, z1], [x1 - x0, 0, 0], [0, 0.5, 0]);
  const rim = paint('render');
  const t = 0.42;
  rim.box(x0 - t, -0.05, z1, x1 + t, 0.045, z1 + t, { skip: FACE.ny, seg: [5, 1, 1] });
  rim.box(x0 - t, -0.05, z0 - t, x1 + t, 0.045, z0, { skip: FACE.ny, seg: [5, 1, 1] });
  rim.box(x0 - t, -0.05, z0, x0, 0.045, z1, { skip: FACE.ny | FACE.pz | FACE.nz, seg: [1, 1, 12] });
  rim.box(x1, -0.05, z0, x1 + t, 0.045, z1, { skip: FACE.ny | FACE.pz | FACE.nz, seg: [1, 1, 12] });

  // Sunbeds in pairs, feet to the water; the ladder stays free.
  for (const z of SUNBEDS) {
    for (const side of [-0.92, 0.92]) frame.at(x1 + 2.5, 0, z + side, -Math.PI / 2, () => lounger(paint));
    frame.at(x1 + 3.3, 0, z, 0.4, () => parasol(paint));
  }

  // Shaded lounge at the end of the pool.
  frame.at(38, 0, -40.6, 0, () => {
    const f = paint('charcoal');
    const w = 8;
    const d = 6;
    for (const x of [0, w - 0.16]) for (const z of [0, d - 0.16]) f.box(x, 0, z, x + 0.16, 2.75, z + 0.16, { skip: FACE.ny });
    f.box(0, 2.75, 0, w, 2.97, 0.16);
    f.box(0, 2.75, d - 0.16, w, 2.97, d);
    f.box(0, 2.75, 0.16, 0.16, 2.97, d - 0.16);
    f.box(w - 0.16, 2.75, 0.16, w, 2.97, d - 0.16);
    for (let i = 1; i < 24; i++) f.box((w * i) / 24 - 0.05, 2.8, 0.16, (w * i) / 24 + 0.05, 2.92, d - 0.16, { skip: FACE.pz | FACE.nz });
    const sofa = paint('linen');
    sofa.box(1, 0.12, 0.6, 7, 0.46, 1.5);
    sofa.box(1, 0.46, 0.6, 7, 0.82, 0.82);
    sofa.box(1, 0.12, 1.5, 1.9, 0.46, 4.4);
    sofa.box(1, 0.46, 1.5, 1.22, 0.82, 4.4);
    paint('teak').box(3.1, 0.28, 2.4, 4.9, 0.36, 3.5);
    paint('teak').box(3.3, 0, 2.6, 4.7, 0.28, 3.3, { skip: FACE.ny });
  });
}

function parking(paint: Paint, frame: Frame): void {
  for (let i = 0; i <= 20; i++) paint('line').rect([-27 + i * 2.7, 0.005, -40.6], [0.1, 0, 0], [0, 0, -5]);
  const colours: PaintName[] = ['carWhite', 'carGrey', 'carBlack', 'carWhite', 'carGrey', 'carWhite', 'carBlack', 'carWhite', 'carGrey', 'carWhite'];
  [0, 1, 3, 4, 6, 9, 10, 12, 15, 18].forEach((slot, i) => {
    frame.at(-25.6 + slot * 2.7, 0, -43.1, (i % 3 ? 1 : -1) * (Math.PI / 2), () => car(paint, colours[i]));
  });
  // The row beside the building, with a way in between.
  for (let i = 0; i <= 20; i++) paint('line').rect([-27 + i * 2.7, 0.005, -26.4], [0.1, 0, 0], [0, 0, -5]);
  ([[2, 'carSand'], [3, 'carWhite'], [7, 'carBlack'], [11, 'carWhite'], [12, 'carGrey'], [17, 'carSand']] as const).forEach(([slot, colour], i) => {
    frame.at(-25.6 + slot * 2.7, 0, -28.9, (i % 2 ? 1 : -1) * (Math.PI / 2), () => car(paint, colour));
  });
  for (const x of [-14, 13]) {
    const line = paint('line');
    line.rect([x, 0.005, -35.9], [2.4, 0, 0], [0, 0, -0.2]);
    line.triangle(line.vertex(x + 2.4, 0.005, -35.55, 0, 1, 0, 0, 0), line.vertex(x + 3.5, 0.005, -36, 0, 1, 0, 0, 0), line.vertex(x + 2.4, 0.005, -36.45, 0, 1, 0, 0, 0));
  }
}
