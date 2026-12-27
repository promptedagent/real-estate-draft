import { parentPort, workerData } from 'node:worker_threads';
import { roomAt } from '../../src/three/interior/plan.ts';
import { Tracer, type BvhData } from './bvh.ts';

// One thread of the light bake. Points are texels of the light atlas followed by vertices.
// All amounts are light divided by pi, so `colour * light` is what leaves a matt surface.

/** What a ray finds on a triangle. */
export const KIND = { atlas: 0, vertex: 1, mirror: 2, flat: 3 } as const;
/** Values per chart: corner, two edges, normal, size in texels, first point, place in the atlas. */
export const CHART = 17;
/** Values per lamp: shape, colour by day, colour by night, then position data from `LAMP_AT`. */
export const LAMP = 17;
export const LAMP_AT = 7;
export const SHAPE = { spot: 0, strip: 1, globe: 2 } as const;
/** Values per portal: corner, two edges, outward direction. */
export const PORTAL = 12;

export interface Job {
  bvh: BvhData;
  /** Uint8, KIND of every triangle. */
  kind: SharedArrayBuffer;
  /** Float32, six per triangle: atlas places in texels, vertex numbers, or a fixed glow. */
  ref: SharedArrayBuffer;
  charts: Float64Array;
  /** Uint16, chart of every texel point. */
  owner: SharedArrayBuffer;
  /** Float32, positions and normals of the vertex points. */
  position: SharedArrayBuffer;
  normal: SharedArrayBuffer;
  lamps: Float64Array;
  portals: Float64Array;
  /** Sheer cloth: corner and two edges each. */
  veils: Float64Array;
  sun: readonly [number, number, number];
  atlas: number;
  texels: number;
  points: number;
  /** Float32, seven per point: lamps by day, lamps by night, share of the sun. */
  direct: SharedArrayBuffer;
  /** Float32, nine per point: day, night, noise of both, share of rays that started in the open. */
  gather: SharedArrayBuffer;
  /** Float32, light sent out by day and night: atlas texels, then vertices. */
  glow: SharedArrayBuffer;
  /** Int32, next point to work on. */
  counter: SharedArrayBuffer;
}

export type Task = { pass: 'direct' } | { pass: 'gather'; rays: number; portalRays: number } | { pass: 'open'; rays: number; from: number; to: number; reach: number } | { pass: 'stop' };

const CHUNK = 256;
const LIFT = 0.0012;
const TURN = Math.PI * 2;

const clamp = (x: number, a: number, b: number): number => (x < a ? a : x > b ? b : x);
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const fract = (x: number): number => x - Math.floor(x);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

// The sky of `src/three/materials/atmosphere.ts`, one row for red, green and blue each.
/** Horizon far from and near the sun, the same a little higher, half way up, overhead. */
const DAY = [[1.1, 1.34, 0.98, 1.12, 0.56, 0.2], [0.8, 0.86, 0.82, 0.88, 0.68, 0.38], [0.6, 0.46, 0.72, 0.64, 0.86, 0.7]] as const;
/** Horizon, above it, overhead. */
const NIGHT = [[0.052, 0.018, 0.005], [0.088, 0.04, 0.013], [0.158, 0.104, 0.044]] as const;
const GROUND = [0.335, 0.265, 0.2, 0.021, 0.02, 0.024] as const;
/** The moon as it stands during the tour. */
const MOON = [0.2375, 0.1908, 0.9525] as const;
const hash = (i: number, k: number): number => {
  let h = Math.imul(i ^ (k * 0x9e3779b1), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const mirrorBits = (n: number): number => {
  n = ((n << 16) | (n >>> 16)) >>> 0;
  n = (((n & 0x55555555) << 1) | ((n & 0xaaaaaaaa) >>> 1)) >>> 0;
  n = (((n & 0x33333333) << 2) | ((n & 0xcccccccc) >>> 2)) >>> 0;
  n = (((n & 0x0f0f0f0f) << 4) | ((n & 0xf0f0f0f0) >>> 4)) >>> 0;
  n = (((n & 0x00ff00ff) << 8) | ((n & 0xff00ff00) >>> 8)) >>> 0;
  return n / 4294967296;
};

function start(job: Job): void {
  const tracer = new Tracer(job.bvh);
  const kind = new Uint8Array(job.kind);
  const ref = new Float32Array(job.ref);
  const owner = new Uint16Array(job.owner);
  const position = new Float32Array(job.position);
  const normal = new Float32Array(job.normal);
  const direct = new Float32Array(job.direct);
  const gather = new Float32Array(job.gather);
  const glow = new Float32Array(job.glow);
  const counter = new Int32Array(job.counter);
  const { charts, lamps, portals, veils, sun, atlas, texels } = job;
  const vertexSlot = atlas * atlas;

  // The point in hand: place, normal, two directions along the surface, half a texel along each.
  let [px, py, pz, nx, ny, nz] = [0, 0, 0, 0, 0, 0];
  let [ax, ay, az, bx, by, bz] = [0, 0, 0, 0, 0, 0];
  // Place on the chart in texels; zero size for vertices.
  let [ix, iy, cw, ch, c0] = [0, 0, 0, 0, 0];

  function locate(i: number): void {
    if (i < texels) {
      c0 = owner[i] * CHART;
      cw = charts[c0 + 12];
      ch = charts[c0 + 13];
      const k = i - charts[c0 + 14];
      ix = k % cw;
      iy = Math.floor(k / cw);
      [nx, ny, nz] = [charts[c0 + 9], charts[c0 + 10], charts[c0 + 11]];
      onChart(0, 0);
    } else {
      cw = 0;
      const k = (i - texels) * 3;
      [px, py, pz] = [position[k], position[k + 1], position[k + 2]];
      [nx, ny, nz] = [normal[k], normal[k + 1], normal[k + 2]];
    }
    const sign = nz >= 0 ? 1 : -1;
    const a = -1 / (sign + nz);
    const b = nx * ny * a;
    [ax, ay, az] = [1 + sign * nx * nx * a, sign * b, -sign * nx];
    [bx, by, bz] = [b, sign + ny * ny * a, -ny];
  }

  /** Moves the point within its texel; edges stay a little inside the surface. */
  function onChart(jx: number, jy: number): void {
    const s = clamp(ix + jx, 0.12, cw - 1.12) / (cw - 1);
    const t = clamp(iy + jy, 0.12, ch - 1.12) / (ch - 1);
    px = charts[c0] + charts[c0 + 3] * s + charts[c0 + 6] * t;
    py = charts[c0 + 1] + charts[c0 + 4] * s + charts[c0 + 7] * t;
    pz = charts[c0 + 2] + charts[c0 + 5] * s + charts[c0 + 8] * t;
  }

  // Light arriving along the last ray, by day and by night.
  const seen = new Float64Array(6);

  function sky(x: number, y: number, z: number): void {
    if (y < 0) {
      // Paving and grass in the low sun, the moon and garden lamps by night.
      for (let k = 0; k < 6; k++) seen[k] = GROUND[k];
      return;
    }
    const toSun = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]);
    const toMoon = Math.max(0, x * MOON[0] + y * MOON[1] + z * MOON[2]);
    const side = (0.5 + (0.5 * (x * sun[0] + z * sun[2])) / ((Math.hypot(x, z) || 1) * Math.hypot(sun[0], sun[2]))) ** 2;
    const [a, b, c, d, e] = [smooth(0, 0.16, y), smooth(0.08, 0.4, y), smooth(0.28, 0.92, y), smooth(0, 0.3, y), smooth(0.18, 1, y)];
    const glare = toSun ** 6 * 0.26 + toSun ** 160 * 0.9;
    const halo = toMoon ** 22 * 0.085 + toMoon ** 380 * 0.26;
    for (let k = 0; k < 3; k++) {
      const [far, near, farHigh, nearHigh, middle, top] = DAY[k];
      const low = mix(mix(far, near, side), mix(farHigh, nearHigh, side), a);
      seen[k] = 0.78 * (mix(mix(low, middle, b), top, c) + [1, 0.62, 0.3][k] * glare);
      const [rim, dark, zenith] = NIGHT[k];
      seen[k + 3] = 0.78 * (mix(mix(rim, dark, d), zenith, e) + [0.44, 0.58, 0.88][k] * halo);
    }
  }

  /** Share of light that passes sheer cloth before distance `far`. */
  function throughVeils(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, far: number): number {
    for (let v = 0; v < veils.length; v += 9) {
      const [ux, uy, uz, wx, wy, wz] = [veils[v + 3], veils[v + 4], veils[v + 5], veils[v + 6], veils[v + 7], veils[v + 8]];
      const [mx, my, mz] = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx];
      const slope = mx * dx + my * dy + mz * dz;
      if (Math.abs(slope) < 1e-9) continue;
      const t = (mx * (veils[v] - ox) + my * (veils[v + 1] - oy) + mz * (veils[v + 2] - oz)) / slope;
      if (t <= 0 || t >= far) continue;
      const [qx, qy, qz] = [ox + dx * t - veils[v], oy + dy * t - veils[v + 1], oz + dz * t - veils[v + 2]];
      const s = (qx * ux + qy * uy + qz * uz) / (ux * ux + uy * uy + uz * uz);
      const r = (qx * wx + qy * wy + qz * wz) / (wx * wx + wy * wy + wz * wz);
      if (s >= 0 && s <= 1 && r >= 0 && r <= 1) return 0.42;
    }
    return 1;
  }

  /** Light sent back by the surface that was hit. */
  function surface(): void {
    const id = tracer.id;
    const r = id * 6;
    const what = kind[id];
    // Behind a surface, or lost between two facing mirrors.
    if (tracer.back || what === KIND.mirror) {
      seen.fill(0);
      return;
    }
    if (what === KIND.flat) {
      for (let k = 0; k < 3; k++) {
        seen[k] = ref[r + k];
        seen[k + 3] = ref[r + k] * 0.06;
      }
      return;
    }
    const [u, v] = [tracer.u, tracer.v];
    const w = 1 - u - v;
    if (what === KIND.atlas) {
      const x = clamp(Math.floor(ref[r] * w + ref[r + 2] * u + ref[r + 4] * v), 0, atlas - 1);
      const y = clamp(Math.floor(ref[r + 1] * w + ref[r + 3] * u + ref[r + 5] * v), 0, atlas - 1);
      const s = (y * atlas + x) * 6;
      for (let k = 0; k < 6; k++) seen[k] = glow[s + k];
      return;
    }
    const [a, b, c] = [(vertexSlot + ref[r]) * 6, (vertexSlot + ref[r + 1]) * 6, (vertexSlot + ref[r + 2]) * 6];
    for (let k = 0; k < 6; k++) seen[k] = glow[a + k] * w + glow[b + k] * u + glow[c + k] * v;
  }

  /** Windows whose light is sampled directly from this point, as bits. */
  function windowsFor(): number {
    const room = roomAt(px + nx * 0.03, pz + nz * 0.03);
    const wanted = room === 'living' || room === 'kitchen' || room === 'hall' ? 0b0011 : room === 'bed1' ? 0b0100 : room === 'bed2' ? 0b1000 : 0;
    let mask = 0;
    for (let k = 0; k * PORTAL < portals.length; k++) {
      const p = k * PORTAL;
      const out = (px - portals[p]) * portals[p + 9] + (py - portals[p + 1]) * portals[p + 10] + (pz - portals[p + 2]) * portals[p + 11];
      if (wanted & (1 << k) && out < -0.3) mask |= 1 << k;
    }
    return mask;
  }

  /** Distance at which a ray leaves through window `k`, or Infinity. */
  function crossing(k: number, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): number {
    const p = k * PORTAL;
    const out = dx * portals[p + 9] + dy * portals[p + 10] + dz * portals[p + 11];
    if (out <= 1e-6) return Infinity;
    const [rx, ry, rz] = [portals[p] - ox, portals[p + 1] - oy, portals[p + 2] - oz];
    const t = (rx * portals[p + 9] + ry * portals[p + 10] + rz * portals[p + 11]) / out;
    if (t <= 0) return Infinity;
    const [qx, qy, qz] = [dx * t - rx, dy * t - ry, dz * t - rz];
    const [ux, uy, uz, vx, vy, vz] = [portals[p + 3], portals[p + 4], portals[p + 5], portals[p + 6], portals[p + 7], portals[p + 8]];
    const s = (qx * ux + qy * uy + qz * uz) / (ux * ux + uy * uy + uz * uz);
    const r = (qx * vx + qy * vy + qz * vz) / (vx * vx + vy * vy + vz * vz);
    return s >= 0 && s <= 1 && r >= 0 && r <= 1 ? t : Infinity;
  }

  /** Follows a ray into `seen`. False when it started behind a surface. */
  function follow(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, mask: number): boolean {
    let tint = 1;
    for (let mirrors = 0; ; mirrors++) {
      const hit = tracer.trace(ox, oy, oz, dx, dy, dz, 1e4);
      const far = hit ? tracer.t : 1e4;
      if (hit && tracer.back && mirrors === 0) return false;
      if (mask && mirrors === 0) {
        for (let k = 0; k < 4; k++) {
          if (mask & (1 << k) && crossing(k, ox, oy, oz, dx, dy, dz) <= far) {
            seen.fill(0);
            return true;
          }
        }
      }
      tint *= throughVeils(ox, oy, oz, dx, dy, dz, far);
      if (hit && kind[tracer.id] === KIND.mirror && mirrors < 3) {
        tint *= ref[tracer.id * 6];
        const { nx: mx, ny: my, nz: mz } = tracer;
        const turn = 2 * (dx * mx + dy * my + dz * mz);
        [ox, oy, oz] = [ox + dx * far, oy + dy * far, oz + dz * far];
        [dx, dy, dz] = [dx - turn * mx, dy - turn * my, dz - turn * mz];
        const side = turn < 0 ? LIFT : -LIFT;
        [ox, oy, oz] = [ox + mx * side, oy + my * side, oz + mz * side];
        continue;
      }
      if (hit) surface();
      else sky(dx, dy, dz);
      if (tint !== 1) for (let k = 0; k < 6; k++) seen[k] *= tint;
      return true;
    }
  }

  const luminance = (k: number): number => seen[k] * 0.2126 + seen[k + 1] * 0.7152 + seen[k + 2] * 0.0722;

  // Spherical rectangle after Urena, Fajardo and King (2013): even samples of a window as it
  // appears from one point, which keeps the light near large glazing free of noise.
  const q = { x0: 0, x1: 0, y0: 0, y1: 0, z0: 0, ux: 0, uy: 0, uz: 0, vx: 0, vy: 0, vz: 0, wx: 0, wy: 0, wz: 0, b0: 0, b1: 0, k: 0, size: 0 };
  function frameWindow(k: number): number {
    const p = k * PORTAL;
    const lu = Math.hypot(portals[p + 3], portals[p + 4], portals[p + 5]);
    const lv = Math.hypot(portals[p + 6], portals[p + 7], portals[p + 8]);
    [q.ux, q.uy, q.uz] = [portals[p + 3] / lu, portals[p + 4] / lu, portals[p + 5] / lu];
    [q.vx, q.vy, q.vz] = [portals[p + 6] / lv, portals[p + 7] / lv, portals[p + 8] / lv];
    let [wx, wy, wz] = [q.uy * q.vz - q.uz * q.vy, q.uz * q.vx - q.ux * q.vz, q.ux * q.vy - q.uy * q.vx];
    const [dx, dy, dz] = [portals[p] - px, portals[p + 1] - py, portals[p + 2] - pz];
    let z = dx * wx + dy * wy + dz * wz;
    if (z > 0) [z, wx, wy, wz] = [-z, -wx, -wy, -wz];
    [q.z0, q.wx, q.wy, q.wz] = [z, wx, wy, wz];
    q.x0 = dx * q.ux + dy * q.uy + dz * q.uz;
    q.y0 = dx * q.vx + dy * q.vy + dz * q.vz;
    q.x1 = q.x0 + lu;
    q.y1 = q.y0 + lv;
    // Unit normals of the four side planes; only the parts that are used below.
    const n0 = 1 / Math.hypot(z, q.y0);
    const n1 = 1 / Math.hypot(z, q.x1);
    const n2 = 1 / Math.hypot(z, q.y1);
    const n3 = 1 / Math.hypot(z, q.x0);
    const [n0z, n1z, n2z, n3z] = [-q.y0 * n0, q.x1 * n1, q.y1 * n2, -q.x0 * n3];
    const angle = (a: number) => Math.acos(clamp(a, -1, 1));
    const g0 = angle(-n0z * n1z);
    const g1 = angle(-n1z * n2z);
    const g2 = angle(-n2z * n3z);
    const g3 = angle(-n3z * n0z);
    q.b0 = n0z;
    q.b1 = n2z;
    q.k = TURN - g2 - g3;
    q.size = g0 + g1 - q.k;
    return q.size;
  }
  const way = new Float64Array(3);
  function throughWindow(u: number, v: number): void {
    const au = u * q.size + q.k;
    const fu = (Math.cos(au) * q.b0 - q.b1) / Math.sin(au);
    const cu = clamp((fu > 0 ? 1 : -1) / Math.sqrt(fu * fu + q.b0 * q.b0), -1, 1);
    const xu = clamp(-(cu * q.z0) / Math.max(1e-7, Math.sqrt(1 - cu * cu)), q.x0, q.x1);
    const d2 = xu * xu + q.z0 * q.z0;
    const h0 = q.y0 / Math.sqrt(d2 + q.y0 * q.y0);
    const h1 = q.y1 / Math.sqrt(d2 + q.y1 * q.y1);
    const hv = h0 + v * (h1 - h0);
    const yv = hv * hv < 1 - 1e-6 ? (hv * Math.sqrt(d2)) / Math.sqrt(1 - hv * hv) : q.y1;
    const l = 1 / Math.sqrt(d2 + yv * yv);
    way[0] = (xu * q.ux + yv * q.vx + q.z0 * q.wx) * l;
    way[1] = (xu * q.uy + yv * q.vy + q.z0 * q.wy) * l;
    way[2] = (xu * q.uz + yv * q.vz + q.z0 * q.wz) * l;
  }

  const sum = new Float64Array(6);
  const part = new Float64Array(6);

  function gatherAt(i: number, rays: number, portalRays: number): void {
    locate(i);
    const mask = windowsFor();
    const [r1, r2, r3, r4] = [hash(i, 1), hash(i, 2), hash(i, 3), hash(i, 4)];
    sum.fill(0);
    let open = 0;
    let [sd, sn] = [0, 0];
    for (let k = 0; k < rays; k++) {
      const u = fract((k + 0.5) / rays + r1);
      const a = TURN * fract(mirrorBits(k) + r2);
      const r = Math.sqrt(u);
      const [lx, ly, lz] = [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)];
      if (cw) onChart((fract(0.7548776662 * k + r3) - 0.5) * 0.9, (fract(0.569840291 * k + r4) - 0.5) * 0.9);
      if (!follow(px + nx * LIFT, py + ny * LIFT, pz + nz * LIFT, ax * lx + bx * ly + nx * lz, ay * lx + by * ly + ny * lz, az * lx + bz * ly + nz * lz, mask)) continue;
      open++;
      for (let c = 0; c < 6; c++) sum[c] += seen[c];
      const [ld, ln] = [luminance(0), luminance(3)];
      sd += ld * ld;
      sn += ln * ln;
    }
    const g = i * 9;
    const scale = 1 / Math.max(1, open);
    for (let c = 0; c < 6; c++) sum[c] *= scale;
    const mean = (c: number) => sum[c] * 0.2126 + sum[c + 1] * 0.7152 + sum[c + 2] * 0.0722;
    let noiseDay = Math.max(0, sd * scale - mean(0) ** 2) * scale;
    let noiseNight = Math.max(0, sn * scale - mean(3) ** 2) * scale;
    if (cw) onChart(0, 0);

    for (let k = 0; k < 4 && open > 0; k++) {
      if (!(mask & (1 << k))) continue;
      const size = frameWindow(k);
      if (!(size > 1e-6)) continue;
      part.fill(0);
      let started = 0;
      let [pd, pn] = [0, 0];
      for (let j = 0; j < portalRays; j++) {
        if (cw) onChart((fract(0.7548776662 * j + r4) - 0.5) * 0.9, (fract(0.569840291 * j + r3) - 0.5) * 0.9);
        throughWindow(fract((j + 0.5) / portalRays + r3), fract(mirrorBits(j) + r4));
        const cos = way[0] * nx + way[1] * ny + way[2] * nz;
        started++;
        if (cos <= 0) continue;
        const [ox, oy, oz] = [px + nx * LIFT, py + ny * LIFT, pz + nz * LIFT];
        const edge = crossing(k, ox, oy, oz, way[0], way[1], way[2]);
        const hit = tracer.trace(ox, oy, oz, way[0], way[1], way[2], 1e4);
        const far = hit ? tracer.t : 1e4;
        if (hit && tracer.back && far < 0.05) {
          started--;
          continue;
        }
        if (far < edge || edge === Infinity) continue;
        if (hit) surface();
        else sky(way[0], way[1], way[2]);
        const share = cos * throughVeils(ox, oy, oz, way[0], way[1], way[2], far);
        for (let c = 0; c < 6; c++) part[c] += seen[c] * share;
        const [ld, ln] = [luminance(0) * share, luminance(3) * share];
        pd += ld * ld;
        pn += ln * ln;
      }
      if (cw) onChart(0, 0);
      if (!started) continue;
      const f = size / Math.PI / started;
      for (let c = 0; c < 6; c++) sum[c] += part[c] * f;
      const of = (c: number) => (part[c] * 0.2126 + part[c + 1] * 0.7152 + part[c + 2] * 0.0722) / started;
      // Samples of a window are spread evenly, so they are calmer than their plain variance.
      noiseDay += 0.3 * Math.max(0, pd / started - of(0) ** 2) * f * f * started;
      noiseNight += 0.3 * Math.max(0, pn / started - of(3) ** 2) * f * f * started;
    }
    for (let c = 0; c < 6; c++) gather[g + c] = sum[c];
    gather[g + 6] = noiseDay;
    gather[g + 7] = noiseNight;
    gather[g + 8] = open / rays;
  }

  const clear = (tx: number, ty: number, tz: number): number => {
    const [ox, oy, oz] = [px + nx * LIFT, py + ny * LIFT, pz + nz * LIFT];
    const d = Math.hypot(tx - ox, ty - oy, tz - oz);
    return tracer.trace(ox, oy, oz, (tx - ox) / d, (ty - oy) / d, (tz - oz) / d, d - 0.002, true) ? 0 : 1;
  };

  /** Lamps and the share of direct sunlight, which later bounces take from here. */
  function directAt(i: number): void {
    locate(i);
    const d = i * 7;
    for (let k = 0; k < 7; k++) direct[d + k] = 0;
    const [r1, r2] = [hash(i, 5), hash(i, 6)];

    const facing = nx * sun[0] + ny * sun[1] + nz * sun[2];
    if (facing > 0.001) {
      let lit = 0;
      const n = 8;
      for (let k = 0; k < n; k++) {
        if (cw) onChart(fract(0.7548776662 * k + r1) - 0.5, fract(0.569840291 * k + r2) - 0.5);
        const [ox, oy, oz] = [px + nx * LIFT, py + ny * LIFT, pz + nz * LIFT];
        if (!tracer.trace(ox, oy, oz, sun[0], sun[1], sun[2], 1e4, true)) lit += throughVeils(ox, oy, oz, sun[0], sun[1], sun[2], 1e4);
      }
      if (cw) onChart(0, 0);
      direct[d + 6] = (facing * lit) / n;
    }

    for (let l = 0; l < lamps.length; l += LAMP) {
      const shape = lamps[l];
      const at = l + LAMP_AT;
      const strength = lamps[l + 4];
      let amount = 0;
      if (shape === SHAPE.strip) {
        // The part of a long line that matters is short, so samples follow the angle along it.
        const [sx, sy, sz] = [lamps[at], lamps[at + 1], lamps[at + 2]];
        const length = Math.hypot(lamps[at + 3], lamps[at + 4], lamps[at + 5]);
        const [ux, uy, uz] = [lamps[at + 3] / length, lamps[at + 4] / length, lamps[at + 5] / length];
        const [mx, my, mz] = [lamps[at + 6], lamps[at + 7], lamps[at + 8]];
        const width = lamps[at + 9];
        const along = (px - sx) * ux + (py - sy) * uy + (pz - sz) * uz;
        const gap = Math.max(width * 0.5, Math.hypot(px - sx - ux * along, py - sy - uy * along, pz - sz - uz * along));
        if (gap > 7) continue;
        const from = Math.atan(-along / gap);
        const to = Math.atan((length - along) / gap);
        const n = cw === 0 ? 48 : gap < 1.2 ? 24 : 10;
        for (let k = 0; k < n; k++) {
          const a = from + ((to - from) * (k + fract(r1 + k * 0.618034))) / n;
          const s = along + gap * Math.tan(a);
          const [tx, ty, tz] = [sx + ux * s, sy + uy * s, sz + uz * s];
          const [dx, dy, dz] = [tx - px, ty - py, tz - pz];
          const far = Math.max(1e-4, Math.hypot(dx, dy, dz));
          const cos = (dx * nx + dy * ny + dz * nz) / far;
          const out = -(dx * mx + dy * my + dz * mz) / far;
          if (cos <= 0 || out <= 0) continue;
          const share = (width * (to - from) * cos * out) / (gap * Math.PI * n);
          if (share * strength < 2e-6) continue;
          amount += share * clear(tx + mx * 0.001, ty + my * 0.001, tz + mz * 0.001);
        }
      } else {
        const [lx, ly, lz, radius] = [lamps[at], lamps[at + 1], lamps[at + 2], lamps[at + 3]];
        const [dx, dy, dz] = [lx - px, ly - py, lz - pz];
        const far = Math.max(1e-4, Math.hypot(dx, dy, dz));
        if (far > 9) continue;
        const cos = (dx * nx + dy * ny + dz * nz) / far;
        if (cos <= -0.05) continue;
        const n = cw === 0 ? 12 : 6;
        for (let k = 0; k < n; k++) {
          const a = TURN * fract(r1 + k * 0.618034);
          if (shape === SHAPE.spot) {
            const r = radius * Math.sqrt((k + r2) / n);
            const [tx, tz] = [lx + r * Math.cos(a), lz + r * Math.sin(a)];
            const [ex, ez] = [tx - px, tz - pz];
            const e = Math.max(1e-4, Math.hypot(ex, dy, ez));
            const c = (ex * nx + dy * ny + ez * nz) / e;
            const down = dy / e;
            if (c <= 0 || down <= 0) continue;
            const share = (Math.pow(down, 2.6) * c) / (e * e * Math.PI * n);
            if (share * strength > 2e-6) amount += share * clear(tx, ly, tz);
          } else {
            // Any point of the globe that is turned towards the surface.
            const c = Math.max(0, cos);
            const y = 1 - (2 * (k + r2)) / n;
            const r = Math.sqrt(1 - y * y);
            const [gx, gy, gz] = [r * Math.cos(a), y, r * Math.sin(a)];
            const side = gx * dx + gy * dy + gz * dz > 0 ? -radius : radius;
            const share = (radius * radius * c) / (Math.max(far * far, radius * radius) * n);
            if (share * strength > 2e-6) amount += share * clear(lx + gx * side, ly + gy * side, lz + gz * side);
          }
        }
      }
      if (amount) for (let c = 0; c < 6; c++) direct[d + c] += amount * lamps[l + 1 + c];
    }
  }

  /**
   * Share of the surroundings that a facade point sees; surfaces nearby return a little light.
   * The second value is the light of lit windows that reaches the point at night.
   */
  function openAt(i: number, rays: number, reach: number): void {
    locate(i);
    const [r1, r2] = [hash(i, 1), hash(i, 2)];
    const [ox, oy, oz] = [px + nx * 0.004, py + ny * 0.004, pz + nz * 0.004];
    let total = 0;
    let warm = 0;
    let open = 0;
    for (let k = 0; k < rays; k++) {
      const u = fract((k + 0.5) / rays + r1);
      const a = TURN * fract(mirrorBits(k) + r2);
      const r = Math.sqrt(u);
      const [lx, ly, lz] = [r * Math.cos(a), r * Math.sin(a), Math.sqrt(1 - u)];
      if (!tracer.trace(ox, oy, oz, ax * lx + bx * ly + nx * lz, ay * lx + by * ly + ny * lz, az * lx + bz * ly + nz * lz, reach)) total += 1;
      else if (tracer.back) continue;
      else {
        total += ref[tracer.id * 6];
        warm += ref[tracer.id * 6 + 1];
      }
      open++;
    }
    gather[i * 3] = total / Math.max(1, open);
    gather[i * 3 + 1] = open / rays;
    gather[i * 3 + 2] = warm / Math.max(1, open);
  }

  parentPort!.on('message', (task: Task) => {
    if (task.pass === 'stop') return parentPort!.close();
    const end = task.pass === 'open' ? task.to : job.points;
    for (;;) {
      const from = Atomics.add(counter, 0, CHUNK);
      if (from >= end) break;
      const to = Math.min(end, from + CHUNK);
      for (let i = from; i < to; i++) {
        if (task.pass === 'direct') directAt(i);
        else if (task.pass === 'gather') gatherAt(i, task.rays, task.portalRays);
        else openAt(i, task.rays, task.reach);
      }
    }
    parentPort!.postMessage('done');
  });
  parentPort!.postMessage('ready');
}

if (parentPort) start(workerData as Job);
