import { BufferAttribute, BufferGeometry, Matrix4, ShapeUtils, Vector2 } from 'three';

// Accumulates geometry for one material. Pure data in, typed arrays out, so the same
// code runs in the browser and in the Node bake script with identical vertex order.

export type V3 = readonly [number, number, number];
export type V2 = readonly [number, number];

/** Box faces, combined with `|` to leave some out. */
export const FACE = { px: 1, nx: 2, py: 4, ny: 8, pz: 16, nz: 32 } as const;

/** A flat surface that receives its own rectangular patch in the lightmap atlas. */
export interface Chart {
  /** First vertex and number of vertices that belong to the surface. */
  vertex: number;
  count: number;
  /** Size in metres. */
  w: number;
  h: number;
  /** World origin, edges and normal. */
  p0: V3;
  du: V3;
  dv: V3;
  n: V3;
  density: number;
  /** Filled in by the packer, in texels. */
  x: number;
  y: number;
  pw: number;
  ph: number;
}

/** Shared by every builder of one model so a transform applies to all of them. */
export class Frame {
  private stack: Matrix4[] = [];
  matrix: Matrix4 | null = null;
  flip = false;

  /** Runs `fn` with `matrix` applied on top of the current transform. */
  with(matrix: Matrix4, fn: () => void): void {
    const previous = this.matrix;
    const previousFlip = this.flip;
    if (previous) this.stack.push(previous);
    this.matrix = previous ? previous.clone().multiply(matrix) : matrix;
    this.flip = this.matrix.determinant() < 0;
    fn();
    this.matrix = previous;
    this.flip = previousFlip;
    if (previous) this.stack.pop();
  }

  /** Translate, then rotate around the vertical axis by `turn` radians. */
  at(x: number, y: number, z: number, turn: number, fn: () => void): void {
    this.with(new Matrix4().makeRotationY(turn).setPosition(x, y, z), fn);
  }
}

export interface RectOptions {
  sx?: number;
  sy?: number;
  /** Explicit texture window [u0, v0, u1, v1] instead of metres. */
  uv?: readonly [number, number, number, number];
  density?: number;
}

export interface BoxOptions {
  skip?: number;
  seg?: readonly [number, number, number];
  density?: number;
}

export interface BuilderOptions {
  frame?: Frame;
  /** Texture repeats per metre. */
  uvScale?: number;
  /** Extra per-vertex attributes: name to component count. */
  attributes?: Readonly<Record<string, number>>;
  /** Record lightmap charts for every flat rectangle. */
  charts?: boolean;
  /** Longest edge in metres before a surface is divided, for light stored per vertex. */
  cell?: number;
}

interface Extra {
  size: number;
  value: number[];
  data: number[];
}

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const normalize = (a: V3): V3 => {
  const l = length(a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export class MeshBuilder {
  readonly position: number[] = [];
  readonly normal: number[] = [];
  readonly uv: number[] = [];
  readonly index: number[] = [];
  readonly charts: Chart[] | null;
  readonly frame: Frame;
  uvScale: number;
  readonly cell: number;
  density = 1;
  private readonly extras = new Map<string, Extra>();

  constructor(options: BuilderOptions = {}) {
    this.frame = options.frame ?? new Frame();
    this.uvScale = options.uvScale ?? 1;
    this.cell = options.cell ?? Infinity;
    this.charts = options.charts ? [] : null;
    for (const [name, size] of Object.entries(options.attributes ?? {})) {
      this.extras.set(name, { size, value: new Array<number>(size).fill(0), data: [] });
    }
  }

  get vertexCount(): number {
    return this.position.length / 3;
  }

  get triangleCount(): number {
    return this.index.length / 3;
  }

  /** Sets the value written to `name` for every vertex added from now on. */
  set(name: string, ...value: number[]): this {
    const extra = this.extras.get(name);
    if (extra) extra.value = value;
    return this;
  }

  /** Adds one vertex and returns its index. */
  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number): number {
    const id = this.position.length / 3;
    const m = this.frame.matrix;
    if (m) {
      const e = m.elements;
      this.position.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      const a = e[0] * nx + e[4] * ny + e[8] * nz;
      const b = e[1] * nx + e[5] * ny + e[9] * nz;
      const c = e[2] * nx + e[6] * ny + e[10] * nz;
      const l = Math.hypot(a, b, c) || 1;
      this.normal.push(a / l, b / l, c / l);
    } else {
      this.position.push(x, y, z);
      this.normal.push(nx, ny, nz);
    }
    this.uv.push(u, v);
    for (const extra of this.extras.values()) extra.data.push(...extra.value);
    return id;
  }

  triangle(a: number, b: number, c: number): void {
    if (this.frame.flip) this.index.push(a, c, b);
    else this.index.push(a, b, c);
  }

  /** Flat rectangle from corner `p0` along edges `u` and `v`; it faces `u` x `v`. */
  rect(p0: V3, u: V3, v: V3, options: RectOptions = {}): void {
    const w = length(u);
    const h = length(v);
    if (w < 1e-6 || h < 1e-6) return;
    const sx = options.sx ?? Math.max(1, Math.ceil(w / this.cell));
    const sy = options.sy ?? Math.max(1, Math.ceil(h / this.cell));
    const un = normalize(u);
    const vn = normalize(v);
    const n = normalize(cross(u, v));
    const s = this.uvScale;
    const [u0, v0, u1, v1] = options.uv ?? [dot(p0, un) * s, dot(p0, vn) * s, (dot(p0, un) + w) * s, (dot(p0, vn) + h) * s];
    const first = this.vertexCount;
    for (let j = 0; j <= sy; j++) {
      const b = j / sy;
      for (let i = 0; i <= sx; i++) {
        const a = i / sx;
        this.vertex(
          p0[0] + u[0] * a + v[0] * b,
          p0[1] + u[1] * a + v[1] * b,
          p0[2] + u[2] * a + v[2] * b,
          n[0],
          n[1],
          n[2],
          u0 + (u1 - u0) * a,
          v0 + (v1 - v0) * b,
        );
      }
    }
    for (let j = 0; j < sy; j++) {
      for (let i = 0; i < sx; i++) {
        const a = first + j * (sx + 1) + i;
        this.triangle(a, a + 1, a + sx + 2);
        this.triangle(a, a + sx + 2, a + sx + 1);
      }
    }
    this.chart(first, first + sx, first + sy * (sx + 1), options.density);
  }

  /** Registers everything added since `first` as one patch spanned by three corners. */
  private chart(first: number, uEnd: number, vEnd: number, density = this.density): void {
    if (!this.charts) return;
    const at = (id: number): V3 => [this.position[id * 3], this.position[id * 3 + 1], this.position[id * 3 + 2]];
    const p0 = at(first);
    const du = sub(at(uEnd), p0);
    const dv = sub(at(vEnd), p0);
    this.charts.push({
      vertex: first,
      count: this.vertexCount - first,
      w: length(du),
      h: length(dv),
      p0,
      du,
      dv,
      n: [this.normal[first * 3], this.normal[first * 3 + 1], this.normal[first * 3 + 2]],
      density,
      x: 0,
      y: 0,
      pw: 0,
      ph: 0,
    });
  }

  /**
   * Flat polygon with holes in the plane through `origin` along the unit vectors `u` and
   * `v`; it faces `u` x `v`. The first three vertices are the corners of its bounding box.
   */
  polygon(points: readonly V2[], holes: readonly (readonly V2[])[], origin: V3, u: V3, v: V3, density?: number): void {
    const n = normalize(cross(u, v));
    const s = this.uvScale;
    const at = (a: number, b: number): number => {
      const p: V3 = [origin[0] + u[0] * a + v[0] * b, origin[1] + u[1] * a + v[1] * b, origin[2] + u[2] * a + v[2] * b];
      return this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], dot(p, u) * s, dot(p, v) * s);
    };
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const first = at(x0, y0);
    at(x1, y0);
    at(x0, y1);
    const contour = points.map((p) => new Vector2(p[0], p[1]));
    if (ShapeUtils.area(contour) < 0) contour.reverse();
    const inner = holes.map((hole) => {
      const ring = hole.map((p) => new Vector2(p[0], p[1]));
      if (ShapeUtils.area(ring) > 0) ring.reverse();
      return ring;
    });
    const triangles = ShapeUtils.triangulateShape(contour, inner);
    const ids = [...contour, ...inner.flat()].map((p) => at(p.x, p.y));
    for (const [a, b, c] of triangles) this.triangle(ids[a], ids[b], ids[c]);
    this.chart(first, first + 1, first + 2, density);
  }

  /** Axis-aligned box between two corners. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, options: BoxOptions = {}): void {
    const skip = options.skip ?? 0;
    const [sx, sy, sz] = options.seg ?? [undefined, undefined, undefined];
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const density = options.density;
    if (!(skip & FACE.pz)) this.rect([x0, y0, z1], [dx, 0, 0], [0, dy, 0], { sx, sy, density });
    if (!(skip & FACE.nz)) this.rect([x1, y0, z0], [-dx, 0, 0], [0, dy, 0], { sx, sy, density });
    if (!(skip & FACE.px)) this.rect([x1, y0, z1], [0, 0, -dz], [0, dy, 0], { sx: sz, sy, density });
    if (!(skip & FACE.nx)) this.rect([x0, y0, z0], [0, 0, dz], [0, dy, 0], { sx: sz, sy, density });
    if (!(skip & FACE.py)) this.rect([x0, y1, z1], [dx, 0, 0], [0, 0, -dz], { sx, sy: sz, density });
    if (!(skip & FACE.ny)) this.rect([x0, y0, z0], [dx, 0, 0], [0, 0, dz], { sx, sy: sz, density });
  }

  /** Box given by its centre and size. */
  boxAt(cx: number, cy: number, cz: number, w: number, h: number, d: number, options?: BoxOptions): void {
    this.box(cx - w / 2, cy - h / 2, cz - d / 2, cx + w / 2, cy + h / 2, cz + d / 2, options);
  }

  /** Vertical cylinder or cone section. */
  cylinder(
    cx: number,
    cz: number,
    y0: number,
    y1: number,
    r0: number,
    r1 = r0,
    seg = 16,
    options: { top?: boolean; bottom?: boolean; rows?: number; from?: number; sweep?: number } = {},
  ): void {
    const { top = true, bottom = false, rows = 1, from = 0, sweep = Math.PI * 2 } = options;
    const slope = (r0 - r1) / (y1 - y0);
    const first = this.vertexCount;
    const s = this.uvScale;
    for (let j = 0; j <= rows; j++) {
      const t = j / rows;
      const y = y0 + (y1 - y0) * t;
      const r = r0 + (r1 - r0) * t;
      for (let i = 0; i <= seg; i++) {
        const a = from + (i / seg) * sweep;
        const c = Math.cos(a);
        const sn = Math.sin(a);
        const l = Math.hypot(1, slope);
        this.vertex(cx + c * r, y, cz - sn * r, c / l, slope / l, -sn / l, a * Math.max(r0, r1) * s, y * s);
      }
    }
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < seg; i++) {
        const a = first + j * (seg + 1) + i;
        this.triangle(a, a + 1, a + seg + 2);
        this.triangle(a, a + seg + 2, a + seg + 1);
      }
    }
    if (top && r1 > 0) this.disc(cx, y1, cz, r1, seg, true);
    if (bottom && r0 > 0) this.disc(cx, y0, cz, r0, seg, false);
  }

  /** Horizontal disc. */
  disc(cx: number, y: number, cz: number, r: number, seg = 24, up = true, rings = 1): void {
    const s = this.uvScale;
    const ny = up ? 1 : -1;
    const centre = this.vertex(cx, y, cz, 0, ny, 0, cx * s, -cz * s);
    const first = this.vertexCount;
    for (let k = 1; k <= rings; k++) {
      const q = (r * k) / rings;
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const x = cx + Math.cos(a) * q;
        const z = cz - Math.sin(a) * q;
        this.vertex(x, y, z, 0, ny, 0, x * s, -z * s);
      }
    }
    const tri = (a: number, b: number, c: number) => (up ? this.triangle(a, b, c) : this.triangle(a, c, b));
    for (let i = 0; i < seg; i++) tri(centre, first + i, first + i + 1);
    for (let k = 1; k < rings; k++) {
      for (let i = 0; i < seg; i++) {
        const a = first + (k - 1) * (seg + 1) + i;
        const b = a + seg + 1;
        tri(a, b, b + 1);
        tri(a, b + 1, a + 1);
      }
    }
  }

  /**
   * Parametric surface. `fn(u, v)` returns a point; the surface faces dP/du x dP/dv.
   * Normals come from central differences, so any smooth shape shades correctly.
   * `uv` is the size of the texture window, followed by its corner; `map` places the texture freely.
   */
  surface(
    nu: number,
    nv: number,
    fn: (u: number, v: number) => V3,
    options: { uv?: readonly [number, number, number?, number?]; map?: (u: number, v: number) => V2; flip?: boolean } = {},
  ): void {
    const first = this.vertexCount;
    const [su, sv, u0 = 0, v0 = 0] = options.uv ?? [1, 1];
    const e = 1e-3;
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      for (let i = 0; i <= nu; i++) {
        const u = i / nu;
        const p = fn(u, v);
        const a = sub(fn(Math.min(1, u + e), v), fn(Math.max(0, u - e), v));
        const b = sub(fn(u, Math.min(1, v + e)), fn(u, Math.max(0, v - e)));
        let n = normalize(cross(a, b));
        if (options.flip) n = [-n[0], -n[1], -n[2]];
        const [s, t] = options.map?.(u, v) ?? [u0 + u * su, v0 + v * sv];
        this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], s, t);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = first + j * (nu + 1) + i;
        const b = a + nu + 1;
        if (options.flip) {
          this.triangle(a, b + 1, a + 1);
          this.triangle(a, b, b + 1);
        } else {
          this.triangle(a, a + 1, b + 1);
          this.triangle(a, b + 1, b);
        }
      }
    }
  }

  /**
   * Box with rounded edges. `puff` pushes the middle of the x, y and z faces outwards,
   * which turns the box into a cushion.
   */
  roundedBox(
    cx: number,
    cy: number,
    cz: number,
    w: number,
    h: number,
    d: number,
    r: number,
    options: { corner?: number; mid?: number; puff?: V3; skip?: number; warp?: (p: V3, n: V3) => V3 } = {},
  ): void {
    const { corner = 3, puff = [0, 0, 0], skip = 0, warp } = options;
    const firstVertex = this.vertexCount;
    const firstIndex = this.index.length;
    const half: V3 = [w / 2, h / 2, d / 2];
    const radius = Math.min(r, half[0], half[1], half[2]);
    const stops = (size: number): number[] => {
      const mid = options.mid ?? Math.max(1, Math.ceil((size * 2) / this.cell));
      const out: number[] = [];
      for (let i = 0; i <= corner; i++) out.push(-size + radius * (1 - Math.cos((i / corner) * (Math.PI / 2))));
      for (let i = 1; i < mid; i++) out.push(-size + radius + ((2 * size - 2 * radius) * i) / mid);
      for (let i = corner; i >= 0; i--) out.push(size - radius * (1 - Math.cos((i / corner) * (Math.PI / 2))));
      return out;
    };
    const faces: [number, number, number, number, number][] = [
      // axis, sign, u axis, v axis, face bit
      [2, 1, 0, 1, FACE.pz],
      [2, -1, 0, 1, FACE.nz],
      [0, 1, 2, 1, FACE.px],
      [0, -1, 2, 1, FACE.nx],
      [1, 1, 0, 2, FACE.py],
      [1, -1, 0, 2, FACE.ny],
    ];
    const s = this.uvScale;
    for (const [axis, sign, ua, va, bit] of faces) {
      if (skip & bit) continue;
      const us = stops(half[ua]);
      const vs = stops(half[va]);
      const first = this.vertexCount;
      for (const v of vs) {
        for (const u of us) {
          const p = [0, 0, 0];
          p[axis] = sign * half[axis];
          p[ua] = u;
          p[va] = v;
          const q = p.map((value, k) => Math.max(-half[k] + radius, Math.min(half[k] - radius, value)));
          let n = normalize([p[0] - q[0], p[1] - q[1], p[2] - q[2]]);
          if (radius < 1e-6) {
            const flat = [0, 0, 0];
            flat[axis] = sign;
            n = [flat[0], flat[1], flat[2]];
          }
          const pos = [q[0] + n[0] * radius, q[1] + n[1] * radius, q[2] + n[2] * radius];
          const amount = puff[axis];
          if (amount) {
            const a = u / half[ua];
            const b = v / half[va];
            const fa = 1 - a * a;
            const fb = 1 - b * b;
            pos[axis] += sign * amount * fa * fb;
            const lean = [0, 0, 0];
            const facing = Math.abs(n[axis]);
            lean[ua] = ((2 * a * fb * amount) / half[ua]) * facing;
            lean[va] = ((2 * b * fa * amount) / half[va]) * facing;
            n = normalize([n[0] + lean[0], n[1] + lean[1], n[2] + lean[2]]);
          }
          const at = warp ? warp([pos[0], pos[1], pos[2]], n) : pos;
          this.vertex(cx + at[0], cy + at[1], cz + at[2], n[0], n[1], n[2], (u + half[ua]) * s, (v + half[va]) * s);
        }
      }
      // Winding depends on whether (u, v, axis * sign) is right-handed.
      const e = (k: number): V3 => [k === 0 ? 1 : 0, k === 1 ? 1 : 0, k === 2 ? 1 : 0];
      const outward = dot(cross(e(ua), e(va)), e(axis)) * sign > 0;
      const columns = us.length;
      for (let j = 0; j < vs.length - 1; j++) {
        for (let i = 0; i < columns - 1; i++) {
          const a = first + j * columns + i;
          const b = a + columns;
          if (outward) {
            this.triangle(a, a + 1, b + 1);
            this.triangle(a, b + 1, b);
          } else {
            this.triangle(a, b + 1, a + 1);
            this.triangle(a, b, b + 1);
          }
        }
      }
    }
    if (warp) this.smooth(firstVertex, firstIndex);
  }

  /** Recomputes smooth normals for the triangles added since `firstIndex`. */
  smooth(firstVertex: number, firstIndex: number): void {
    const { position: p, normal, index } = this;
    // Vertices of neighbouring faces that share a place also share their normal.
    const groups = new Map<string, number[]>();
    const keys: string[] = [];
    for (let i = firstVertex; i < this.vertexCount; i++) {
      const key = `${Math.round(p[i * 3] * 5e3)},${Math.round(p[i * 3 + 1] * 5e3)},${Math.round(p[i * 3 + 2] * 5e3)}`;
      keys.push(key);
      if (!groups.has(key)) groups.set(key, [0, 0, 0]);
    }
    for (let t = firstIndex; t < index.length; t += 3) {
      const [a, b, c] = [index[t], index[t + 1], index[t + 2]];
      const at = (i: number): V3 => [p[i * 3], p[i * 3 + 1], p[i * 3 + 2]];
      const n = cross(sub(at(b), at(a)), sub(at(c), at(a)));
      for (const i of [a, b, c]) {
        const sum = groups.get(keys[i - firstVertex])!;
        for (let k = 0; k < 3; k++) sum[k] += n[k];
      }
    }
    for (let i = firstVertex; i < this.vertexCount; i++) {
      const sum = groups.get(keys[i - firstVertex])!;
      const n = normalize([sum[0], sum[1], sum[2]]);
      for (let k = 0; k < 3; k++) normal[i * 3 + k] = n[k];
    }
  }

  /** Round bar through a list of points. */
  tube(points: readonly V3[], r: number, seg = 8, caps = true): void {
    const first = this.vertexCount;
    let side: V3 = [1, 0, 0];
    points.forEach((p, k) => {
      const ahead = points[Math.min(points.length - 1, k + 1)];
      const behind = points[Math.max(0, k - 1)];
      const dir = normalize(sub(ahead, behind));
      if (Math.abs(dot(dir, side)) > 0.95) side = Math.abs(dir[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0];
      const up = normalize(cross(dir, side));
      side = normalize(cross(up, dir));
      for (let i = 0; i <= seg; i++) {
        const a = (i / seg) * Math.PI * 2;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const n: V3 = [side[0] * c + up[0] * s, side[1] * c + up[1] * s, side[2] * c + up[2] * s];
        this.vertex(p[0] + n[0] * r, p[1] + n[1] * r, p[2] + n[2] * r, n[0], n[1], n[2], i / seg, k);
      }
    });
    for (let k = 0; k < points.length - 1; k++) {
      for (let i = 0; i < seg; i++) {
        const a = first + k * (seg + 1) + i;
        const b = a + seg + 1;
        this.triangle(a, a + 1, b + 1);
        this.triangle(a, b + 1, b);
      }
    }
    if (!caps) return;
    for (const end of [0, points.length - 1]) {
      const p = points[end];
      const q = points[end === 0 ? 1 : end - 1];
      const n = normalize(sub(p, q));
      const centre = this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], 0, 0);
      const ring: number[] = [];
      for (let i = 0; i <= seg; i++) {
        const id = (first + end * (seg + 1) + i) * 3;
        // Ring positions are already transformed, so they are copied, not re-added.
        const copy = this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], 0, 0);
        this.position[copy * 3] = this.position[id];
        this.position[copy * 3 + 1] = this.position[id + 1];
        this.position[copy * 3 + 2] = this.position[id + 2];
        ring.push(copy);
      }
      for (let i = 0; i < seg; i++) {
        if (end === 0) this.triangle(centre, ring[i + 1], ring[i]);
        else this.triangle(centre, ring[i], ring[i + 1]);
      }
    }
  }

  /**
   * Extrudes a polygon drawn in the XY plane from `z0` to `z1`.
   * Points run counter-clockwise when seen from +z.
   */
  prism(points: readonly V2[], z0: number, z1: number, options: { back?: boolean; sides?: boolean } = {}): void {
    const { back = false, sides = true } = options;
    const s = this.uvScale;
    const contour = points.map(([x, y]) => new Vector2(x, y));
    if (ShapeUtils.area(contour) < 0) contour.reverse();
    const triangles = ShapeUtils.triangulateShape(contour, []);
    const front = contour.map((p) => this.vertex(p.x, p.y, z1, 0, 0, 1, p.x * s, p.y * s));
    for (const [a, b, c] of triangles) this.triangle(front[a], front[b], front[c]);
    if (back) {
      const rear = contour.map((p) => this.vertex(p.x, p.y, z0, 0, 0, -1, -p.x * s, p.y * s));
      for (const [a, b, c] of triangles) this.triangle(rear[a], rear[c], rear[b]);
    }
    if (!sides) return;
    contour.forEach((p, i) => {
      const q = contour[(i + 1) % contour.length];
      const n = normalize([q.y - p.y, p.x - q.x, 0]);
      const l = p.distanceTo(q);
      const a = this.vertex(p.x, p.y, z0, n[0], n[1], 0, 0, 0);
      const b = this.vertex(q.x, q.y, z0, n[0], n[1], 0, l * s, 0);
      const c = this.vertex(q.x, q.y, z1, n[0], n[1], 0, l * s, (z1 - z0) * s);
      const d = this.vertex(p.x, p.y, z1, n[0], n[1], 0, 0, (z1 - z0) * s);
      this.triangle(a, b, c);
      this.triangle(a, c, d);
    });
  }

  toArrays(): MeshArrays {
    const attribute = (name: string, size: number, data: readonly number[]) => ({ name, size, data: new Float32Array(data) });
    return {
      attributes: [
        attribute('position', 3, this.position),
        attribute('normal', 3, this.normal),
        attribute('uv', 2, this.uv),
        ...[...this.extras].map(([name, extra]) => attribute(name, extra.size, extra.data)),
      ],
      index: new Uint32Array(this.index),
    };
  }

  toGeometry(): BufferGeometry {
    return geometryFrom(this.toArrays());
  }
}

/** Finished vertices in a form that can be handed from one thread to another. */
export interface MeshArrays {
  attributes: { name: string; size: number; data: Float32Array<ArrayBuffer> }[];
  index: Uint32Array<ArrayBuffer>;
}

export function geometryFrom({ attributes, index }: MeshArrays): BufferGeometry {
  const geometry = new BufferGeometry();
  for (const { name, size, data } of attributes) geometry.setAttribute(name, new BufferAttribute(data, size));
  geometry.setIndex(new BufferAttribute(index, 1));
  return geometry;
}

/** Small deterministic random generator, so every build of the scene is identical. */
export function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
