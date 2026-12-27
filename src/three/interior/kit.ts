import { Color, Matrix4 } from 'three';
import { Frame, MeshBuilder, type V3 } from '../geometry/MeshBuilder.ts';

// Building blocks for rooms and furniture, modelled in apartment metres. Pure data, so the
// browser and the bake script create exactly the same vertices.

interface PartSpec {
  /** Large flat surfaces read their light from an atlas, everything else stores it per vertex. */
  light: 'atlas' | 'vertex' | 'none';
  /** Metres covered by one repeat of the texture. */
  tile?: number;
  /** Mean colour of the texture, used when light bounces off it. */
  mean?: number;
}

export const INTERIOR = {
  plaster: { light: 'atlas' },
  marble: { light: 'atlas', tile: 4.8, mean: 0.75 },
  deck: { light: 'atlas', tile: 2.4, mean: 0.38 },
  stoneDark: { light: 'atlas', tile: 2.4, mean: 0.11 },
  stoneWhite: { light: 'atlas', tile: 2.4, mean: 0.67 },
  tileGrey: { light: 'atlas', tile: 1.2, mean: 0.11 },
  stoneBlack: { light: 'atlas', tile: 1.6, mean: 0.036 },
  solid: { light: 'vertex' },
  fabric: { light: 'vertex', tile: 0.55, mean: 0.8 },
  wood: { light: 'vertex', tile: 0.9, mean: 0.65 },
  /** Pictures, cushions and a rug from one sheet. */
  print: { light: 'vertex', mean: 0.5 },
  rug: { light: 'vertex', mean: 0.45 },
  mirror: { light: 'none' },
  glass: { light: 'none' },
  glow: { light: 'none' },
  /** Blocks sun and sky during the bake and in the sun map, never drawn. */
  shade: { light: 'none' },
} as const satisfies Record<string, PartSpec>;

export type InteriorPart = keyof typeof INTERIOR;
export const INTERIOR_PARTS = Object.keys(INTERIOR) as InteriorPart[];

/** On cloth the second number is not metal but how fine the threads are. */
export interface Finish {
  tint: V3;
  rough: number;
  metal: number;
}

const finish = (hex: string, rough: number, metal = 0): Finish => {
  const c = new Color(hex);
  return { tint: [c.r, c.g, c.b], rough, metal };
};

/** Added to the gloss of curtains, rails and blinds: they leave when the storey is opened, because the cut would turn every fold into a tooth. */
export const HUNG = 2;
export const hung = (look: Finish): Finish => ({ ...look, rough: look.rough + HUNG });

export const F = {
  plain: finish('#ffffff', 0.5),
  wall: finish('#f0eee9', 0.9),
  greige: finish('#c6beb2', 0.9),
  sageWall: finish('#b9bcac', 0.9),
  ceiling: finish('#f6f5f2', 0.95),
  trim: finish('#f1f0ec', 0.45),
  door: finish('#8c9189', 0.5),
  frame: finish('#1d1e20', 0.4, 0.2),
  black: finish('#18191b', 0.32),
  blackMatt: finish('#1b1c1e', 0.62),
  blackGlass: finish('#0c0d0f', 0.06),
  sage: finish('#8d9181', 0.48),
  taupe: finish('#8b7d70', 0.5),
  steel: finish('#b4b6b7', 0.3, 1),
  chrome: finish('#d9dcde', 0.08, 1),
  darkSteel: finish('#4a4c50', 0.36, 0.85),
  sink: finish('#8c8f92', 0.42, 0.9),
  bronze: finish('#8a6b4a', 0.3, 1),
  brass: finish('#b08d57', 0.26, 1),
  /** Fronts of the lower kitchen units: black with enough light in it to show their edges. */
  graphite: finish('#3a3836', 0.42),
  card: finish('#efe9de', 0.9),
  clay: finish('#9c5e41', 0.8),
  ceramic: finish('#f4f4f1', 0.1),
  plastic: finish('#eeeeeb', 0.42),
  greyPanel: finish('#9a9d9f', 0.55),
  walnut: finish('#7a5238', 0.45),
  walnutFrame: finish('#5a3d2a', 0.5),
  batten: finish('#9a7352', 0.5),
  amber: finish('#5c3214', 0.07),
  darkGlass: finish('#27301d', 0.07),
  oak: finish('#b38d66', 0.5),
  teak: finish('#a87a50', 0.6),
  sofa: finish('#94918d', 0.95, 0.12),
  sofaDark: finish('#7d7a77', 0.95, 0.12),
  aubergine: finish('#532f45', 0.8, 0.5),
  beige: finish('#c3b19a', 0.92),
  headGrey: finish('#97979b', 0.88),
  charcoal: finish('#43454a', 0.9),
  bedding: finish('#f3f1ed', 0.95, 1),
  drape: finish('#ddd3c4', 0.92, 0.45),
  throwTaupe: finish('#a5988a', 0.95, 0.2),
  ochre: finish('#a87a45', 0.92, 0.1),
  cream: finish('#e7ddcc', 0.95),
  cushionGrey: finish('#84868a', 0.95),
  blindTaupe: finish('#75695f', 0.9),
  mat: finish('#4b4a49', 1),
  leaf: finish('#4c6b3c', 0.45),
  leafDark: finish('#35552f', 0.4),
  soil: finish('#3c3129', 1),
  terracotta: finish('#d8d2c8', 0.8),
  lemon: finish('#d9ab35', 0.45),
  lime: finish('#8a9a3f', 0.45),
  mirror: finish('#a9a6a2', 0.02, 1),
  mirrorClear: finish('#e6e9ea', 0.02, 1),
  glass: finish('#dfeceb', 0.04),
  glassDark: finish('#30363a', 0.04),
  warm: finish('#ffc58a', 1),
  neutral: finish('#ffdcb4', 1),
} as const;

/** A light source, drawn as a glowing shape and sampled by the bake. `day` is its strength in daylight, from 0 to 1. */
export type Lamp = { day: number; color: V3; power: number } & (
  | { kind: 'spot'; at: V3; radius: number }
  | { kind: 'strip'; p0: V3; u: V3; v: V3 }
  | { kind: 'globe'; at: V3; radius: number }
);

/** Places on the sheet of prints in pixels: left, top, width, height. */
const SHEET = 1280;
export const PRINT = {
  coast: [0, 0, 1024, 448],
  forms: [0, 448, 320, 448],
  lines: [320, 448, 320, 448],
  dunes: [640, 448, 320, 448],
  palm: [960, 448, 320, 448],
  lattice: [0, 896, 384, 384],
  stripe: [384, 896, 384, 384],
  net: [768, 896, 512, 384],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type Print = keyof typeof PRINT;

/** Texture window of a print, a hair inside its edges: left, bottom, width, height. */
export function printWindow(print: Print): [number, number, number, number] {
  const [x, y, w, h] = PRINT[print];
  const e = 1.5;
  return [(x + e) / SHEET, 1 - (y + h - e) / SHEET, (w - 2 * e) / SHEET, (h - 2 * e) / SHEET];
}

export interface MirrorPlane {
  id: number;
  /** Any point on the plane and its facing direction. */
  point: V3;
  normal: V3;
  /** Corners in the plane, used to decide whether it is in view. */
  min: V3;
  max: V3;
}

export interface Section {
  y: number;
  rx: number;
  rz?: number;
  x?: number;
  z?: number;
  /** 2 is an ellipse, larger values approach a rectangle. */
  e?: number;
}

const wave = (value: number, power: number): number => Math.sign(value) * Math.pow(Math.abs(value), power);
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const hash = (x: number, y: number, z: number): number => {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
};

/** Smooth noise between -1 and 1, used for creases in cloth. */
export function noise(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const f = (t: number) => t * t * (3 - 2 * t);
  const [u, v, w] = [f(x - i), f(y - j), f(z - k)];
  const line = (b: number, c: number) => mix(hash(i, j + b, k + c), hash(i + 1, j + b, k + c), u);
  return mix(mix(line(0, 0), line(1, 0), v), mix(line(0, 1), line(1, 1), v), w) * 2 - 1;
}

export class Kit {
  readonly frame = new Frame();
  readonly parts: Record<InteriorPart, MeshBuilder>;
  readonly lamps: Lamp[] = [];
  readonly mirrors: MirrorPlane[] = [];

  constructor() {
    this.parts = Object.fromEntries(
      INTERIOR_PARTS.map((name) => {
        const spec: PartSpec = INTERIOR[name];
        return [
          name,
          new MeshBuilder({
            frame: this.frame,
            uvScale: spec.tile ? 1 / spec.tile : 1,
            attributes: { aTint: 3, aFinish: 2 },
            charts: spec.light === 'atlas',
            cell: spec.light === 'vertex' ? 0.24 : undefined,
          }),
        ];
      }),
    ) as Record<InteriorPart, MeshBuilder>;
  }

  /** Builder for one part with its colour and gloss set. */
  use(part: InteriorPart, look: Finish = F.plain): MeshBuilder {
    return this.parts[part].set('aTint', ...look.tint).set('aFinish', look.rough, look.metal);
  }

  /** Applies the current local frame to a point, or to a direction when `w` is 0. */
  place(p: V3, w: 0 | 1 = 1): V3 {
    const e = this.frame.matrix?.elements;
    if (!e) return p;
    return [0, 1, 2].map((k) => e[k] * p[0] + e[4 + k] * p[1] + e[8 + k] * p[2] + e[12 + k] * w) as unknown as V3;
  }

  /** Local frame: origin, then a turn around the vertical axis. A turn of 90 degrees points +z to +x. */
  at(x: number, y: number, z: number, degrees: number, fn: () => void): void {
    this.frame.at(x, y, z, (degrees * Math.PI) / 180, fn);
  }

  /** Tilts around the local x axis; positive angles lean the top towards +z. */
  tilt(x: number, y: number, z: number, degrees: number, fn: () => void): void {
    this.frame.with(new Matrix4().makeRotationX((degrees * Math.PI) / 180).setPosition(x, y, z), fn);
  }

  /** Marble top cut from a single slab. The long side follows the longer way of the stone. */
  slabTop(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number): void {
    const b = this.use('stoneWhite', { ...F.plain, rough: 0.16, metal: 1 });
    const [w, d] = [x1 - x0, z1 - z0];
    // The window stays inside one tile of the painted stone.
    const wide = w > d;
    const uv = [0.27, 0.03, 0.27 + Math.min(0.2, (wide ? d : w) / 2.4), 0.03 + Math.min(0.42, (wide ? w : d) / 2.4)] as const;
    if (wide) b.rect([x1, y1, z1], [0, 0, -d], [-w, 0, 0], { uv, density: 0.8 });
    else b.rect([x0, y1, z1], [w, 0, 0], [0, 0, -d], { uv, density: 0.8 });
    const edge = [0.27, 0.03, 0.45, 0.04] as const;
    b.rect([x0, y0, z1], [w, 0, 0], [0, y1 - y0, 0], { uv: edge, density: 0.8 });
    b.rect([x1, y0, z1], [0, 0, -d], [0, y1 - y0, 0], { uv: edge, density: 0.8 });
    b.rect([x0, y0, z0], [0, 0, d], [0, y1 - y0, 0], { uv: edge, density: 0.8 });
    b.rect([x0, y0, z0], [w, 0, 0], [0, 0, d], { uv: edge, density: 0.5 });
  }

  /** Rolls around the local z axis. */
  roll(x: number, y: number, z: number, degrees: number, fn: () => void): void {
    this.frame.with(new Matrix4().makeRotationZ((degrees * Math.PI) / 180).setPosition(x, y, z), fn);
  }

  /** Body of varying oval section, closed at both ends. */
  loft(b: MeshBuilder, sections: readonly Section[], options: { seg?: number; rows?: number; top?: boolean; bottom?: boolean; inside?: boolean } = {}): void {
    const { seg = 24, rows = 3, top = true, bottom = true, inside = false } = options;
    const at = (k: number): Required<Section> => {
      const i = Math.min(sections.length - 2, Math.floor(k));
      const [a, c] = [sections[i], sections[i + 1]];
      const t = k - i;
      return {
        y: mix(a.y, c.y, t),
        rx: mix(a.rx, c.rx, t),
        rz: mix(a.rz ?? a.rx, c.rz ?? c.rx, t),
        x: mix(a.x ?? 0, c.x ?? 0, t),
        z: mix(a.z ?? 0, c.z ?? 0, t),
        e: mix(a.e ?? 2, c.e ?? 2, t),
      };
    };
    const ring = (s: Required<Section>, u: number): V3 => {
      const a = u * Math.PI * 2;
      return [s.x + s.rx * wave(Math.cos(a), 2 / s.e), s.y, s.z - s.rz * wave(Math.sin(a), 2 / s.e)];
    };
    const spans = sections.length - 1;
    b.surface(seg, spans * rows, (u, v) => ring(at(v * spans), u), { flip: inside, uv: [1, 1] });
    const cap = (k: number, up: boolean) => {
      const s = at(k);
      const ny = up ? 1 : -1;
      const centre = b.vertex(s.x, s.y, s.z, 0, ny, 0, 0.5, 0.5);
      const ids = Array.from({ length: seg + 1 }, (_, i) => {
        const p = ring(s, i / seg);
        return b.vertex(p[0], p[1], p[2], 0, ny, 0, p[0], p[2]);
      });
      for (let i = 0; i < seg; i++) {
        if (up) b.triangle(centre, ids[i], ids[i + 1]);
        else b.triangle(centre, ids[i + 1], ids[i]);
      }
    };
    if (top) cap(spans, !inside);
    if (bottom) cap(0, inside);
  }

  /** Slim leg from the floor up to a point, thinner at the foot. */
  leg(look: Finish, foot: readonly [number, number], head: V3, r0: number, r1: number, wood = true): void {
    this.loft(this.use(wood ? 'wood' : 'solid', look), [{ y: 0, rx: r0, x: foot[0], z: foot[1] }, { y: head[1], rx: r1, x: head[0], z: head[2] }], { seg: 10, rows: 1, top: false });
  }

  /** Scatter cushion standing in the local xy plane, thickest in the middle. */
  pillow(b: MeshBuilder, w: number, h: number, t: number, seed = 0, piping: Finish = F.cream, print?: Print): void {
    const n = 14;
    const [u0, v0, su, sv] = print ? printWindow(print) : [0, 0, w / 0.55, h / 0.55];
    for (const side of [1, -1]) {
      b.surface(
        n,
        n,
        (a, c) => {
          const u = (a * 2 - 1) * side;
          const v = c * 2 - 1;
          const edge = Math.pow(Math.max(0, (1 - u ** 4) * (1 - v ** 4)), 0.55);
          const x = (w / 2) * u * (1 - 0.06 * (1 - v * v) * u * u);
          const y = (h / 2) * v * (1 - 0.06 * (1 - u * u) * v * v);
          return [x, y, side * (t / 2) * edge * (1 + 0.1 * noise(u * 2.2 + seed * 7, v * 2.2, side))];
        },
        { uv: [su, sv, u0, v0] },
      );
    }
    // Piping around the seam.
    const seam = Array.from({ length: 41 }, (_, i): V3 => {
      const a = (i / 40) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const r = 1 / Math.max(Math.abs(c), Math.abs(s));
      const [u, v] = [c * r, s * r];
      return [(w / 2) * u * (1 - 0.06 * (1 - v * v) * u * u), (h / 2) * v * (1 - 0.06 * (1 - u * u) * v * v), 0];
    });
    this.use('fabric', piping).tube(seam, 0.0042, 6, false);
  }

  /** Thin leaf that arches outwards from the origin. */
  leaf(look: Finish, length: number, width: number, yaw: number, lean: number, droop: number, base: V3 = [0, 0, 0]): void {
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    const spine = (t: number): [number, number] => {
      const a = lean + droop * t;
      return [length * t * Math.sin(a), length * t * Math.cos(a)];
    };
    for (const flip of [false, true]) {
      this.use('solid', look).surface(
        2,
        6,
        (u, v) => {
          const [out, up] = spine(v);
          const half = width * 0.5 * Math.pow(Math.sin(Math.PI * Math.min(0.985, 0.06 + v * 0.94)), 0.8);
          const side = (u * 2 - 1) * half;
          const fold = Math.abs(u * 2 - 1) * half * 0.35;
          return [base[0] + c * out - s * side, base[1] + up + fold + (flip ? -0.0008 : 0), base[2] + s * out + c * side];
        },
        { flip },
      );
    }
  }

  /** Recessed ceiling light. */
  downlight(x: number, y: number, z: number, power = 1): void {
    this.use('solid', F.trim).cylinder(x, z, y - 0.006, y + 0.002, 0.052, 0.056, 20, { top: false, bottom: true });
    this.use('glow', F.neutral).set('aFinish', 1, 0).disc(x, y - 0.0075, z, 0.036, 16, false);
    this.lamps.push({ kind: 'spot', at: this.place([x, y - 0.02, z]), radius: 0.036, day: 0.1, color: F.neutral.tint, power });
  }

  /** Glowing strip facing u x v. `shown` false keeps it out of sight. */
  strip(p0: V3, u: V3, v: V3, power: number, options: { day?: number; shown?: boolean; look?: Finish } = {}): void {
    const { day = 0, shown = true, look = F.warm } = options;
    if (shown) this.use('glow', look).set('aFinish', day > 0 ? 1 : 0, 0).rect(p0, u, v);
    this.lamps.push({ kind: 'strip', p0: this.place(p0), u: this.place(u, 0), v: this.place(v, 0), day, color: look.tint, power });
  }

  /** Flat looking glass from corner `p0` along `u` and `v`; its id selects the live reflection. */
  mirror(id: number, look: Finish, p0: V3, u: V3, v: V3): void {
    this.glass(id, look, (b) => b.rect(p0, u, v));
  }

  /** Round looking glass in the local xy plane, facing +z. */
  roundMirror(id: number, look: Finish, r: number): void {
    this.tilt(0, 0, 0, 90, () => this.glass(id, look, (b) => b.disc(0, 0, 0, r, 56)));
  }

  private glass(id: number, look: Finish, draw: (b: MeshBuilder) => void): void {
    const b = this.use('mirror', look).set('aFinish', look.rough, id);
    const first = b.vertexCount;
    draw(b);
    const corners = Array.from({ length: b.vertexCount - first }, (_, i) => [0, 1, 2].map((k) => b.position[(first + i) * 3 + k]));
    const min = [0, 1, 2].map((k) => Math.min(...corners.map((c) => c[k]))) as unknown as V3;
    const max = [0, 1, 2].map((k) => Math.max(...corners.map((c) => c[k]))) as unknown as V3;
    const known = this.mirrors.find((m) => m.id === id);
    if (known) {
      known.min = [0, 1, 2].map((k) => Math.min(known.min[k], min[k])) as unknown as V3;
      known.max = [0, 1, 2].map((k) => Math.max(known.max[k], max[k])) as unknown as V3;
      return;
    }
    const normal = [0, 1, 2].map((k) => b.normal[first * 3 + k]) as unknown as V3;
    this.mirrors.push({ id, point: min, normal, min, max });
  }
}
