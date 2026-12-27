// Computes the light that does not change while visitors look around: daylight, bounces and
// lamps inside the apartment, and how much of the surroundings each part of the facade sees.
//
//   npm run bake                 everything, a few minutes with all processor cores
//   npm run bake -- interior     only the apartment (or `exterior`)
//   npm run bake -- --fast       rough preview
//   npm run bake -- --encode     only the last step, from the results kept in .cache
//
// Run it again after changing rooms, furniture, the building or the site. `npm test` fails
// when the stored light belongs to older geometry.
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import sharp from 'sharp';
import { buildApartment } from '../src/three/interior/apartment.ts';
import { INTERIOR, INTERIOR_PARTS, type Kit } from '../src/three/interior/kit.ts';
import { ATLAS_SIZE, atlasCoordinates, packAtlas, vertexLayout, vertexParts } from '../src/three/interior/lightmap.ts';
import { WALLS } from '../src/three/interior/plan.ts';
import { exteriorModel, SECTIONS } from '../src/three/exterior/model.ts';
import { SUN_COLOUR, SUN_POWER, sunDirection } from '../src/three/stage.ts';
import type { Chart } from '../src/three/geometry/MeshBuilder.ts';
import { buildBvh } from './lib/bvh.ts';
import { exteriorPrint, interiorPrint } from './lib/fingerprint.ts';
import { CHART, KIND, LAMP, PORTAL, SHAPE, type Job, type Task } from './lib/lightWorker.ts';

const args = process.argv.slice(2);
const has = (name: string): boolean => args.includes(name);
const wanted = ['interior', 'exterior'].filter(has);
const wants = (name: string): boolean => wanted.length === 0 || wanted.includes(name);
const FAST = has('--fast');
const THREADS = Math.max(1, Math.min(10, availableParallelism() - 2));

/** Copies numbers into memory that all threads can read. */
function shared(values: ArrayLike<number>, type: typeof Float32Array | typeof Uint8Array | typeof Uint16Array): SharedArrayBuffer {
  const buffer = new SharedArrayBuffer(values.length * type.BYTES_PER_ELEMENT);
  const view = type === Float32Array ? new Float32Array(buffer) : type === Uint8Array ? new Uint8Array(buffer) : new Uint16Array(buffer);
  view.set(values);
  return buffer;
}

const seconds = (from: number): string => `${((performance.now() - from) / 1000).toFixed(1)} s`;

/** Runs tasks one after another, each spread over all threads. */
async function crew(job: Job): Promise<{ run: (task: Task) => Promise<void>; stop: () => void }> {
  const counter = new Int32Array(job.counter);
  const workers = Array.from({ length: THREADS }, () => new Worker(new URL('./lib/lightWorker.ts', import.meta.url), { workerData: job }));
  const all = (): Promise<unknown> =>
    Promise.all(
      workers.map(
        (w) =>
          new Promise((resolve, reject) => {
            w.once('message', resolve);
            w.once('error', reject);
          }),
      ),
    );
  await all();
  return {
    run: async (task) => {
      const began = performance.now();
      Atomics.store(counter, 0, task.pass === 'open' ? task.from : 0);
      const done = all();
      for (const w of workers) w.postMessage(task);
      await done;
      for (const w of workers) w.removeAllListeners('error');
      console.log(`  ${JSON.stringify(task)} ${seconds(began)}`);
    },
    stop: () => workers.forEach((w) => w.postMessage({ pass: 'stop' } satisfies Task)),
  };
}

/** Notes the geometry next to the scripts, where the tests compare it. */
async function note(part: string, print: string): Promise<void> {
  const path = 'scripts/bake.json';
  const known = JSON.parse(await readFile(path, 'utf8').catch(() => '{}')) as Record<string, string>;
  await writeFile(path, `${JSON.stringify({ ...known, [part]: print }, null, 2)}\n`);
}

// --- Apartment ---------------------------------------------------------------------------

/** Strength of the lamps, chosen by eye: intensity, light per metre and brightness. */
const POWER = { spot: 15, strip: 0.55, globe: 13 } as const;
const SUN = SUN_COLOUR.map((c) => ((c * SUN_POWER) / Math.PI) * 0.8);

function lampTable(k: Kit): Float64Array {
  const table = new Float64Array(k.lamps.length * LAMP);
  k.lamps.forEach((l, i) => {
    /** Next to daylight a lamp looks weaker and less yellow; the coves keep most of their gold. */
    const pure = l.kind === 'strip' ? 0.9 : 0.5;
    const colours = (scale: number) => {
      const night = l.color.map((c) => c * l.power * scale);
      const grey = night[0] * 0.2126 + night[1] * 0.7152 + night[2] * 0.0722;
      return [...night.map((c) => (c * pure + grey * (1 - pure)) * l.day), ...night];
    };
    const put = (shape: number, scale: number, place: readonly number[]) => table.set([shape, ...colours(scale), ...place], i * LAMP);
    if (l.kind === 'spot') put(SHAPE.spot, POWER.spot, [...l.at, l.radius]);
    else if (l.kind === 'globe') put(SHAPE.globe, POWER.globe, [...l.at, l.radius]);
    else {
      const [u, v] = [l.u, l.v];
      const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      const size = Math.hypot(...face);
      const [long, short] = Math.hypot(...u) > Math.hypot(...v) ? [u, v] : [v, u];
      const width = Math.hypot(...short);
      put(SHAPE.strip, POWER.strip / width, [...l.p0.map((p, a) => p + short[a] / 2), ...long, ...face.map((f) => f / size), width]);
    }
  });
  return table;
}

/** Windows in the order the worker expects: loggia front, living room side, bedroom one, bedroom two. */
function windows(): Float64Array {
  const table = new Float64Array(4 * PORTAL);
  const find = (id: string) => WALLS.find((w) => w.id === id)!;
  const east = find('east');
  const list = [
    { wall: find('south'), gap: find('south').gaps[0], out: [0, 0, 1] },
    { wall: east, gap: east.gaps[1], out: [1, 0, 0] },
    { wall: east, gap: east.gaps[0], out: [1, 0, 0] },
    { wall: find('north'), gap: find('north').gaps[0], out: [0, 0, -1] },
  ];
  list.forEach(({ wall, gap, out }, i) => {
    const [x0, z0, x1, z1] = wall.rect;
    const wide = gap.to - gap.from;
    const values = wall.along === 'x' ? [gap.from, 0, (z0 + z1) / 2, wide, 0, 0] : [(x0 + x1) / 2, 0, gap.from, 0, 0, wide];
    table.set([...values, 0, gap.head, 0, ...out], i * PORTAL);
  });
  return table;
}

interface Apartment {
  kit: Kit;
  charts: Chart[];
  texels: number;
  vertices: number;
  offsets: ReturnType<typeof vertexLayout>['offsets'];
  /** Neighbours of every vertex: start positions and numbers. */
  links: { start: Uint32Array; list: Uint32Array };
  print: string;
}

function apartment(): Apartment {
  const kit = buildApartment();
  const charts = packAtlas(kit);
  const { total, offsets } = vertexLayout(kit);
  const pairs = new Map<number, Set<number>>();
  const link = (a: number, b: number) => {
    if (!pairs.has(a)) pairs.set(a, new Set());
    pairs.get(a)!.add(b);
  };
  for (const part of vertexParts) {
    const { index } = kit.parts[part];
    const o = offsets[part]!;
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] + o, index[t + 1] + o, index[t + 2] + o];
      link(a, b), link(b, a), link(b, c), link(c, b), link(c, a), link(a, c);
    }
  }
  const start = new Uint32Array(total + 1);
  const list: number[] = [];
  for (let i = 0; i < total; i++) {
    list.push(...(pairs.get(i) ?? []));
    start[i + 1] = list.length;
  }
  return {
    kit,
    charts,
    texels: charts.reduce((n, c) => n + c.pw * c.ph, 0),
    vertices: total,
    offsets,
    links: { start, list: Uint32Array.from(list) },
    print: interiorPrint(kit),
  };
}

/** Spreads known values into unknown places, ring by ring. */
function spread(values: Float32Array, size: number, count: number, known: Uint8Array, neighbours: (i: number, visit: (j: number) => void) => void): void {
  let ring: number[] = [];
  const waiting = new Uint8Array(count);
  const enlist = (i: number, into: number[]) => neighbours(i, (j) => {
    if (known[j] || waiting[j]) return;
    waiting[j] = 1;
    into.push(j);
  });
  for (let i = 0; i < count; i++) if (known[i]) enlist(i, ring);
  while (ring.length) {
    for (const i of ring) {
      let n = 0;
      const sum = new Float64Array(size);
      neighbours(i, (j) => {
        if (!known[j]) return;
        n++;
        for (let k = 0; k < size; k++) sum[k] += values[j * size + k];
      });
      for (let k = 0; k < size; k++) values[i * size + k] = sum[k] / Math.max(1, n);
    }
    for (const i of ring) known[i] = 1;
    const next: number[] = [];
    for (const i of ring) enlist(i, next);
    ring = next;
  }
}

/** Fills texels and vertices that lie inside walls or furniture from what is visible beside them. */
function heal(a: Apartment, light: Float32Array, share: Float32Array): void {
  let first = 0;
  for (const c of a.charts) {
    const n = c.pw * c.ph;
    const known = new Uint8Array(n);
    let any = false;
    for (let i = 0; i < n; i++) if (share[first + i] > 0.45) known[i] = 1, (any = true);
    if (any) {
      spread(light.subarray(first * 6, (first + n) * 6), 6, n, known, (i, visit) => {
        const x = i % c.pw;
        const y = (i - x) / c.pw;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          if ((dx || dy) && x + dx >= 0 && x + dx < c.pw && y + dy >= 0 && y + dy < c.ph) visit(i + dy * c.pw + dx);
        }
      });
    }
    first += n;
  }
  const known = Uint8Array.from({ length: a.vertices }, (_, i) => (share[a.texels + i] > 0.4 ? 1 : 0));
  const { start, list } = a.links;
  spread(light.subarray(a.texels * 6), 6, a.vertices, known, (i, visit) => {
    for (let l = start[i]; l < start[i + 1]; l++) visit(list[l]);
  });
}

/** Smooths what is left of the noise without blurring shadows: widening rings, weighed by the noise itself. */
function calm(a: Apartment, light: Float32Array, noise: Float32Array, share: Float32Array): void {
  const taps = [1, 2 / 3, 1 / 6];
  for (const part of [0, 1]) {
    const lum = (v: Float32Array, i: number) => v[i * 6 + part * 3] * 0.2126 + v[i * 6 + part * 3 + 1] * 0.7152 + v[i * 6 + part * 3 + 2] * 0.0722;
    let first = 0;
    for (const c of a.charts) {
      const n = c.pw * c.ph;
      let from = light.slice(first * 6, (first + n) * 6);
      let spreadOf = Float32Array.from({ length: n }, (_, i) => noise[(first + i) * 2 + part]);
      for (const step of [1, 2, 4, 8]) {
        const to = from.slice();
        const next = spreadOf.slice();
        for (let y = 0; y < c.ph; y++) {
          for (let x = 0; x < c.pw; x++) {
            const i = y * c.pw + x;
            if (share[first + i] <= 0.45) continue;
            const here = lum(from, i);
            let [sum, r, g, b, v] = [0, 0, 0, 0, 0];
            for (let dy = -2; dy <= 2; dy++) {
              for (let dx = -2; dx <= 2; dx++) {
                const [qx, qy] = [x + dx * step, y + dy * step];
                if (qx < 0 || qy < 0 || qx >= c.pw || qy >= c.ph) continue;
                const j = qy * c.pw + qx;
                if (share[first + j] <= 0.45) continue;
                const gap = lum(from, j) - here;
                const w = taps[Math.abs(dx)] * taps[Math.abs(dy)] * Math.exp((-gap * gap) / (6 * (spreadOf[i] + spreadOf[j]) + 1e-9));
                sum += w;
                r += w * from[j * 6 + part * 3];
                g += w * from[j * 6 + part * 3 + 1];
                b += w * from[j * 6 + part * 3 + 2];
                v += w * w * spreadOf[j];
              }
            }
            to[i * 6 + part * 3] = r / sum;
            to[i * 6 + part * 3 + 1] = g / sum;
            to[i * 6 + part * 3 + 2] = b / sum;
            next[i] = v / (sum * sum);
          }
        }
        from = to;
        spreadOf = next;
      }
      for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) light[(first + i) * 6 + part * 3 + k] = from[i * 6 + part * 3 + k];
      first += n;
    }
  }
}

/** Takes out sparks: texels that a stray ray left brighter than everything two steps around them. */
function despeckle({ charts }: Apartment, light: Float32Array): number {
  let found = 0;
  let first = 0;
  for (const { pw, ph } of charts) {
    for (const part of [0, 3]) {
      const lum = Float32Array.from({ length: pw * ph }, (_, i) => {
        const at = (first + i) * 6 + part;
        return light[at] * 0.2126 + light[at + 1] * 0.7152 + light[at + 2] * 0.0722;
      });
      for (let y = 0; y < ph; y++) {
        for (let x = 0; x < pw; x++) {
          const ring: number[] = [];
          for (let dy = -2; dy <= 2; dy++) {
            for (let dx = -2; dx <= 2; dx++) {
              if (Math.max(Math.abs(dx), Math.abs(dy)) === 2 && x + dx >= 0 && x + dx < pw && y + dy >= 0 && y + dy < ph) ring.push(lum[(y + dy) * pw + x + dx]);
            }
          }
          if (ring.length < 8) continue;
          ring.sort((p, q) => p - q);
          const middle = ring[ring.length >> 1];
          const here = lum[y * pw + x];
          if (here <= middle * 1.03 + 2.5 * (ring[Math.floor(ring.length * 0.8)] - middle)) continue;
          for (let k = 0; k < 3; k++) light[(first + y * pw + x) * 6 + part + k] *= middle / here;
          found++;
        }
      }
    }
    first += pw * ph;
  }
  return found;
}

async function bakeInterior(a: Apartment): Promise<Float32Array> {
  const { kit, charts, texels, vertices, offsets } = a;
  const points = texels + vertices;
  const corners: number[] = [];
  const kinds: number[] = [];
  const refs: number[] = [];
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const albedo = new Float32Array(points * 3);

  for (const part of INTERIOR_PARTS) {
    if (part === 'glass' || part === 'glow') continue;
    const b = kit.parts[part];
    const tint = b.toGeometry().attributes.aTint.array;
    const { light } = INTERIOR[part];
    const places = light === 'atlas' ? atlasCoordinates(b, ATLAS_SIZE) : null;
    const offset = offsets[part] ?? 0;
    for (let t = 0; t < b.index.length; t += 3) {
      const ids = [b.index[t], b.index[t + 1], b.index[t + 2]];
      for (const i of ids) corners.push(b.position[i * 3], b.position[i * 3 + 1], b.position[i * 3 + 2]);
      if (light === 'atlas') {
        kinds.push(KIND.atlas);
        for (const i of ids) refs.push(places![i * 2] * ATLAS_SIZE, places![i * 2 + 1] * ATLAS_SIZE);
      } else if (light === 'vertex') {
        kinds.push(KIND.vertex);
        refs.push(ids[0] + offset, ids[1] + offset, ids[2] + offset, 0, 0, 0);
      } else if (part === 'mirror') {
        kinds.push(KIND.mirror);
        refs.push(tint[ids[0] * 3 + 1], 0, 0, 0, 0, 0);
      } else {
        // The storeys above and below: paved top, dark underside, white edges.
        const up = b.normal[ids[0] * 3 + 1];
        kinds.push(KIND.flat);
        refs.push(...(up > 0.5 ? [0.2, 0.19, 0.17] : up < -0.5 ? [0.035, 0.036, 0.04] : [0.36, 0.36, 0.36]), 0, 0, 0);
      }
    }
    const spec = INTERIOR[part];
    const mean = 'mean' in spec ? spec.mean : 1;
    if (light === 'vertex') {
      position.set(b.position, offset * 3);
      normal.set(b.normal, offset * 3);
      for (let i = 0; i < b.vertexCount * 3; i++) albedo[(texels + offset) * 3 + i] = tint[i] * mean;
    } else if (light === 'atlas') {
      for (const c of b.charts!) {
        const from = charts.slice(0, charts.indexOf(c)).reduce((n, o) => n + o.pw * o.ph, 0);
        for (let i = 0; i < c.pw * c.ph; i++) for (let k = 0; k < 3; k++) albedo[(from + i) * 3 + k] = tint[c.vertex * 3 + k] * mean;
      }
    }
  }

  // Vertices sit on edges, where rays would start inside the neighbouring wall. On flat
  // surfaces they are sampled a little further in.
  for (const part of vertexParts) {
    const b = kit.parts[part];
    const o = offsets[part]!;
    const centre = new Float64Array(b.vertexCount * 4);
    const flat = new Uint8Array(b.vertexCount).fill(1);
    for (let t = 0; t < b.index.length; t += 3) {
      const ids = [b.index[t], b.index[t + 1], b.index[t + 2]];
      const p = ids.map((i) => [b.position[i * 3], b.position[i * 3 + 1], b.position[i * 3 + 2]]);
      const [e, f] = [p[1].map((v, k) => v - p[0][k]), p[2].map((v, k) => v - p[0][k])];
      const n = [e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]];
      const l = Math.hypot(...n) || 1;
      for (const i of ids) {
        for (let k = 0; k < 3; k++) centre[i * 4 + k] += (p[0][k] + p[1][k] + p[2][k]) / 3;
        centre[i * 4 + 3]++;
        if ((n[0] * b.normal[i * 3] + n[1] * b.normal[i * 3 + 1] + n[2] * b.normal[i * 3 + 2]) / l < 0.9995) flat[i] = 0;
      }
    }
    for (let i = 0; i < b.vertexCount; i++) {
      if (!flat[i] || !centre[i * 4 + 3]) continue;
      const d = [0, 1, 2].map((k) => centre[i * 4 + k] / centre[i * 4 + 3] - b.position[i * 3 + k]);
      const l = Math.hypot(...d) || 1;
      const move = Math.min(0.014, l * 0.3) / l;
      for (let k = 0; k < 3; k++) position[(o + i) * 3 + k] += d[k] * move;
    }
  }

  const chartTable = new Float64Array(charts.length * CHART);
  const owner = new Uint16Array(texels);
  let first = 0;
  charts.forEach((c, i) => {
    chartTable.set([...c.p0, ...c.du, ...c.dv, ...c.n, c.pw, c.ph, first, c.x, c.y], i * CHART);
    owner.fill(i, first, first + c.pw * c.ph);
    first += c.pw * c.ph;
  });
  const glass = kit.parts.glass.toGeometry();
  const veils: number[] = [];
  for (let i = 0; i < kit.parts.glass.vertexCount; i += 4) {
    if (glass.attributes.aFinish.array[i * 2] <= 0.5) continue;
    const at = (j: number) => [0, 1, 2].map((k) => kit.parts.glass.position[(i + j) * 3 + k]);
    const [p, u, v] = [at(0), at(1), at(2)];
    veils.push(...p, ...u.map((x, k) => x - p[k]), ...v.map((x, k) => x - p[k]));
  }

  const slots = ATLAS_SIZE * ATLAS_SIZE + vertices;
  const job: Job = {
    bvh: buildBvh(Float32Array.from(corners)),
    kind: shared(kinds, Uint8Array),
    ref: shared(refs, Float32Array),
    charts: chartTable,
    owner: shared(owner, Uint16Array),
    position: shared(position, Float32Array),
    normal: shared(normal, Float32Array),
    lamps: lampTable(kit),
    portals: windows(),
    veils: Float64Array.from(veils),
    sun: [sunDirection.x, sunDirection.y, sunDirection.z],
    atlas: ATLAS_SIZE,
    texels,
    points,
    direct: new SharedArrayBuffer(points * 28),
    gather: new SharedArrayBuffer(points * 36),
    glow: new SharedArrayBuffer(slots * 24),
    counter: new SharedArrayBuffer(4),
  };
  const direct = new Float32Array(job.direct);
  const gather = new Float32Array(job.gather);
  const glow = new Float32Array(job.glow);
  const light = new Float32Array(points * 6);
  const share = new Float32Array(points).fill(1);

  /** Everything that arrives at a point; sunlight only counts for what bounces on. */
  const collect = (withSun: boolean) => {
    for (let i = 0; i < points; i++) {
      for (let k = 0; k < 6; k++) light[i * 6 + k] = gather[i * 9 + k] + direct[i * 7 + k];
      if (withSun) for (let k = 0; k < 3; k++) light[i * 6 + k] += SUN[k] * direct[i * 7 + 6];
    }
    heal(a, light, share);
  };
  const emit = () => {
    collect(true);
    first = 0;
    for (const c of charts) {
      for (let i = 0; i < c.pw * c.ph; i++) {
        const slot = ((c.y + Math.floor(i / c.pw)) * ATLAS_SIZE + c.x + (i % c.pw)) * 6;
        for (let k = 0; k < 6; k++) glow[slot + k] = light[(first + i) * 6 + k] * albedo[(first + i) * 3 + (k % 3)];
      }
      first += c.pw * c.ph;
    }
    for (let i = 0; i < vertices; i++) {
      for (let k = 0; k < 6; k++) glow[(ATLAS_SIZE * ATLAS_SIZE + i) * 6 + k] = light[(texels + i) * 6 + k] * albedo[(texels + i) * 3 + (k % 3)];
    }
  };

  console.log(`apartment: ${kinds.length} triangles, ${texels} texels, ${vertices} vertices, ${THREADS} threads`);
  const { run, stop } = await crew(job);
  await run({ pass: 'direct' });
  emit();
  const bounces = FAST ? [[12, 4], [12, 4], [40, 12]] : [[24, 8], [24, 8], [24, 8], [32, 8], [288, 64]];
  for (const [rays, portalRays] of bounces) {
    await run({ pass: 'gather', rays, portalRays });
    for (let i = 0; i < points; i++) share[i] = gather[i * 9 + 8];
    if (rays !== bounces[bounces.length - 1][0]) emit();
  }
  stop();

  const noise = new Float32Array(points * 2);
  for (let i = 0; i < points; i++) {
    for (let k = 0; k < 6; k++) light[i * 6 + k] = gather[i * 9 + k] + direct[i * 7 + k];
    noise[i * 2] = gather[i * 9 + 6];
    noise[i * 2 + 1] = gather[i * 9 + 7];
  }
  const began = performance.now();
  calm(a, light, noise, share);
  heal(a, light, share);
  console.log(`  smoothed ${seconds(began)}`);
  return light;
}

const CACHE = '.cache/interior-light.bin';

/** Brings the wide range of real light into what a screen can show, the way a photographer would. `white` is the brightest value. */
function develop(light: Float32Array, i: number, indoors: number, white = 1.35): number[] {
  const at = i * 6;
  const grade = (k: number, gain: number, power: number, balance: readonly number[]): number[] => {
    const rgb = [0, 1, 2].map((c) => light[at + k + c] * balance[c]);
    const y = Math.max(1e-5, rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722);
    // Dark corners are lifted, bright floors roll off before they turn white.
    const lifted = gain * y ** power;
    const inside = lifted / (1 + (lifted / white) ** 3) ** (1 / 3);
    const scale = (inside * indoors + y * (1 - indoors)) / y;
    return rgb.map((v) => v * scale);
  };
  return [...grade(0, 2.35, 0.63, [1, 1, 1.04]), ...grade(3, 0.64, 0.82, [0.9, 1, 1.18])];
}

async function encodeInterior(a: Apartment, light: Float32Array): Promise<void> {
  const { charts, texels, vertices, kit, offsets } = a;
  const RANGE = 4;
  // A hair of noise before rounding keeps soft gradients on white walls free of steps.
  let seed = 7;
  const dither = () => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) / 4294967296) - 0.5;
  const code = (value: number) => Math.max(0, Math.min(255, Math.round(Math.sqrt(value / RANGE) * 255 + dither() * 0.9)));
  // 1 inside the glazing, 0 on the loggia and the balcony, soft across the depth of the wall.
  const indoors = (x: number, z: number) => Math.max(0, Math.min(1, -z / 0.25)) * Math.max(0, Math.min(1, (5.85 - x) / 0.25));

  console.log(`  ${despeckle(a, light)} sparks removed`);
  const pixels = [Buffer.alloc(ATLAS_SIZE * ATLAS_SIZE * 3, 110), Buffer.alloc(ATLAS_SIZE * ATLAS_SIZE * 3, 110)];
  let first = 0;
  for (const c of charts) {
    // Black stone keeps the full glow of the lamps above it, otherwise nobody would see them.
    const white = kit.parts.stoneBlack.charts!.includes(c) ? 3.8 : undefined;
    for (let y = -1; y <= c.ph; y++) {
      for (let x = -1; x <= c.pw; x++) {
        const [px, py] = [Math.max(0, Math.min(c.pw - 1, x)), Math.max(0, Math.min(c.ph - 1, y))];
        const [s, t] = [px / (c.pw - 1), py / (c.ph - 1)];
        const inside = indoors(c.p0[0] + c.du[0] * s + c.dv[0] * t, c.p0[2] + c.du[2] * s + c.dv[2] * t);
        const value = develop(light, first + py * c.pw + px, inside, white);
        const to = ((c.y + y) * ATLAS_SIZE + c.x + x) * 3;
        for (let k = 0; k < 6; k++) pixels[k < 3 ? 0 : 1][to + (k % 3)] = code(value[k]);
      }
    }
    first += c.pw * c.ph;
  }
  const bytes = Buffer.alloc(vertices * 6);
  for (const part of vertexParts) {
    const { position, vertexCount } = kit.parts[part];
    const o = offsets[part]!;
    for (let i = 0; i < vertexCount; i++) {
      const value = develop(light, texels + o + i, indoors(position[i * 3], position[i * 3 + 2]));
      for (let k = 0; k < 6; k++) bytes[(k < 3 ? 0 : vertices * 3) + (o + i) * 3 + (k % 3)] = code(value[k]);
    }
  }
  await mkdir('public/baked', { recursive: true });
  for (const [i, name] of (['day', 'night'] as const).entries()) {
    const path = `public/baked/interior-${name}.webp`;
    await sharp(pixels[i], { raw: { width: ATLAS_SIZE, height: ATLAS_SIZE, channels: 3 } }).webp({ nearLossless: true, quality: 70, effort: 6 }).toFile(path);
    console.log(`  ${path} ${((await stat(path)).size / 1024).toFixed(0)} kB`);
  }
  await writeFile('public/baked/interior.bin', bytes);
  console.log(`  public/baked/interior.bin ${(bytes.length / 1024).toFixed(0)} kB`);
}

// --- Buildings and site ------------------------------------------------------------------

async function bakeExterior(): Promise<void> {
  const model = exteriorModel();
  const corners: number[] = [];
  const refs: number[] = [];
  const position: number[] = [];
  const normal: number[] = [];
  const triangles: number[] = [];
  for (const { builder, matrix, solid, lit } of model) {
    const e = matrix?.elements;
    const place = (p: readonly number[], w: 0 | 1): number[] =>
      e ? [0, 1, 2].map((k) => e[k] * p[0] + e[4 + k] * p[1] + e[8 + k] * p[2] + e[12 + k] * w) : [...p];
    const first = position.length / 3;
    for (let i = 0; i < builder.vertexCount; i++) {
      const at = (list: readonly number[]) => [list[i * 3], list[i * 3 + 1], list[i * 3 + 2]];
      position.push(...place(at(builder.position), 1));
      normal.push(...place(at(builder.normal), 0));
    }
    for (const i of builder.index) triangles.push(i + first);
    if (!solid) continue;
    for (let t = 0; t < builder.index.length; t += 3) {
      const ids = [0, 1, 2].map((k) => builder.index[t + k] + first);
      for (const i of ids) corners.push(position[i * 3], position[i * 3 + 1], position[i * 3 + 2]);
      // Paving and grass are part of the open surroundings, walls and slabs return less.
      const ground = normal[ids[0] * 3 + 1] > 0.7 && position[ids[0] * 3 + 1] < 0.7;
      refs.push(ground ? 0.92 : 0.34, typeof lit === 'number' ? lit : lit(builder.index[t]), 0, 0, 0, 0);
    }
  }
  const points = position.length / 3;
  const job: Job = {
    bvh: buildBvh(Float32Array.from(corners)),
    kind: new SharedArrayBuffer(1),
    ref: shared(refs, Float32Array),
    charts: new Float64Array(0),
    owner: new SharedArrayBuffer(0),
    position: shared(position, Float32Array),
    normal: shared(normal, Float32Array),
    lamps: new Float64Array(0),
    portals: new Float64Array(0),
    veils: new Float64Array(0),
    sun: [0, 1, 0],
    atlas: 0,
    texels: 0,
    points,
    direct: new SharedArrayBuffer(0),
    gather: new SharedArrayBuffer(points * 12),
    glow: new SharedArrayBuffer(0),
    counter: new SharedArrayBuffer(4),
  };
  console.log(`exterior: ${corners.length / 9} triangles, ${points} vertices, ${THREADS} threads`);
  const { run, stop } = await crew(job);
  const sizes = SECTIONS.map((name) => model.reduce((n, m) => n + (m.section === name ? m.builder.vertexCount : 0), 0));
  // The gym comes last. Indoors only what is near keeps light away, its lamps are everywhere.
  const indoors = points - sizes[sizes.length - 1];
  await run({ pass: 'open', rays: FAST ? 32 : 224, from: 0, to: indoors, reach: 70 });
  await run({ pass: 'open', rays: FAST ? 32 : 96, from: indoors, to: points, reach: 1.4 });
  stop();
  const found = new Float32Array(job.gather);
  // Points inside walls take the lamplight of the points they are joined to, so no ceiling turns black beside a wall.
  const hidden = (i: number): boolean => found[i * 3 + 1] < 0.35;
  const lamplight = new Float32Array(points * 2);
  for (let t = 0; t < triangles.length; t += 3) {
    const ids = triangles.slice(t, t + 3);
    for (const i of ids) if (hidden(i)) for (const j of ids) if (!hidden(j)) (lamplight[i * 2] += found[j * 3 + 2]), lamplight[i * 2 + 1]++;
  }
  for (let i = 0; i < points; i++) if (lamplight[i * 2 + 1]) found[i * 3 + 2] = lamplight[i * 2] / lamplight[i * 2 + 1];
  const head = SECTIONS.length * 4;
  const bytes = Buffer.alloc(head + points * 2);
  sizes.forEach((size, i) => bytes.writeUInt32LE(size, i * 4));
  for (let i = 0; i < points; i++) {
    // Points inside walls are never seen; a middle value keeps the edges next to them calm.
    bytes[head + i] = Math.round(255 * Math.min(1, found[i * 3 + 1] < 0.35 ? 0.4 : found[i * 3]) ** 0.8);
    bytes[head + points + i] = Math.round(255 * Math.sqrt(Math.min(1, found[i * 3 + 2])));
  }
  await mkdir('public/baked', { recursive: true });
  await writeFile('public/baked/exterior.bin', bytes);
  console.log(`  public/baked/exterior.bin ${(bytes.length / 1024).toFixed(0)} kB`);
  await note('exterior', exteriorPrint(model));
}

// --- Run ---------------------------------------------------------------------------------

if (wants('interior')) {
  const a = apartment();
  let light: Float32Array;
  if (has('--encode')) {
    const file = await readFile(CACHE);
    if (file.subarray(0, 16).toString('latin1') !== a.print) throw new Error('The stored light belongs to older geometry. Run the bake without --encode.');
    light = new Float32Array(file.buffer.slice(file.byteOffset + 16, file.byteOffset + file.length));
  } else {
    light = await bakeInterior(a);
    await mkdir('.cache', { recursive: true });
    await writeFile(CACHE, Buffer.concat([Buffer.from(a.print, 'latin1'), Buffer.from(light.buffer)]));
  }
  await encodeInterior(a, light);
  await note('interior', a.print);
}
if (wants('exterior') && !has('--encode')) await bakeExterior();
