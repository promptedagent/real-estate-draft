// Ray tracing against a fixed set of triangles. Everything lives in shared memory, so all
// worker threads of the light bake read the same copy.

export interface BvhData {
  /** Eight values per node: min xyz, first child or triangle, max xyz, triangle count. */
  nodes: SharedArrayBuffer;
  /** Nine values per triangle in leaf order: corner and two edges. */
  triangles: SharedArrayBuffer;
  /** Original number of every triangle in leaf order. */
  ids: SharedArrayBuffer;
}

const BINS = 16;
const LEAF = 4;

/** `source` holds nine coordinates per triangle. */
export function buildBvh(source: Float32Array): BvhData {
  const count = source.length / 9;
  const lo = new Float32Array(count * 3);
  const hi = new Float32Array(count * 3);
  const mid = new Float32Array(count * 3);
  for (let t = 0; t < count; t++) {
    for (let k = 0; k < 3; k++) {
      const [a, b, c] = [source[t * 9 + k], source[t * 9 + 3 + k], source[t * 9 + 6 + k]];
      lo[t * 3 + k] = Math.min(a, b, c);
      hi[t * 3 + k] = Math.max(a, b, c);
      mid[t * 3 + k] = (lo[t * 3 + k] + hi[t * 3 + k]) / 2;
    }
  }
  const order = Uint32Array.from({ length: count }, (_, i) => i);
  const buffer = new ArrayBuffer(count * 2 * 32);
  const f = new Float32Array(buffer);
  const n = new Int32Array(buffer);
  let used = 1;

  const area = (b: Float64Array, at: number): number => {
    const [x, y, z] = [b[at + 3] - b[at], b[at + 4] - b[at + 1], b[at + 5] - b[at + 2]];
    return x < 0 ? 0 : x * y + y * z + z * x;
  };
  const grow = (b: Float64Array, at: number, t: number): void => {
    for (let k = 0; k < 3; k++) {
      if (lo[t * 3 + k] < b[at + k]) b[at + k] = lo[t * 3 + k];
      if (hi[t * 3 + k] > b[at + 3 + k]) b[at + 3 + k] = hi[t * 3 + k];
    }
  };
  const empty = (b: Float64Array): void => {
    for (let i = 0; i < b.length; i += 6) b.set([Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity], i);
  };
  const bins = new Float64Array(BINS * 6);
  const counts = new Uint32Array(BINS);
  const left = new Float64Array(6);
  const leftCost = new Float64Array(BINS);
  const box = new Float64Array(6);

  const stack: [number, number, number][] = [[0, 0, count]];
  while (stack.length) {
    const [node, from, size] = stack.pop()!;
    empty(box);
    const cl = [Infinity, Infinity, Infinity];
    const ch = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < from + size; i++) {
      const t = order[i];
      grow(box, 0, t);
      for (let k = 0; k < 3; k++) {
        cl[k] = Math.min(cl[k], mid[t * 3 + k]);
        ch[k] = Math.max(ch[k], mid[t * 3 + k]);
      }
    }
    f.set([box[0], box[1], box[2]], node * 8);
    f.set([box[3], box[4], box[5]], node * 8 + 4);
    let best = size * area(box, 0);
    let axis = -1;
    let split = 0;
    if (size > LEAF) {
      for (let k = 0; k < 3; k++) {
        const span = ch[k] - cl[k];
        if (span < 1e-6) continue;
        empty(bins);
        counts.fill(0);
        for (let i = from; i < from + size; i++) {
          const t = order[i];
          const b = Math.min(BINS - 1, Math.floor(((mid[t * 3 + k] - cl[k]) / span) * BINS));
          counts[b]++;
          grow(bins, b * 6, t);
        }
        empty(left);
        let sum = 0;
        const merge = (b: number) => {
          for (let j = 0; j < 3; j++) {
            left[j] = Math.min(left[j], bins[b * 6 + j]);
            left[j + 3] = Math.max(left[j + 3], bins[b * 6 + 3 + j]);
          }
          sum += counts[b];
        };
        for (let b = 0; b < BINS - 1; b++) {
          merge(b);
          leftCost[b] = sum * area(left, 0);
        }
        empty(left);
        sum = 0;
        for (let b = BINS - 1; b > 0; b--) {
          merge(b);
          const cost = leftCost[b - 1] + sum * area(left, 0);
          if (cost < best && sum > 0 && sum < size) [best, axis, split] = [cost, k, b];
        }
      }
    }
    if (axis < 0 && size > 32) {
      // Everything overlaps: halve it, so leaves stay small.
      axis = [0, 1, 2].reduce((a, k) => (ch[k] - cl[k] > ch[a] - cl[a] ? k : a));
      split = -1;
    }
    if (axis < 0) {
      n[node * 8 + 3] = from;
      n[node * 8 + 7] = size;
      continue;
    }
    let i = from;
    if (split < 0) {
      order.subarray(from, from + size).sort((a, b) => mid[a * 3 + axis] - mid[b * 3 + axis]);
      i = from + (size >> 1);
    } else {
      let j = from + size - 1;
      const span = ch[axis] - cl[axis];
      while (i <= j) {
        const b = Math.min(BINS - 1, Math.floor(((mid[order[i] * 3 + axis] - cl[axis]) / span) * BINS));
        if (b < split) i++;
        else {
          [order[i], order[j]] = [order[j], order[i]];
          j--;
        }
      }
    }
    const child = used;
    used += 2;
    n[node * 8 + 3] = child;
    n[node * 8 + 7] = 0;
    stack.push([child, from, i - from], [child + 1, i, from + size - i]);
  }

  const nodes = new SharedArrayBuffer(used * 32);
  new Uint8Array(nodes).set(new Uint8Array(buffer, 0, used * 32));
  const triangles = new SharedArrayBuffer(count * 36);
  const tri = new Float32Array(triangles);
  const ids = new SharedArrayBuffer(count * 4);
  new Uint32Array(ids).set(order);
  for (let i = 0; i < count; i++) {
    const s = order[i] * 9;
    for (let k = 0; k < 3; k++) {
      tri[i * 9 + k] = source[s + k];
      tri[i * 9 + 3 + k] = source[s + 3 + k] - source[s + k];
      tri[i * 9 + 6 + k] = source[s + 6 + k] - source[s + k];
    }
  }
  return { nodes, triangles, ids };
}

export class Tracer {
  /** Result of the last hit: distance, triangle, weights of its second and third corner. */
  t = 0;
  id = -1;
  u = 0;
  v = 0;
  /** The ray met the rear side. */
  back = false;
  /** Unit normal of the triangle. */
  nx = 0;
  ny = 0;
  nz = 0;
  private readonly f: Float32Array;
  private readonly n: Int32Array;
  private readonly tri: Float32Array;
  private readonly ids: Uint32Array;
  private readonly stack = new Int32Array(128);

  constructor(data: BvhData) {
    this.f = new Float32Array(data.nodes);
    this.n = new Int32Array(data.nodes);
    this.tri = new Float32Array(data.triangles);
    this.ids = new Uint32Array(data.ids);
  }

  /** Nearest hit, or any hit when `any` is set. */
  trace(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number, any = false): boolean {
    const { f, n, tri, stack } = this;
    const ix = 1 / (dx || 1e-12);
    const iy = 1 / (dy || 1e-12);
    const iz = 1 / (dz || 1e-12);
    let best = max;
    let hit = -1;
    let bu = 0;
    let bv = 0;
    let sp = 0;
    let node = 0;
    for (;;) {
      const at = node * 8;
      const size = n[at + 7];
      if (size > 0) {
        const first = n[at + 3];
        for (let i = first; i < first + size; i++) {
          const o = i * 9;
          const e1x = tri[o + 3];
          const e1y = tri[o + 4];
          const e1z = tri[o + 5];
          const e2x = tri[o + 6];
          const e2y = tri[o + 7];
          const e2z = tri[o + 8];
          const px = dy * e2z - dz * e2y;
          const py = dz * e2x - dx * e2z;
          const pz = dx * e2y - dy * e2x;
          const det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-12 && det < 1e-12) continue;
          const inv = 1 / det;
          const sx = ox - tri[o];
          const sy = oy - tri[o + 1];
          const sz = oz - tri[o + 2];
          const u = (sx * px + sy * py + sz * pz) * inv;
          if (u < -1e-6 || u > 1.000001) continue;
          const qx = sy * e1z - sz * e1y;
          const qy = sz * e1x - sx * e1z;
          const qz = sx * e1y - sy * e1x;
          const v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < -1e-6 || u + v > 1.000001) continue;
          const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (t > 1e-6 && t < best) {
            if (any) return true;
            best = t;
            hit = i;
            bu = u;
            bv = v;
          }
        }
      } else {
        const a = n[at + 3];
        const p = a * 8;
        let x0 = (f[p] - ox) * ix;
        let x1 = (f[p + 4] - ox) * ix;
        let y0 = (f[p + 1] - oy) * iy;
        let y1 = (f[p + 5] - oy) * iy;
        let z0 = (f[p + 2] - oz) * iz;
        let z1 = (f[p + 6] - oz) * iz;
        const an = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
        const af = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best);
        const q = p + 8;
        x0 = (f[q] - ox) * ix;
        x1 = (f[q + 4] - ox) * ix;
        y0 = (f[q + 1] - oy) * iy;
        y1 = (f[q + 5] - oy) * iy;
        z0 = (f[q + 2] - oz) * iz;
        z1 = (f[q + 6] - oz) * iz;
        const bn = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
        const bf = Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best);
        if (an <= af) {
          if (bn <= bf) {
            if (an <= bn) {
              stack[sp++] = a + 1;
              node = a;
            } else {
              stack[sp++] = a;
              node = a + 1;
            }
          } else node = a;
          continue;
        }
        if (bn <= bf) {
          node = a + 1;
          continue;
        }
      }
      if (sp === 0) break;
      node = stack[--sp];
    }
    if (hit < 0) return false;
    const o = hit * 9;
    const nx = tri[o + 4] * tri[o + 8] - tri[o + 5] * tri[o + 7];
    const ny = tri[o + 5] * tri[o + 6] - tri[o + 3] * tri[o + 8];
    const nz = tri[o + 3] * tri[o + 7] - tri[o + 4] * tri[o + 6];
    const l = Math.hypot(nx, ny, nz) || 1;
    this.t = best;
    this.id = this.ids[hit];
    this.u = bu;
    this.v = bv;
    this.nx = nx / l;
    this.ny = ny / l;
    this.nz = nz / l;
    this.back = nx * dx + ny * dy + nz * dz > 0;
    return true;
  }
}
