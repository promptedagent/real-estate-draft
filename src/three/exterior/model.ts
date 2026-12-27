import { Matrix4 } from 'three';
import { mainBuilding, project, tour, tourUnit } from '../../config/index.ts';
import type { MeshBuilder } from '../geometry/MeshBuilder.ts';
import { buildBuilding, BUILDING_PARTS, NEIGHBOUR, type BuildingOptions } from './buildingGeometry.ts';
import { computeMassing } from './massing.ts';
import { buildSite, SITE_PARTS } from './siteGeometry.ts';

// What the browser draws outdoors and what the bake script shades, described once.

export const MAIN_OPTIONS: BuildingOptions = { shell: { level: tour.level, bay: tourUnit.bays[1] } };
export const neighbour = project.buildings.find((b) => b.id !== project.mainBuilding);
export const NEIGHBOUR_OPTIONS: BuildingOptions = { simple: true };
export const NEIGHBOUR_PLACE = new Matrix4().makeRotationY(NEIGHBOUR.turn).setPosition(NEIGHBOUR.x, 0, NEIGHBOUR.z);

/** Position of the block letter on the first slab edge, above the entrance. */
export function signPlace(): { text: string; x: number; y: number; z: number } {
  const m = computeMassing(mainBuilding);
  const bay = mainBuilding.entranceBay;
  return { text: mainBuilding.sign, x: (m.edges[bay] + m.edges[bay + 1]) / 2, y: m.levels[0].y - 0.21, z: m.balcony + 0.005 };
}

export const SECTIONS = ['main', 'neighbour', 'site'] as const;
export type Shade = Record<(typeof SECTIONS)[number], Uint8Array | null>;

/** Splits the baked file: three lengths, then one byte per vertex in drawing order. */
export function splitShade(file: Uint8Array | null): Shade {
  const shade: Shade = { main: null, neighbour: null, site: null };
  if (!file || file.length < 12) return shade;
  const view = new DataView(file.buffer, file.byteOffset, 12);
  let at = 12;
  SECTIONS.forEach((name, i) => {
    const size = view.getUint32(i * 4, true);
    shade[name] = file.subarray(at, at + size);
    at += size;
  });
  return at === file.length ? shade : { main: null, neighbour: null, site: null };
}

/** One byte per vertex for every part; fully open when nothing fitting has been baked. */
export function openness(parts: readonly MeshBuilder[], baked: Uint8Array | null): Uint8Array[] {
  const usable = baked?.length === parts.reduce((n, b) => n + b.vertexCount, 0) ? baked : null;
  let at = 0;
  return parts.map(({ vertexCount: n }) => {
    at += n;
    return usable ? usable.slice(at - n, at) : new Uint8Array(n).fill(255);
  });
}

interface Piece {
  section: (typeof SECTIONS)[number];
  builder: MeshBuilder;
  matrix: Matrix4 | null;
  /** Hides the sky from other surfaces. */
  solid: boolean;
}

const CLEAR = new Set(['glass', 'screen', 'water', 'lamp']);

export function exteriorModel(): Piece[] {
  const main = buildBuilding(mainBuilding, MAIN_OPTIONS).parts;
  const other = neighbour && buildBuilding(neighbour, NEIGHBOUR_OPTIONS).parts;
  const site = buildSite(project.brand.gate, signPlace()).parts;
  return [
    ...BUILDING_PARTS.map((p): Piece => ({ section: 'main', builder: main[p], matrix: null, solid: !CLEAR.has(p) })),
    ...(other ? BUILDING_PARTS.map((p): Piece => ({ section: 'neighbour', builder: other[p], matrix: NEIGHBOUR_PLACE, solid: !CLEAR.has(p) })) : []),
    ...SITE_PARTS.map((p): Piece => ({ section: 'site', builder: site[p], matrix: null, solid: !CLEAR.has(p) })),
  ];
}
