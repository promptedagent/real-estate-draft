import type { Chart, MeshBuilder } from '../geometry/MeshBuilder.ts';
import { INTERIOR, INTERIOR_PARTS, type InteriorPart, type Kit } from './kit.ts';

// Layout of the baked light. The bake script and the browser run the same code on the same
// geometry, so only pixels and bytes are stored, never coordinates.

export const ATLAS_SIZE = 1536;
const GUTTER = 2;

export const atlasParts = INTERIOR_PARTS.filter((p) => INTERIOR[p].light === 'atlas');
export const vertexParts = INTERIOR_PARTS.filter((p) => INTERIOR[p].light === 'vertex');

function tryPack(charts: readonly Chart[], size: number, density: number): boolean {
  let x = GUTTER;
  let y = GUTTER;
  let row = 0;
  for (const c of charts) {
    c.pw = Math.max(3, Math.ceil(c.w * density * c.density) + 1);
    c.ph = Math.max(3, Math.ceil(c.h * density * c.density) + 1);
  }
  for (const c of [...charts].sort((a, b) => b.ph - a.ph || b.pw - a.pw)) {
    if (x + c.pw + GUTTER > size) {
      x = GUTTER;
      y += row + GUTTER;
      row = 0;
    }
    if (c.pw + 2 * GUTTER > size || y + c.ph + GUTTER > size) return false;
    c.x = x;
    c.y = y;
    x += c.pw + GUTTER;
    row = Math.max(row, c.ph);
  }
  return true;
}

/** Places every chart in one square atlas at the highest density that fits. */
export function packAtlas(k: Kit, size = ATLAS_SIZE): Chart[] {
  const charts = atlasParts.flatMap((p) => k.parts[p].charts ?? []);
  let low = 4;
  let high = 400;
  for (let i = 0; i < 24; i++) {
    const middle = (low + high) / 2;
    if (tryPack(charts, size, middle)) low = middle;
    else high = middle;
  }
  tryPack(charts, size, low);
  return charts;
}

/** Atlas coordinates for the vertices of one part. Chart edges land on texel centres. */
export function atlasCoordinates(b: MeshBuilder, size = ATLAS_SIZE): Float32Array<ArrayBuffer> {
  const out = new Float32Array(b.vertexCount * 2);
  for (const c of b.charts ?? []) {
    const uu = c.w * c.w;
    const vv = c.h * c.h;
    for (let i = c.vertex; i < c.vertex + c.count; i++) {
      const d = [0, 1, 2].map((k) => b.position[i * 3 + k] - c.p0[k]);
      const s = (d[0] * c.du[0] + d[1] * c.du[1] + d[2] * c.du[2]) / uu;
      const t = (d[0] * c.dv[0] + d[1] * c.dv[1] + d[2] * c.dv[2]) / vv;
      out[i * 2] = (c.x + 0.5 + s * (c.pw - 1)) / size;
      out[i * 2 + 1] = (c.y + 0.5 + t * (c.ph - 1)) / size;
    }
  }
  return out;
}

/** Position of each vertex-lit part inside the baked byte file. */
export function vertexLayout(k: Kit): { total: number; offsets: Partial<Record<InteriorPart, number>> } {
  let total = 0;
  const offsets: Partial<Record<InteriorPart, number>> = {};
  for (const p of vertexParts) {
    offsets[p] = total;
    total += k.parts[p].vertexCount;
  }
  return { total, offsets };
}
