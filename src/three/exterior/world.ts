import { MeshBuilder, random } from '../geometry/MeshBuilder.ts';

// Land, town and tree positions around the site. The sea lies behind the building
// (north) and the mountains across the street (south). A simplified impression of the
// coast, not a survey.

function lattice(seed: number) {
  const hash = (x: number, y: number) => {
    let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 144269);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  return (x: number, y: number) => {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const fx = x - ix;
    const fy = y - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const top = hash(ix, iy) * (1 - u) + hash(ix + 1, iy) * u;
    const low = hash(ix, iy + 1) * (1 - u) + hash(ix + 1, iy + 1) * u;
    return (top * (1 - v) + low * v) * 2 - 1;
  };
}

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const broad = lattice(5);
const ridge = lattice(11);

export const SEA_LEVEL = -3.2;

const coast = (x: number): number => -330 + broad(x * 0.006, 3) * 38 + broad(x * 0.021, 9) * 12;

/** Ground height in metres. Flat around the site. */
export function landHeight(x: number, z: number): number {
  // Rises around the site, but stays level along the street.
  const away = smooth(110, 420, Math.hypot(x, z + 10)) * smooth(32, 120, Math.abs(z - 36));
  let y = -0.22 + away * (4 + broad(x * 0.005, z * 0.005) * 7);
  y += 105 * smooth(260, 1750, z) ** 1.6;
  const along = 0.74 + 0.3 * ridge(x * 0.0011, 2) + 0.16 * ridge(x * 0.0035, 7) + 0.08 * ridge(x * 0.011, 4);
  const profile = Math.exp(-(((z - 2050) / 520) ** 2));
  y += 340 * profile * along * (0.86 + 0.14 * ridge(x * 0.006, z * 0.006) + 0.08 * ridge(x * 0.02, z * 0.02));
  const shore = coast(x);
  return y * smooth(shore - 6, shore + 70, z) - 9 * (1 - smooth(shore - 30, shore + 14, z));
}

export function buildLand(): MeshBuilder {
  const b = new MeshBuilder();
  const columns = 150;
  const rows = 110;
  const xAt = (i: number) => {
    const t = (i / columns) * 2 - 1;
    return Math.sign(t) * (Math.abs(t) ** 1.5) * 3000;
  };
  const zAt = (j: number) => {
    const t = j / rows;
    return -430 + 3200 * t ** 1.45;
  };
  const e = 6;
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= columns; i++) {
      const x = xAt(i);
      const z = zAt(j);
      const nx = landHeight(x - e, z) - landHeight(x + e, z);
      const nz = landHeight(x, z - e) - landHeight(x, z + e);
      const l = Math.hypot(nx, 2 * e, nz);
      b.vertex(x, landHeight(x, z), z, nx / l, (2 * e) / l, nz / l, x, z);
    }
  }
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < columns; i++) {
      const a = j * (columns + 1) + i;
      const c = a + columns + 1;
      b.triangle(a, c, c + 1);
      b.triangle(a, c + 1, a + 1);
    }
  }
  return b;
}

export interface House {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  turn: number;
  seed: number;
}

/** Keeps the camera orbit, the street and the second block clear. */
const CLEAR = 185;

export function townHouses(): House[] {
  const rand = random(31);
  const list: House[] = [];
  for (let gx = -22; gx <= 22; gx++) {
    for (let gz = -9; gz <= 26; gz++) {
      const x = gx * 46 + (rand() - 0.5) * 26;
      const z = gz * 42 + (rand() - 0.5) * 24;
      const chance = rand();
      const size = rand();
      const seed = rand();
      const r = Math.hypot(x, z);
      if (r < CLEAR || z < coast(x) + 34 || (z > 20 && z < 56)) continue;
      const density = 0.74 - r / 2300 - (z > 500 ? 0.22 : 0);
      if (chance > density) continue;
      const floors = size > 0.93 ? 8 : size > 0.72 ? 5 : size > 0.4 ? 3 : 2;
      list.push({
        x,
        y: landHeight(x, z) - 0.6,
        z,
        w: 11 + rand() * 12,
        h: floors * 3.1 + 0.9,
        d: 10 + rand() * 7,
        turn: broad(x * 0.003, z * 0.003) * 0.9,
        seed,
      });
    }
  }
  return list;
}

export interface Tree {
  x: number;
  y: number;
  z: number;
  scale: number;
  seed: number;
}

export function countryTrees(count: number): Tree[] {
  const rand = random(57);
  const list: Tree[] = [];
  while (list.length < count) {
    const a = rand() * Math.PI * 2;
    const r = 92 + rand() ** 1.7 * 760;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const scale = 0.7 + rand() * 0.9;
    const seed = rand();
    if (z < coast(x) + 24 || (z > 24 && z < 50)) continue;
    if (x > 50 && x < 124 && z > -76 && z < 6) continue;
    list.push({ x, y: landHeight(x, z), z, scale, seed });
  }
  return list;
}
