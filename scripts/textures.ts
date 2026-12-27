// Generates every texture used by the scene. No photographs, no downloads.
// Run with `npm run textures`; pass names to rebuild only some of them.
import { mkdir, stat } from 'node:fs/promises';
import sharp, { type WebpOptions } from 'sharp';
import { random } from '../src/three/geometry/MeshBuilder.ts';

const OUT = 'public/textures';
type Rgb = [number, number, number];

const hex = (value: string): Rgb => [parseInt(value.slice(1, 3), 16), parseInt(value.slice(3, 5), 16), parseInt(value.slice(5, 7), 16)];
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mixRgb = (a: Rgb, b: Rgb, t: number): Rgb => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const clamp01 = (x: number): number => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** Gradient noise that repeats after `period` lattice cells. */
function makeNoise(seed: number) {
  const rand = random(seed);
  const perm = new Uint16Array(512);
  const order = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  for (let i = 0; i < 512; i++) perm[i] = order[i & 255];
  const gx = new Float32Array(256);
  const gy = new Float32Array(256);
  for (let i = 0; i < 256; i++) {
    const a = rand() * Math.PI * 2;
    gx[i] = Math.cos(a);
    gy[i] = Math.sin(a);
  }
  const wrap = (v: number, p: number) => ((v % p) + p) % p;
  const noise = (x: number, y: number, px: number, py = px): number => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    const v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = wrap(x0, px) & 255;
    const b = wrap(x0 + 1, px) & 255;
    const c = wrap(y0, py) & 255;
    const d = wrap(y0 + 1, py) & 255;
    const h = (i: number, j: number, dx: number, dy: number) => {
      const g = perm[perm[i] + j];
      return gx[g] * dx + gy[g] * dy;
    };
    return mix(mix(h(a, c, fx, fy), h(b, c, fx - 1, fy), u), mix(h(a, d, fx, fy - 1), h(b, d, fx - 1, fy - 1), u), v) * 1.45;
  };
  const fbm = (x: number, y: number, px: number, octaves: number, py = px): number => {
    let sum = 0;
    let amp = 0.5;
    let f = 1;
    for (let i = 0; i < octaves; i++) {
      sum += amp * noise(x * f, y * f, px * f, py * f);
      f *= 2;
      amp *= 0.5;
    }
    return sum;
  };
  return { noise, fbm };
}

/** One on the middle of a line, zero from `width` away. */
const line = (away: number, width: number): number => 1 - smooth(0, width, away);

async function save(name: string, data: Uint8ClampedArray, width: number, height: number, quality = 82): Promise<void> {
  await sharp(Buffer.from(data.buffer), { raw: { width, height, channels: 3 } })
    .webp({ quality, effort: 6 })
    .toFile(`${OUT}/${name}.webp`);
}

function paint(width: number, height: number, shade: (x: number, y: number) => Rgb): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = shade(x, y);
      const i = (y * width + x) * 3;
      data[i] = c[0];
      data[i + 1] = c[1];
      data[i + 2] = c[2];
    }
  }
  return data;
}

interface TileField {
  /** Metres covered by the texture. */
  span: number;
  tile: readonly [number, number];
  /** Shift every other row by this fraction of a tile. */
  bond?: number;
  grout: number;
  groutColor: Rgb;
  seed: number;
}

/** Splits a texture into tiles, each cut from a different place in the stone. */
function tiled(size: number, field: TileField, stone: (u: number, v: number, tint: number) => Rgb): Uint8ClampedArray {
  const { span, tile, bond = 0, grout, groutColor } = field;
  const columns = Math.round(span / tile[0]);
  const rows = Math.round(span / tile[1]);
  const rand = random(field.seed);
  const cuts = Array.from({ length: columns * rows }, () => ({ x: rand() * 40, y: rand() * 40, flip: rand() < 0.5 ? -1 : 1, tint: rand() }));
  const pixel = span / size;
  return paint(size, size, (px, py) => {
    const mx = (px + 0.5) * pixel;
    const my = (py + 0.5) * pixel;
    const row = Math.floor(my / tile[1]);
    const shifted = (mx + (row % 2) * bond * tile[0]) % span;
    const column = Math.floor(shifted / tile[0]) % columns;
    const cut = cuts[row * columns + column];
    const lx = shifted - column * tile[0];
    const ly = my - row * tile[1];
    const edge = Math.min(lx, tile[0] - lx, ly, tile[1] - ly);
    const c = stone(cut.x + lx * cut.flip, cut.y + ly, cut.tint);
    const joint = 1 - smooth(grout * 0.5 - pixel * 0.5, grout * 0.5 + pixel * 0.7, edge);
    return mixRgb(c, groutColor, joint);
  });
}

const FREE = 1 << 20; // a period so long that the pattern never repeats

/** A number in 0..1 that is always the same for the same whole number. */
const lot = (k: number, salt: number): number => {
  const x = Math.sin(k * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

interface Strands {
  angle: number;
  /** Metres between two veins, on average. */
  gap: number;
  wander: number;
  /** How jagged the line is, 1 by default. */
  jag?: number;
  salt: number;
}

/**
 * Veins that cross a slab. They swing sideways much more than they double back, so no vein closes
 * into a ring. Gives the distance to the nearest vein in metres and how strong that vein is here.
 */
function strands({ noise }: ReturnType<typeof makeNoise>, { angle, gap, wander, jag = 1, salt }: Strands) {
  const cos = Math.cos(angle) / gap;
  const sin = Math.sin(angle) / gap;
  return (u: number, v: number): { away: number; power: number } => {
    const s = u * cos + v * sin;
    const t = v * cos - u * sin;
    const swing =
      noise(s * 0.15 + salt, t * 0.5, FREE) * 1.1 +
      noise(s * 0.4 + salt * 2, t * 1.5, FREE) * 0.4 +
      noise(s * 1.1, t * 4.3 + salt, FREE) * 0.13 * jag +
      noise(s * 2.6, t * 11 + salt, FREE) * 0.05 * jag;
    const bent = s + swing * wander;
    const near = Math.round(bent);
    let away = Infinity;
    let power = 0;
    for (let k = near - 1; k <= near + 1; k++) {
      const d = Math.abs(bent - k - (lot(k, salt) - 0.5) * 0.7) * gap;
      if (d >= away) continue;
      away = d;
      power = smooth(-0.2, 0.42, noise(k * 5.37 + salt, t * 0.6, FREE)) * (0.35 + 0.65 * lot(k, salt + 9));
    }
    return { away, power };
  };
}

const textures: Record<string, () => Promise<void>> = {
  async 'marble-floor'() {
    const n = makeNoise(11);
    const bold = strands(n, { angle: 0.62, gap: 0.58, wander: 1.1, jag: 0.45, salt: 3 });
    const fine = strands(n, { angle: 1.02, gap: 0.2, wander: 1.5, jag: 0.5, salt: 17 });
    const data = tiled(2048, { span: 4.8, tile: [1.2, 0.6], grout: 0.0034, groutColor: hex('#c4bfb7'), seed: 5 }, (u, v, tint) => {
      const cloudy = clamp01(0.5 + n.fbm(u * 1.5, v * 1.5, FREE, 5) * 1.3);
      let c = mixRgb(hex('#ece9e4'), hex('#ddd9d3'), cloudy * 0.8);
      const rough = 1 + n.fbm(u * 8, v * 8, FREE, 4) * 1.5;
      const a = bold(u, v);
      c = mixRgb(c, hex('#bfb9b1'), line(a.away, 0.13 * rough) * a.power * 0.55);
      c = mixRgb(c, hex('#8d877f'), line(a.away, (0.004 + 0.012 * a.power) * rough) * a.power * 0.62);
      const b = fine(u, v);
      c = mixRgb(c, hex('#a8a199'), line(b.away, 0.005 * rough) * b.power * 0.42);
      const lift = (tint - 0.5) * 5;
      return [c[0] + lift, c[1] + lift, c[2] + lift];
    });
    await save('marble-floor', data, 2048, 2048, 80);
  },

  async 'stone-dark'() {
    const n = makeNoise(23);
    const hair = strands(n, { angle: 2.3, gap: 0.15, wander: 1.2, jag: 0.35, salt: 5 });
    const cross = strands(n, { angle: 0.9, gap: 0.4, wander: 1.4, jag: 0.5, salt: 29 });
    const data = tiled(1024, { span: 2.4, tile: [1.2, 0.6], grout: 0.004, groutColor: hex('#8f897e'), seed: 9 }, (u, v, tint) => {
      // The bed of the stone runs diagonally: everything is drawn out along it.
      const s = u * 0.67 - v * 0.74;
      const t = u * 0.74 + v * 0.67;
      const bend = n.fbm(s * 1.1, t * 0.9, FREE, 4) * 0.55;
      const bed = clamp01(0.5 + n.fbm((s + bend) * 7.5, t * 2.1, FREE, 7) * 1.5);
      const drift = clamp01(0.5 + n.fbm((s + bend) * 1.7 + 8, t * 0.8, FREE, 5) * 1.5);
      const grain = n.fbm(u * 70, v * 70, FREE, 3);
      let c = mixRgb(hex('#544e46'), hex('#756d60'), bed);
      c = mixRgb(c, hex('#5e5044'), smooth(0.45, 0.95, drift) * 0.55);
      c = mixRgb(c, hex('#8d8475'), smooth(0.72, 1, bed) * 0.45);
      const a = hair(u, v);
      c = mixRgb(c, hex('#c2b9a6'), line(a.away, 0.0034) * a.power * 0.7);
      const b = cross(u, v);
      c = mixRgb(c, hex('#d2c9b7'), line(b.away, 0.0042 * (1 + grain)) * b.power * 0.6);
      const lift = (tint - 0.5) * 8 + grain * 22;
      return [c[0] + lift, c[1] + lift, c[2] + lift];
    });
    await save('stone-dark', data, 1024, 1024, 82);
  },

  async 'stone-white'() {
    const n = makeNoise(37);
    const broad = strands(n, { angle: 0.7, gap: 0.62, wander: 1.35, jag: 0.4, salt: 7 });
    const hair = strands(n, { angle: 1.1, gap: 0.17, wander: 1.5, jag: 0.45, salt: 13 });
    const data = tiled(1024, { span: 2.4, tile: [0.6, 1.2], grout: 0.003, groutColor: hex('#c9c5be'), seed: 3 }, (u, v, tint) => {
      const cloudy = clamp01(0.5 + n.fbm(u * 2.2, v * 2.2, FREE, 6) * 1.3);
      let c = mixRgb(hex('#eceae5'), hex('#dad6cf'), cloudy * 0.85);
      const rough = 1 + n.fbm(u * 9, v * 9, FREE, 4) * 1.5;
      const a = broad(u, v);
      c = mixRgb(c, hex('#aca49a'), line(a.away, 0.11 * rough) * a.power * 0.5);
      c = mixRgb(c, hex('#857b70'), line(a.away, (0.002 + 0.007 * a.power) * rough) * a.power * 0.6);
      const b = hair(u, v);
      c = mixRgb(c, hex('#a59c90'), line(b.away, 0.0038 * rough) * b.power * 0.5);
      const lift = (tint - 0.5) * 4;
      return [c[0] + lift, c[1] + lift, c[2] + lift];
    });
    await save('stone-white', data, 1024, 1024, 82);
  },

  async 'stone-black'() {
    // Veins run in whole numbers of turns across the slab, so it repeats without a seam.
    const n = makeNoise(41);
    const S = 1024;
    const veins = [
      { du: 1, dv: 2, bend: 0.42, width: 0.0042, colour: hex('#c4bdb0'), power: 0.62, salt: 1 },
      { du: 3, dv: -1, bend: 0.36, width: 0.0035, colour: hex('#a59d8f'), power: 0.55, salt: 5 },
      { du: 4, dv: 5, bend: 0.5, width: 0.003, colour: hex('#8a847a'), power: 0.45, salt: 9 },
    ];
    const data = paint(S, S, (x, y) => {
      const [u, v] = [x / S, y / S];
      const cloudy = clamp01(0.5 + n.fbm(u * 5, v * 5, 5, 6) * 1.3);
      let c = mixRgb(hex('#19191a'), hex('#2a2a2b'), cloudy);
      const speck = n.noise(u * 220, v * 220, 220) * 5;
      for (const { du, dv, bend, width, colour, power, salt } of veins) {
        const warp = n.fbm(u * 3 + salt, v * 3 + salt * 2, 3, 6) * bend + n.noise(u * 14, v * 14 + salt, 14) * 0.008;
        const turn = u * du + v * dv + warp;
        const away = Math.abs(turn - Math.round(turn)) / Math.hypot(du, dv);
        const here = smooth(-0.12, 0.4, n.noise(u * 4 + salt * 3, v * 4 + salt, 4));
        c = mixRgb(c, colour, (line(away, width * (0.35 + here)) * 0.9 + line(away, width * 5) * 0.14) * power * here);
      }
      return [c[0] + speck, c[1] + speck, c[2] + speck];
    });
    await save('stone-black', data, S, S, 82);
  },

  async 'tile-grey'() {
    const n = makeNoise(53);
    const data = tiled(512, { span: 1.2, tile: [0.6, 0.6], grout: 0.005, groutColor: hex('#8f8d89'), seed: 21 }, (u, v, tint) => {
      const cloudy = clamp01(0.5 + n.fbm(u * 2.4, v * 2.4, FREE, 6) * 1.2);
      const c = mixRgb(hex('#4c4d50'), hex('#66676a'), cloudy);
      const lift = (tint - 0.5) * 7;
      return [c[0] + lift, c[1] + lift, c[2] + lift];
    });
    await save('tile-grey', data, 512, 512, 80);
  },

  async travertine() {
    const n = makeNoise(61);
    const data = tiled(1024, { span: 2.4, tile: [0.8, 0.4], bond: 0.5, grout: 0.005, groutColor: hex('#8b867d'), seed: 14 }, (u, v, tint) => {
      const band = clamp01(0.5 + n.fbm(u * 0.9, v * 7, FREE, 5) * 1.1);
      const cloudy = clamp01(0.5 + n.fbm(u * 2.2, v * 2.2, FREE, 5) * 1.1);
      let c = mixRgb(hex('#a9a297'), hex('#c2bbaf'), band);
      c = mixRgb(c, hex('#958f85'), cloudy * 0.4);
      const pore = smooth(0.42, 0.6, n.noise(u * 26, v * 90, FREE)) * smooth(0.45, 0.7, band);
      c = mixRgb(c, hex('#7d776d'), pore * 0.55);
      const lift = (tint - 0.5) * 11;
      return [c[0] + lift, c[1] + lift, c[2] + lift];
    });
    await save('travertine', data, 1024, 1024, 78);
  },

  async linen() {
    // Neutral weave; the material colour tints it and its brightness doubles as relief.
    const n = makeNoise(71);
    const threads = 96;
    const data = paint(512, 512, (x, y) => {
      const u = (x / 512) * threads;
      const v = (y / 512) * threads;
      const over = (Math.floor(u) + Math.floor(v)) % 2 === 0;
      const warp = Math.sin((u % 1) * Math.PI);
      const weft = Math.sin((v % 1) * Math.PI);
      const thread = over ? warp * (0.72 + 0.28 * weft) : weft * (0.72 + 0.28 * warp);
      const slubU = n.noise(Math.floor(u) * 0.37, (y / 512) * 8, 36, 8);
      const slubV = n.noise((x / 512) * 8, Math.floor(v) * 0.37 + 11, 8, 36);
      const melange = n.fbm((x / 512) * 6, (y / 512) * 6, 6, 5);
      const value = 208 + thread * 34 + (over ? slubU : slubV) * 16 + melange * 16;
      return [value, value - 1, value - 3];
    });
    await save('linen', data, 512, 512, 76);
  },

  async grain() {
    // Fine relief for every surface: red and green lean the surface, blue is a speckle.
    const n = makeNoise(151);
    const S = 256;
    const height = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const [u, v] = [x / S, y / S];
        height[y * S + x] = n.noise(u * 26, v * 26, 26) * 0.9 + n.noise(u * 52, v * 52 + 3, 52) * 0.55 + n.noise(u * 104, v * 104 + 7, 104) * 0.22;
      }
    }
    const at = (x: number, y: number) => height[((y + S) % S) * S + ((x + S) % S)];
    const data = paint(S, S, (x, y) => {
      const lean = (a: number, b: number) => 128 + (a - b) * 150;
      const [u, v] = [x / S, y / S];
      const speck = n.noise(u * 90, v * 90, 90) * 0.34 + n.noise(u * 44, v * 44, 44) * 0.3 + n.fbm(u * 8, v * 8, 8, 3) * 0.5;
      return [lean(at(x - 1, y), at(x + 1, y)), lean(at(x, y - 1), at(x, y + 1)), 128 + speck * 150];
    });
    await save('grain', data, S, S, 90);
  },

  async rug() {
    const n = makeNoise(83);
    const data = paint(1024, 1024, (x, y) => {
      const u = x / 1024;
      const v = y / 1024;
      const drift = n.fbm(u * 5, v * 5, FREE, 4);
      const wear = n.fbm(u * 46 + drift * 3, v * 9 + drift * 5, FREE, 4);
      const patch = n.fbm(u * 3.2 + 4, v * 3.2 + 9, FREE, 4);
      const lightness = smooth(-0.12, 0.2, wear + patch * 0.75);
      let c = mixRgb(hex('#a49c91'), hex('#d3cdc3'), lightness);
      c = mixRgb(c, hex('#8e877e'), smooth(0.12, 0.42, n.fbm(u * 60, v * 16, FREE, 3) - patch * 0.4) * 0.5);
      const pile = n.noise(u * 260, v * 260, FREE) * 7 + Math.sin(v * 1024 * 0.9) * 3;
      const edge = Math.min(u, v, 1 - u, 1 - v);
      const border = smooth(0.026, 0.02, edge);
      c = mixRgb(c, hex('#b8b0a4'), border * 0.8);
      return [c[0] + pile, c[1] + pile, c[2] + pile];
    });
    await save('rug', data, 1024, 1024, 74);
  },

  async wood() {
    // Neutral grain running along v; tinted by the material colour.
    const n = makeNoise(97);
    const S = 1024;
    const data = paint(S, S, (x, y) => {
      const u = x / S;
      const v = y / S;
      const bend = n.fbm(u * 3, v * 2, 3, 4, 2) * 0.35;
      const phase = u * 21 + bend * 4.4 + n.noise(u * 4, v, 4, 1) * 0.9;
      const turn = phase - Math.floor(phase);
      // Early wood fades slowly into a thin dark line of late wood.
      const ring = Math.pow(turn, 2.2) * (1 - smooth(0.93, 1, turn));
      const fibre = n.noise(u * 170, v * 6, 170, 6) * 0.5 + n.noise(u * 330, v * 9, 330, 9) * 0.5;
      const pore = smooth(0.34, 0.62, n.noise(u * 300, v * 22, 300, 22)) * (0.35 + 0.65 * ring);
      const value = 222 - ring * 36 + fibre * 26 - pore * 40;
      return [value, value * 0.985, value * 0.962];
    });
    await save('wood', data, S, S, 74);
  },

  async pavers() {
    // Grey interlocking blocks with small white inserts, as in the forecourt photo.
    const n = makeNoise(101);
    const span = 2.4;
    const size = 1024;
    const rand = random(77);
    const tint = Array.from({ length: 24 * 12 }, () => rand());
    const data = paint(size, size, (x, y) => {
      const mx = (x / size) * span;
      const my = (y / size) * span;
      const row = Math.floor(my / 0.1);
      const sx = (mx + (row % 2) * 0.1) % span;
      const column = Math.floor(sx / 0.2);
      const lx = sx - column * 0.2;
      const ly = my - row * 0.1;
      const edge = Math.min(lx, 0.2 - lx, ly, 0.1 - ly);
      const t = tint[(row % 24) * 12 + (column % 12)];
      const speck = n.noise(mx * 70, my * 70, 168) * 9 + n.fbm(mx * 5, my * 5, 12, 4) * 16;
      let c = mixRgb(hex('#76777a'), hex('#8a8a8a'), t);
      c = [c[0] + speck, c[1] + speck, c[2] + speck];
      c = mixRgb(c, hex('#55555a'), (1 - smooth(0.0015, 0.005, edge)) * 0.75);
      const course = Math.floor(my / 0.2);
      const dx = Math.abs(((mx + (course % 2) * 0.2) % 0.4) - 0.2);
      const dy = Math.abs(my - (course + 0.5) * 0.2);
      const inside = Math.max(dx, dy);
      c = mixRgb(c, hex('#55555a'), (1 - smooth(0.049, 0.054, inside)) * 0.8);
      return mixRgb(c, [214 + speck * 0.6, 211 + speck * 0.6, 204 + speck * 0.6], 1 - smooth(0.042, 0.047, inside));
    });
    await save('pavers', data, size, size, 74);
  },

  async asphalt() {
    const n = makeNoise(113);
    const data = paint(512, 512, (x, y) => {
      const u = x / 512;
      const v = y / 512;
      const stone = n.noise(u * 128, v * 128, 128) * 20 + n.noise(u * 64, v * 64, 64) * 10;
      const worn = n.fbm(u * 4, v * 4, 4, 5) * 26;
      const value = 112 + stone + worn;
      return [value, value - 1, value - 3];
    });
    await save('asphalt', data, 512, 512, 66);
  },

  async lawn() {
    const n = makeNoise(127);
    const data = paint(512, 512, (x, y) => {
      const u = x / 512;
      const v = y / 512;
      const patch = clamp01(0.5 + n.fbm(u * 5, v * 5, 5, 4) * 1.3);
      const blade = clamp01(0.5 + n.noise(u * 110, v * 60, 110, 60) * 0.9 + n.noise(u * 60, v * 128, 60, 128) * 0.5);
      let c = mixRgb(hex('#4a5a2b'), hex('#7d8d47'), patch * 0.55 + blade * 0.45);
      c = mixRgb(c, hex('#a39d5c'), smooth(0.62, 0.95, patch) * 0.35);
      const shade = (blade - 0.5) * 26;
      return [c[0] + shade, c[1] + shade, c[2] + shade * 0.7];
    });
    await save('lawn', data, 512, 512, 70);
  },

  async prints() {
    // Everything with a motif on one sheet: pictures, cushions and a second rug. The places are
    // listed in `PRINT` in src/three/interior/kit.ts.
    const n = makeNoise(163);
    const S = 1280;
    const paper = (c: Rgb, x: number, y: number, amount = 7): Rgb => {
      const g = n.noise(x * 0.43, y * 0.43, FREE) * amount + n.noise(x * 0.09, y * 0.21, FREE) * amount * 0.7;
      return [c[0] + g, c[1] + g, c[2] + g];
    };
    type Shade = (u: number, v: number, x: number, y: number) => Rgb;

    /** Hills, sea and a low sun, painted in broad strokes. */
    const coast: Shade = (u, v, px, py) => {
      const x = u * 2.286;
      let c = mixRgb(hex('#ece2d0'), hex('#dcae80'), smooth(0.02, 0.52, v + n.fbm(x * 1.6, v * 7, FREE, 5) * 0.22));
      const sun = Math.hypot(x - 1.52, v - 0.33);
      c = mixRgb(c, hex('#f3dcb4'), Math.exp(-((sun / 0.3) ** 2)) * 0.5);
      c = mixRgb(c, hex('#c8743f'), 1 - smooth(0.098, 0.103, sun));
      const far = 0.47 + n.fbm(x * 1.3 + 3, 4, FREE, 5) * 0.12;
      if (v > far) c = mixRgb(hex('#a6a49b'), hex('#c2b5a0'), smooth(far, 0.56, v));
      if (v > 0.55) {
        const stroke = n.fbm(x * 2.4, v * 46, FREE, 4);
        c = mixRgb(hex('#7f908f'), hex('#4f666b'), clamp01((v - 0.55) * 3 + stroke * 0.9));
        const glitter = Math.exp(-(((x - 1.52) / (0.1 + (v - 0.55) * 0.5)) ** 2)) * smooth(-0.05, 0.25, stroke);
        c = mixRgb(c, hex('#e5bd8c'), glitter * 0.75);
      }
      const hills: [number, number, number, string, string][] = [
        [0.71, 0.2, 1.1, '#8d8069', '#a59475'],
        [0.8, 0.22, 1.7, '#5f5a4b', '#7a7058'],
        [0.92, 0.18, 1.3, '#33332d', '#49463a'],
      ];
      hills.forEach(([base, swing, scale, top, low], i) => {
        const edge = base + n.fbm(x * scale + i * 7.3, i * 3.1, FREE, 6) * swing - (x < 1 ? (1 - x) * 0.1 : 0) * (i + 1) * 0.5;
        if (v > edge) c = mixRgb(hex(top), hex(low), clamp01((v - edge) * 5 + n.fbm(x * 5, v * 24 + i, FREE, 4) * 0.8));
      });
      return paper(c, px, py);
    };

    /** Layers of sand and clay with thin bronze lines between them. */
    const dunes: Shade = (u, v, px, py) => {
      const f = v * 5.4 + n.fbm(u * 1.2 + 5, v * 1.1, FREE, 4) * 2.6 + u * 0.7;
      const band = Math.floor(f);
      const colours = ['#e8dfd0', '#cfb693', '#a9764f', '#8b8f83', '#dccbb0', '#4d4a45', '#c49a72'];
      const c = mixRgb(hex(colours[((band % 7) + 7) % 7]), hex('#efe6d8'), clamp01((f - band) * 0.35 + n.fbm(u * 9, v * 40, FREE, 3) * 0.3));
      return paper(mixRgb(c, hex('#a88350'), line(Math.min(f - band, band + 1 - f), 0.045)), px, py);
    };

    /** Height lines of an invented hill. */
    const lines: Shade = (u, v, px, py) => {
      const height = (a: number, b: number) => n.fbm(a * 1.5 + 2, b * 2.1 + 6, FREE, 3) * 15 - Math.hypot(a - 0.62, (b - 0.4) * 1.4) * 7;
      const h = height(u, v);
      const e = 1 / 900;
      const slope = Math.hypot(height(u + e, v) - h, (height(u, v + e) - h) / 1.4) / e;
      const away = Math.abs(h - Math.round(h)) / Math.max(2, slope);
      const ground = mixRgb(hex('#ece4d6'), hex('#d8c6a8'), smooth(-3, 1.4, h));
      const c = mixRgb(ground, hex('#b0693f'), 1 - smooth(0.088, 0.092, Math.hypot(u - 0.27, (v - 0.78) * 1.4)));
      return paper(mixRgb(c, hex('#6b5238'), line(away, 0.0052) * 0.85), px, py);
    };

    /** An arch, a disc and a horizon. */
    const forms: Shade = (u, v, px, py) => {
      let c = hex('#ebe2d3');
      const y = v * 1.4;
      const [ax, ay] = [u - 0.43, y - 0.72];
      if (y > 1.12) c = hex('#c7ab84');
      const arch = (r: number) => (ay < 0 ? Math.hypot(ax, ay) < r : Math.abs(ax) < r) && y < 1.12;
      if (arch(0.3)) c = hex('#8e9184');
      if (arch(0.205)) c = hex('#d9c6a7');
      if (arch(0.115)) c = hex('#4a4843');
      if (Math.hypot(u - 0.71, y - 0.36) < 0.13) c = hex('#b8683d');
      return paper(c, px, py, 9);
    };

    const plain = (colour: string): Shade => (_u, _v, px, py) => paper(hex(colour), px, py);
    const thread = (px: number, py: number): number => (Math.sin(px * 1.9) + Math.sin(py * 1.9)) * 4 + n.noise(px * 0.3, py * 0.05, FREE) * 9;

    /** Diamonds woven in two colours. */
    const lattice: Shade = (u, v, px, py) => {
      const [a, b] = [Math.abs(((u * 4) % 1) - 0.5), Math.abs(((v * 4) % 1) - 0.5)];
      const ring = (a + b) * 4.5;
      const c = mixRgb(hex('#a58d6e'), hex('#e6dccb'), smooth(0.42, 0.52, Math.abs((ring % 1) - 0.5) * 2));
      const t = thread(px, py);
      return [c[0] + t, c[1] + t, c[2] + t];
    };

    /** Bronze cloth with a group of fine lines near both sides. */
    const stripe: Shade = (u, v, px, py) => {
      const m = Math.min(u, 1 - u);
      const on = [0.17, 0.2, 0.23, 0.32].some((at, i) => Math.abs(m - at) < (i === 3 ? 0.018 : 0.006));
      const c = on ? hex('#e3d6bf') : hex('#8f6845');
      const t = thread(px, py) * 1.3 + n.fbm(u * 7, v * 7, FREE, 3) * 16;
      return [c[0] + t, c[1] + t, c[2] + t];
    };

    /** Ivory rug with a loose net of charcoal lines and a plain border. */
    const net: Shade = (u, v, px, py) => {
      const [x, y] = [u * 4 + n.fbm(u * 5, v * 5, FREE, 3) * 0.16, v * 3 + n.fbm(u * 5 + 9, v * 5, FREE, 3) * 0.16];
      const [p, q] = [x + y, x - y];
      const away = Math.min(Math.abs(p - Math.round(p)), Math.abs(q - Math.round(q)));
      const pile = n.noise(px * 0.5, py * 0.5, FREE) * 9 + n.fbm(u * 6, v * 6, FREE, 4) * 16;
      const inside = Math.min(u * 4, v * 3, 4 - u * 4, 3 - v * 3) > 0.14;
      const c = mixRgb(hex('#ddd5c8'), hex('#5b544c'), inside ? line(away, 0.055) * 0.85 : 0);
      return [c[0] + pile, c[1] + pile, c[2] + pile];
    };

    const sheet: [number, number, number, number, Shade][] = [
      [0, 0, 1024, 448, coast],
      [1024, 0, 256, 448, dunes],
      [0, 448, 320, 448, forms],
      [320, 448, 320, 448, lines],
      [640, 448, 320, 448, dunes],
      [960, 448, 320, 448, plain('#e9e1d3')],
      [0, 896, 384, 384, lattice],
      [384, 896, 384, 384, stripe],
      [768, 896, 512, 384, net],
    ];
    const data = paint(S, S, (x, y) => {
      const [cx, cy, w, h, shade] = sheet.find(([a, b, w, h]) => x >= a && x < a + w && y >= b && y < b + h)!;
      return shade((x - cx + 0.5) / w, (y - cy + 0.5) / h, x, y);
    });

    // A palm leaf pressed on paper.
    const leaf = (l: number, w: number) => `M0 0C${w} ${-l * 0.28} ${w * 0.72} ${-l * 0.78} 0 ${-l}C${-w * 0.72} ${-l * 0.78} ${-w} ${-l * 0.28} 0 0Z`;
    let blades = '';
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const l = Math.sin(Math.PI * Math.min(1, t * 0.8 + 0.16)) * 128 + 16;
      for (const side of [-1, 1]) {
        blades += `<path transform="translate(${160 + Math.sin(t * 1.4) * 16} ${392 - t * 300}) rotate(${side * (70 - t * 44)})" d="${leaf(l, 6.2)}" fill="${i % 3 ? '#66705c' : '#7f8670'}"/>`;
      }
    }
    const palm = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="448">${blades}<path d="M160 420Q160 240 176 84" stroke="#58604c" stroke-width="3.4" fill="none"/></svg>`;
    await sharp(Buffer.from(data.buffer), { raw: { width: S, height: S, channels: 3 } })
      .composite([{ input: Buffer.from(palm), left: 960, top: 448 }])
      .webp({ quality: 80, effort: 6 })
      .toFile(`${OUT}/prints.webp`);
  },

  async foliage() {
    await foliageAtlas();
  },
};

/** Twelve plant cells, 512 px each, in a 4 x 3 atlas with alpha. */
async function foliageAtlas(): Promise<void> {
  const C = 512;
  const rand = random(404);
  const between = (a: number, b: number) => a + rand() * (b - a);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(rand() * items.length)];
  const cell = (column: number, row: number, body: string) =>
    `<svg x="${column * C}" y="${row * C}" width="${C}" height="${C}" viewBox="0 0 ${C} ${C}">${body}</svg>`;

  // 0: pine. Tufts of long needles on a forked twig.
  const pine = () => {
    const back: string[] = [];
    const front: string[] = [];
    const twigs: string[] = [];
    const tuft = (x: number, y: number, angle: number, size: number) => {
      const needles = 74;
      for (let i = 0; i < needles; i++) {
        const spread = between(-1, 1);
        const a = angle + spread * 1.5;
        const l = size * between(0.62, 1.06) * (1 - Math.abs(spread) * 0.2);
        const bend = between(-0.22, 0.22);
        const x1 = x + Math.cos(a) * l;
        const y1 = y + Math.sin(a) * l;
        const mx = x + Math.cos(a + bend) * l * 0.55;
        const my = y + Math.sin(a + bend) * l * 0.55;
        const depth = rand();
        const colour = depth < 0.35 ? pick(['#26341a', '#2f3f1e', '#34461f']) : depth < 0.75 ? pick(['#4d6229', '#59702f', '#4a5f2c']) : pick(['#7f9444', '#93a552', '#a5b163']);
        (depth < 0.5 ? back : front).push(`<path d="M${x.toFixed(1)} ${y.toFixed(1)}Q${mx.toFixed(1)} ${my.toFixed(1)} ${x1.toFixed(1)} ${y1.toFixed(1)}" stroke="${colour}" stroke-width="${between(2.2, 3.6).toFixed(1)}"/>`);
      }
    };
    const root = [256, 500];
    const tips: [number, number, number, number][] = [
      [256, 150, -1.57, 128], [150, 210, -2.35, 118], [366, 205, -0.8, 118], [96, 330, -2.9, 104], [420, 326, -0.25, 104],
      [205, 300, -2.0, 112], [318, 296, -1.15, 112], [170, 412, -2.7, 96], [350, 410, -0.45, 96], [256, 392, -1.57, 108],
    ];
    for (const [x, y, a, s] of tips) {
      twigs.push(`<path d="M${root[0]} ${root[1]}Q256 ${(y + 120).toFixed(0)} ${x} ${y}" stroke="#4a3a2b" stroke-width="7" fill="none"/>`);
      tuft(x, y, a, s);
    }
    return `<g fill="none" stroke-linecap="round">${back.join('')}${twigs.join('')}${front.join('')}</g>`;
  };

  const leafPath = (l: number, w: number) => `M0 0C${w} ${-l * 0.28} ${w * 0.72} ${-l * 0.78} 0 ${-l}C${-w * 0.72} ${-l * 0.78} ${-w} ${-l * 0.28} 0 0Z`;
  const spray = (options: { count: number; length: [number, number]; ratio: number; colours: readonly string[]; radius: number; vein: string }) => {
    const items: { depth: number; svg: string }[] = [];
    for (let i = 0; i < options.count; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * options.radius;
      const x = 256 + Math.cos(a) * r;
      const y = 256 + Math.sin(a) * r;
      const l = between(...options.length);
      const w = l * options.ratio * between(0.8, 1.2);
      const angle = (Math.atan2(y - 256, x - 256) * 180) / Math.PI + 90 + between(-55, 55);
      const depth = rand();
      const colour = options.colours[Math.min(options.colours.length - 1, Math.floor(depth * options.colours.length))];
      items.push({
        depth,
        svg: `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)})"><path d="${leafPath(l, w)}" fill="${colour}"/><path d="M0 ${(-l * 0.04).toFixed(1)}V${(-l * 0.9).toFixed(1)}" stroke="${options.vein}" stroke-opacity=".45" stroke-width="1.6"/></g>`,
      });
    }
    return items.sort((p, q) => p.depth - q.depth).map((item) => item.svg).join('');
  };

  const leafy = () => spray({ count: 170, length: [58, 92], ratio: 0.2, colours: ['#2b3a20', '#3a4c28', '#4c6033', '#667a43', '#8b9a62'], radius: 205, vein: '#a9b487' });
  const shrub = () => spray({ count: 300, length: [34, 54], ratio: 0.3, colours: ['#233419', '#30471f', '#3f5b28', '#557335', '#789049'], radius: 218, vein: '#9db06e' });
  const flower = () => {
    const leaves = spray({ count: 170, length: [36, 58], ratio: 0.32, colours: ['#26381a', '#38501f', '#4e6a2c', '#6a8440'], radius: 214, vein: '#9db06e' });
    let petals = '';
    for (let i = 0; i < 46; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 190;
      const x = 256 + Math.cos(a) * r;
      const y = 256 + Math.sin(a) * r;
      const s = between(15, 25);
      const colour = pick(['#a8213a', '#c02b43', '#8e1a32', '#d0435a']);
      for (let k = 0; k < 4; k++) petals += `<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(k * 90 + between(-18, 18)).toFixed(1)})" d="${leafPath(s, s * 0.52)}" fill="${colour}"/>`;
      petals += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="#f0d9a8"/>`;
    }
    return leaves + petals;
  };

  // 4: palm frond, stem at the bottom.
  const frond = () => {
    let blades = '';
    for (let i = 0; i < 54; i++) {
      const t = i / 53;
      const y = 492 - t * 452;
      const l = (Math.sin(Math.PI * Math.min(1, t * 0.86 + 0.12)) * 218 + 24) * between(0.92, 1.06);
      for (const side of [-1, 1]) {
        const angle = side * (72 - t * 46 + between(-5, 5));
        const colour = pick(['#3b4c22', '#4c602b', '#5f7436', '#758a45']);
        blades += `<path transform="translate(256 ${y.toFixed(1)}) rotate(${angle.toFixed(1)})" d="${leafPath(l, 7.5)}" fill="${colour}"/>`;
      }
    }
    return `${blades}<path d="M256 508V40" stroke="#8b8a4c" stroke-width="7" stroke-linecap="round"/>`;
  };

  // 5: elephant ear.
  const ear = () => {
    const outline = 'M256 18C330 70 452 190 446 322C442 412 380 470 318 478C290 480 270 452 256 420C242 452 222 480 194 478C132 470 70 412 66 322C60 190 182 70 256 18Z';
    let ribs = '';
    for (let i = 0; i < 9; i++) {
      const y = 380 - i * 36;
      const reach = 180 * Math.sin(Math.PI * (0.22 + i * 0.076)) + 10;
      for (const side of [-1, 1]) ribs += `<path d="M256 ${y}Q${256 + side * reach * 0.5} ${y - 10} ${256 + side * reach} ${y - 62 + i * 3}" stroke="#9fb56a" stroke-opacity=".7" stroke-width="4" fill="none"/>`;
    }
    return `<defs><linearGradient id="ear" x1="0" x2="1"><stop offset="0" stop-color="#3f5a25"/><stop offset=".48" stop-color="#5d7a35"/><stop offset=".52" stop-color="#4b6a2b"/><stop offset="1" stop-color="#38521f"/></linearGradient></defs>
      <clipPath id="leaf"><path d="${outline}"/></clipPath><path d="${outline}" fill="url(#ear)"/><g clip-path="url(#leaf)">${ribs}</g><path d="M256 430V36" stroke="#b5c67f" stroke-width="7"/>`;
  };

  // 6: strap leaves growing from the bottom edge.
  const strap = () => {
    let blades = '';
    for (let i = 0; i < 46; i++) {
      const lean = between(-1, 1);
      const h = between(260, 470) * (1 - Math.abs(lean) * 0.32);
      const x0 = 256 + lean * 46;
      const x1 = 256 + lean * 236;
      const w = between(8, 14);
      const colour = pick(['#33461f', '#42592a', '#567038', '#738b4b']);
      blades += `<path d="M${(x0 - w).toFixed(1)} 512Q${(x0 + (x1 - x0) * 0.2 - w).toFixed(1)} ${(512 - h * 0.7).toFixed(1)} ${x1.toFixed(1)} ${(512 - h).toFixed(1)}Q${(x0 + (x1 - x0) * 0.2 + w).toFixed(1)} ${(512 - h * 0.62).toFixed(1)} ${(x0 + w).toFixed(1)} 512Z" fill="${colour}"/>`;
    }
    return blades;
  };

  // 7: cypress, dense upright scales.
  const cypress = () => {
    const items: string[] = [];
    for (let i = 0; i < 620; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 214;
      const x = 256 + Math.cos(a) * r;
      const y = 270 + Math.sin(a) * r;
      const l = between(34, 66);
      const angle = between(-32, 32);
      const depth = i / 620;
      const colour = depth < 0.4 ? pick(['#1c2a18', '#22331c']) : depth < 0.8 ? pick(['#2d4224', '#364d29']) : pick(['#4a6334', '#587140']);
      items.push(`<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)})" d="${leafPath(l, l * 0.13)}" fill="${colour}"/>`);
    }
    return items.join('');
  };

  /** Thin blades growing from the bottom edge; `tip` draws what sits on top of the tall ones. */
  const blades = (count: number, colours: readonly string[], tall: number, tip: (x: number, y: number, angle: number) => string) => {
    let back = '';
    let front = '';
    for (let i = 0; i < count; i++) {
      const lean = between(-1, 1);
      const high = i < tall;
      const h = (high ? between(400, 490) : between(190, 400)) * (1 - Math.abs(lean) * 0.26);
      const x0 = 256 + lean * 70;
      const x1 = x0 + lean * between(70, 160);
      const path = `<path d="M${x0.toFixed(1)} 512Q${(x0 + (x1 - x0) * 0.25).toFixed(1)} ${(512 - h * 0.62).toFixed(1)} ${x1.toFixed(1)} ${(512 - h).toFixed(1)}" stroke="${pick(colours)}" stroke-width="${(high ? 4.5 : between(4.5, 8)).toFixed(1)}" fill="none" stroke-linecap="round"/>`;
      if (high) front += path + tip(x1, 512 - h, (lean * 34 * Math.PI) / 180);
      else back += path;
    }
    return back + front;
  };

  // 8: meadow grass with seed heads.
  const meadow = () =>
    blades(96, ['#7d8447', '#949a58', '#a9a565', '#697540', '#b8ad72'], 24, (x, y, angle) => {
      let seeds = '';
      for (let k = 0; k < 9; k++) {
        const side = k % 2 ? 1 : -1;
        const [sx, sy] = [x - Math.sin(angle) * k * 8, y + Math.cos(angle) * k * 8];
        seeds += `<path transform="translate(${sx.toFixed(1)} ${sy.toFixed(1)}) rotate(${((angle * 180) / Math.PI + side * 32).toFixed(1)})" d="${leafPath(24, 6)}" fill="${pick(['#d2bf86', '#c2ab6d', '#e0d09c'])}"/>`;
      }
      return seeds;
    });

  // 9: lavender.
  const lavender = () =>
    blades(120, ['#5f7350', '#728660', '#86966f', '#4e6243'], 52, (x, y, angle) => {
      let bloom = '';
      for (let k = 0; k < 15; k++) {
        const [sx, sy] = [x - Math.sin(angle) * k * 7.4, y + Math.cos(angle) * k * 7.4];
        const wide = 7 + 5 * Math.sin((Math.PI * (k + 1.5)) / 16);
        for (const side of [-1, 1]) bloom += `<ellipse cx="${(sx + side * wide * 0.62).toFixed(1)}" cy="${sy.toFixed(1)}" rx="${wide.toFixed(1)}" ry="6.2" fill="${pick(['#6f629b', '#8579b2', '#5b4f88', '#9c92c4'])}"/>`;
      }
      return bloom;
    });

  // 10: bougainvillea, more colour than leaves.
  const bougainvillea = () => {
    const leaves = spray({ count: 150, length: [34, 52], ratio: 0.36, colours: ['#26381a', '#38501f', '#4e6a2c', '#6a8440'], radius: 222, vein: '#9db06e' });
    let bracts = '';
    for (let i = 0; i < 190; i++) {
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(rand()) * 208;
      const [x, y, s] = [256 + Math.cos(a) * r, 256 + Math.sin(a) * r, between(17, 27)];
      const colour = pick(['#9c3a63', '#b04e78', '#863055', '#c57396', '#a8456d']);
      const turn = between(0, 120);
      for (let k = 0; k < 3; k++) bracts += `<path transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(turn + k * 120).toFixed(1)})" d="${leafPath(s, s * 0.62)}" fill="${colour}"/>`;
    }
    return leaves + bracts;
  };

  // 11: dense round leaves for the crowns of street trees.
  const crown = () => spray({ count: 420, length: [40, 60], ratio: 0.42, colours: ['#22351a', '#2f4a20', '#3f6029', '#547a36', '#749a4c'], radius: 226, vein: '#a8c07c' });

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${C * 4}" height="${C * 3}">
    ${cell(0, 0, pine())}${cell(1, 0, leafy())}${cell(2, 0, shrub())}${cell(3, 0, flower())}
    ${cell(0, 1, frond())}${cell(1, 1, ear())}${cell(2, 1, strap())}${cell(3, 1, cypress())}
    ${cell(0, 2, meadow())}${cell(1, 2, lavender())}${cell(2, 2, bougainvillea())}${cell(3, 2, crown())}</svg>`;
  const { data, info } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

  // Fill transparent texels with the average colour of their cell so mipmaps stay green at the edges.
  for (let row = 0; row < 3; row++) {
    for (let column = 0; column < 4; column++) {
      const sum = [0, 0, 0];
      let weight = 0;
      const each = (fn: (i: number) => void) => {
        for (let y = row * C; y < (row + 1) * C; y++) for (let x = column * C; x < (column + 1) * C; x++) fn((y * info.width + x) * 4);
      };
      each((i) => {
        const a = data[i + 3];
        if (a < 200) return;
        sum[0] += data[i];
        sum[1] += data[i + 1];
        sum[2] += data[i + 2];
        weight++;
      });
      const mean = sum.map((s) => s / Math.max(1, weight));
      each((i) => {
        const a = data[i + 3] / 255;
        if (a > 0.98) return;
        for (let k = 0; k < 3; k++) data[i + k] = Math.round(a < 0.02 ? mean[k] : mix(mean[k], data[i + k], a));
      });
    }
  }
  await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } })
    .webp({ quality: 80, alphaQuality: 80, effort: 6, exact: true } as WebpOptions)
    .toFile(`${OUT}/foliage.webp`);
}

await mkdir(OUT, { recursive: true });
const wanted = process.argv.slice(2);
for (const [name, build] of Object.entries(textures)) {
  if (wanted.length && !wanted.includes(name)) continue;
  const start = performance.now();
  await build();
  const { size } = await stat(`${OUT}/${name}.webp`);
  console.log(`${name.padEnd(14)} ${(size / 1024).toFixed(0).padStart(5)} KB  ${((performance.now() - start) / 1000).toFixed(1)} s`);
}
