import { MeshBuilder, random, type V3 } from '../geometry/MeshBuilder.ts';

// Plants made from a few textured cards each. All of them share one atlas, one material
// and are drawn as instances. Normals point away from the middle of the plant, which
// gives soft, even shading instead of visible flat cards.

export const PLANT_KINDS = ['shrub', 'flowers', 'strap', 'ear', 'palm', 'cypress', 'olive', 'pine', 'tree', 'grass', 'lavender', 'bougainvillea', 'agave'] as const;
export type PlantKind = (typeof PLANT_KINDS)[number];

/** Atlas cells, four columns by three rows. */
const CELL = { pine: 0, leafy: 1, shrub: 2, flower: 3, frond: 4, ear: 5, strap: 6, cypress: 7, meadow: 8, lavender: 9, bougainvillea: 10, crown: 11 } as const;
const ROWS = 3;

/** A solid spot of the atlas, used for trunks and stems. */
const TRUNK_UV: readonly [number, number] = [0.125, 0.6967];
const STEM_UV: readonly [number, number] = [0.125, 0.3733];

const window = (cell: number): readonly [number, number, number, number] => {
  const column = cell % 4;
  const row = Math.floor(cell / 4);
  const pad = 0.004;
  return [column / 4 + pad, 1 - (row + 1) / ROWS + pad, (column + 1) / 4 - pad, 1 - row / ROWS - pad];
};

const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Bent card: `steps` segments along `along`, `width` across, centred on `centre`. */
function card(b: MeshBuilder, cell: number, centre: V3, along: V3, across: V3, height: number, width: number, core: V3, shade: (p: V3) => number, bend = 0): void {
  const [u0, v0, u1, v1] = window(cell);
  const facing = norm(cross(across, along));
  const steps = bend ? 3 : 1;
  const first = b.vertexCount;
  for (let j = 0; j <= steps; j++) {
    const t = j / steps - 0.5;
    const sag = bend * (t + 0.5) * (t + 0.5);
    for (const side of [-0.5, 0.5]) {
      const p: V3 = [0, 1, 2].map((k) => centre[k] + along[k] * t * height + across[k] * side * width - facing[k] * sag) as unknown as V3;
      const n = norm([p[0] - core[0], (p[1] - core[1]) * 0.8 + 0.35, p[2] - core[2]]);
      const s = shade(p);
      b.set('color', s, s, s);
      b.vertex(p[0], p[1], p[2], n[0], n[1], n[2], side < 0 ? u0 : u1, v0 + (v1 - v0) * (t + 0.5));
    }
  }
  for (let j = 0; j < steps; j++) {
    const a = first + j * 2;
    b.triangle(a, a + 1, a + 3);
    b.triangle(a, a + 3, a + 2);
  }
}

/** Tapered round stem using a single texel of the atlas. */
function stem(b: MeshBuilder, points: readonly V3[], r0: number, r1: number, uv: readonly [number, number], tint: V3, seg = 6): void {
  b.set('color', ...tint);
  const first = b.vertexCount;
  points.forEach((p, k) => {
    const r = r0 + ((r1 - r0) * k) / (points.length - 1);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      b.vertex(p[0] + Math.cos(a) * r, p[1], p[2] - Math.sin(a) * r, Math.cos(a), 0.15, -Math.sin(a), uv[0], uv[1]);
    }
  });
  for (let k = 0; k < points.length - 1; k++) {
    for (let i = 0; i < seg; i++) {
      const a = first + k * (seg + 1) + i;
      b.triangle(a, a + 1, a + seg + 2);
      b.triangle(a, a + seg + 2, a + seg + 1);
    }
  }
}

/** Cards scattered inside an ellipsoid. */
function crown(b: MeshBuilder, rand: () => number, cell: number, centre: V3, radii: V3, count: number, size: number, upright = 0, ground = -Infinity): void {
  for (let i = 0; i < count; i++) {
    const a = i * 2.39996 + rand() * 0.6;
    const h = 1 - (2 * (i + 0.5)) / count;
    const ring = Math.sqrt(1 - h * h);
    const depth = 0.5 + 0.5 * Math.cbrt(rand());
    const p: V3 = [
      centre[0] + Math.cos(a) * ring * radii[0] * depth,
      Math.max(ground, centre[1] + h * radii[1] * depth),
      centre[2] + Math.sin(a) * ring * radii[2] * depth,
    ];
    const turn = rand() * Math.PI * 2;
    const tilt = (rand() - 0.5) * 2 * (1 - upright);
    const across: V3 = [Math.cos(turn), 0, Math.sin(turn)];
    const along = norm([-Math.sin(turn) * tilt, 1, Math.cos(turn) * tilt]);
    const s = size * (0.8 + rand() * 0.45);
    card(b, cell, p, along, across, s, s, centre, (q) => {
      const out = Math.hypot((q[0] - centre[0]) / radii[0], (q[1] - centre[1]) / radii[1], (q[2] - centre[2]) / radii[2]);
      const low = (q[1] - centre[1]) / radii[1];
      return Math.min(1, 0.3 + 0.55 * Math.min(1, out) + 0.2 * low);
    });
  }
}

const BUILD: Record<PlantKind, (b: MeshBuilder, rand: () => number) => void> = {
  shrub: (b, rand) => crown(b, rand, CELL.shrub, [0, 0.42, 0], [0.55, 0.42, 0.55], 11, 0.82, 0, 0.28),
  flowers: (b, rand) => crown(b, rand, CELL.flower, [0, 0.38, 0], [0.5, 0.36, 0.5], 9, 0.8, 0, 0.28),
  strap: (b) => {
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI;
      card(b, CELL.strap, [0, 0.45, 0], [0, 1, 0], [Math.cos(a), 0, Math.sin(a)], 0.9, 0.95, [0, 0.1, 0], (p) => 0.45 + p[1] * 0.6);
    }
  },
  ear: (b, rand) => {
    const leaves = 9;
    for (let i = 0; i < leaves; i++) {
      const a = i * 2.39996 + rand() * 0.4;
      const reach = 0.35 + rand() * 0.55;
      const height = 1.0 + rand() * 0.85 - reach * 0.35;
      const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
      const top: V3 = [dir[0] * reach, height, dir[2] * reach];
      stem(b, [[0, 0, 0], [dir[0] * reach * 0.35, height * 0.6, dir[2] * reach * 0.35], top], 0.028, 0.014, STEM_UV, [0.72, 0.82, 0.5], 5);
      const size = 0.72 + rand() * 0.34;
      // The leaf hangs from its stem and tips outwards.
      const along = norm([dir[0] * 0.8, -0.62 + rand() * 0.35, dir[2] * 0.8]);
      const across: V3 = [-dir[2], 0, dir[0]];
      const centre: V3 = [top[0] + along[0] * size * 0.38, top[1] + along[1] * size * 0.38, top[2] + along[2] * size * 0.38];
      card(b, CELL.ear, centre, along, across, size, size * 0.86, [top[0], top[1] - 0.8, top[2]], (p) => 0.62 + 0.3 * Math.min(1, p[1]), 0.12);
    }
  },
  palm: (b, rand) => {
    const height = 6.4;
    stem(b, Array.from({ length: 7 }, (_, i) => [Math.sin(i * 0.32) * 0.22, (height * i) / 6, 0] as const), 0.2, 0.13, TRUNK_UV, [1.7, 1.55, 1.35], 8);
    const head: V3 = [Math.sin(6 * 0.32) * 0.22, height, 0];
    const fronds = 22;
    for (let i = 0; i < fronds; i++) {
      const a = i * 2.39996;
      const level = i / fronds;
      const lift = 1.05 - level * 1.55;
      const l = 2.5 + rand() * 0.6;
      const dir: V3 = [Math.cos(a), 0, Math.sin(a)];
      const [u0, v0, u1, v1] = window(CELL.frond);
      const first = b.vertexCount;
      const steps = 6;
      for (let j = 0; j <= steps; j++) {
        const t = j / steps;
        const out = l * t * (1 - 0.16 * t);
        const y = head[1] + lift * l * t * 0.62 - 1.35 * t * t * (1.1 - lift * 0.25);
        const spine: V3 = [head[0] + dir[0] * out, y, head[2] + dir[2] * out];
        for (const side of [-1, 0, 1]) {
          const w = 0.62 * side;
          const s = 0.42 + 0.55 * t;
          b.set('color', s, s, s);
          const n = norm([dir[0] * 0.35 - dir[2] * side * 0.4, 1, dir[2] * 0.35 + dir[0] * side * 0.4]);
          b.vertex(spine[0] - dir[2] * w, spine[1] - Math.abs(side) * 0.2, spine[2] + dir[0] * w, n[0], n[1], n[2], u0 + (u1 - u0) * (side * 0.5 + 0.5), v0 + (v1 - v0) * t);
        }
      }
      for (let j = 0; j < steps; j++) {
        for (let k = 0; k < 2; k++) {
          const p = first + j * 3 + k;
          b.triangle(p, p + 1, p + 4);
          b.triangle(p, p + 4, p + 3);
        }
      }
    }
  },
  cypress: (b, rand) => {
    stem(b, [[0, 0, 0], [0, 1.2, 0]], 0.12, 0.09, TRUNK_UV, [0.8, 0.75, 0.7]);
    const h = 7.6;
    for (let k = 0; k < 9; k++) {
      const t = k / 8;
      const y = 0.9 + t * (h - 1.5);
      const r = 0.74 * Math.sin(Math.PI * Math.min(1, 0.2 + t * 0.78)) + 0.06;
      crown(b, rand, CELL.cypress, [0, y, 0], [r, 0.62, r], 6, 1.12 * (0.55 + r * 0.62), 0.86, 0.6);
    }
  },
  olive: (b, rand) => {
    stem(b, [[0, 0, 0], [0.08, 0.9, 0.04], [0.02, 1.9, 0]], 0.15, 0.09, TRUNK_UV, [1.1, 1.05, 1]);
    stem(b, [[0.05, 1.2, 0], [0.6, 2.3, 0.3]], 0.07, 0.04, TRUNK_UV, [1.1, 1.05, 1]);
    stem(b, [[0.05, 1.3, 0], [-0.6, 2.4, -0.25]], 0.07, 0.04, TRUNK_UV, [1.1, 1.05, 1]);
    crown(b, rand, CELL.leafy, [0, 2.95, 0], [1.5, 1.1, 1.5], 34, 1.35);
  },
  pine: (b, rand) => {
    stem(b, [[0, 0, 0], [0.12, 2.6, 0], [0.05, 5.2, 0.1]], 0.2, 0.11, TRUNK_UV, [1.15, 0.95, 0.82], 7);
    for (const [x, y, z, r] of [[0, 6.2, 0, 1.5], [1.3, 5.6, 0.4, 1.1], [-1.2, 5.5, -0.5, 1.15], [0.2, 5.5, 1.3, 1.05], [-0.3, 5.7, -1.3, 1.05]]) {
      stem(b, [[0.08, 4.2, 0], [x * 0.7, y - 0.4, z * 0.7]], 0.07, 0.035, TRUNK_UV, [1.15, 0.95, 0.82], 5);
      crown(b, rand, CELL.pine, [x, y, z], [r, r * 0.6, r], 13, 1.45, 0.4);
    }
  },
  // Street tree with a clear stem and a round crown.
  tree: (b, rand) => {
    stem(b, [[0, 0, 0], [0.03, 1.5, 0.02], [0, 2.9, 0]], 0.13, 0.085, TRUNK_UV, [1.25, 1.15, 1.05], 7);
    for (const [x, z] of [[0.75, 0.3], [-0.6, 0.55], [-0.2, -0.8]]) stem(b, [[0, 2.3, 0], [x, 3.7, z]], 0.06, 0.03, TRUNK_UV, [1.25, 1.15, 1.05], 5);
    crown(b, rand, CELL.crown, [0, 4.25, 0], [1.75, 1.5, 1.75], 44, 1.5);
  },
  grass: (b) => tuft(b, CELL.meadow, 3, 0.78, 0.86, 0.5),
  lavender: (b) => tuft(b, CELL.lavender, 4, 0.66, 0.78, 0.55),
  bougainvillea: (b, rand) => {
    crown(b, rand, CELL.bougainvillea, [0, 0.95, 0], [0.95, 0.85, 0.8], 18, 1.12, 0, 0.35);
    crown(b, rand, CELL.shrub, [0, 0.45, 0], [0.7, 0.4, 0.6], 7, 0.9, 0, 0.3);
  },
  agave: (b, rand) => {
    const leaves = 17;
    for (let i = 0; i < leaves; i++) {
      const a = i * 2.39996;
      const inner = i / leaves;
      const l = (0.82 - inner * 0.24) * (0.9 + rand() * 0.2);
      const rise = 0.32 + inner * 1.0;
      const dir: V3 = [Math.cos(a) * Math.cos(rise), Math.sin(rise), Math.sin(a) * Math.cos(rise)];
      const across: V3 = [-Math.sin(a), 0, Math.cos(a)];
      const up = norm(cross(across, dir));
      const first = b.vertexCount;
      for (const [t, w] of [[0.02, 0.055], [0.4, 0.085], [0.78, 0.05], [1, 0.002]]) {
        const sag = 0.16 * t * t * (1 - inner * 0.7);
        const s = 0.62 + 0.5 * t;
        b.set('color', 1.25 * s, 1.5 * s, 1.55 * s);
        for (const side of [-1, 0, 1]) {
          const lift = side === 0 ? -w * 0.45 : 0;
          const n = norm([up[0] - across[0] * side * 0.5, up[1] + 0.3, up[2] - across[2] * side * 0.5]);
          b.vertex(dir[0] * l * t + across[0] * w * side + up[0] * lift, 0.05 + dir[1] * l * t - sag + up[1] * lift, dir[2] * l * t + across[2] * w * side + up[2] * lift, n[0], n[1], n[2], STEM_UV[0], STEM_UV[1]);
        }
      }
      for (let j = 0; j < 3; j++) {
        for (let k = 0; k < 2; k++) {
          const p = first + j * 3 + k;
          b.triangle(p, p + 1, p + 4);
          b.triangle(p, p + 4, p + 3);
        }
      }
    }
  },
};

/** Crossing upright cards that grow from the ground. */
function tuft(b: MeshBuilder, cell: number, count: number, height: number, width: number, low: number): void {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI + 0.3;
    card(b, cell, [Math.cos(a * 3) * 0.06, height / 2, Math.sin(a * 3) * 0.06], [0, 1, 0], [Math.cos(a), 0, Math.sin(a)], height, width, [0, -0.2, 0], (p) => low + (1 - low) * Math.min(1, p[1] / height));
  }
}

/** Trees far away get by with a few large cards. */
const FAR: Partial<typeof BUILD> = {
  olive: (b, rand) => {
    stem(b, [[0, 0, 0], [0, 2, 0]], 0.16, 0.1, TRUNK_UV, [1, 0.95, 0.9], 4);
    crown(b, rand, CELL.leafy, [0, 2.9, 0], [1.25, 0.9, 1.25], 11, 2.1);
  },
  cypress: (b) => {
    for (const a of [0.2, 1.25, 2.3]) card(b, CELL.cypress, [0, 4, 0], [0, 1, 0], [Math.cos(a), 0, Math.sin(a)], 7.6, 1.9, [0, 2, 0], (p) => 0.55 + 0.05 * p[1]);
  },
};

export function plantGeometry(kind: PlantKind, far = false): MeshBuilder {
  const builder = new MeshBuilder({ attributes: { color: 3 } });
  ((far && FAR[kind]) || BUILD[kind])(builder, random(900 + PLANT_KINDS.indexOf(kind) * 31));
  return builder;
}
