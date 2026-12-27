import { BufferAttribute, Matrix4, type BufferGeometry } from 'three';
import { mainBuilding, project, tour, tourUnit } from '../../config/index.ts';
import type { MeshBuilder } from '../geometry/MeshBuilder.ts';
import { buildBuilding, BUILDING_PARTS, NEIGHBOUR, type BuildingOptions } from './buildingGeometry.ts';
import { buildGym } from './gym.ts';
import { computeMassing } from './massing.ts';
import { buildSite, SITE_PARTS, type Sign } from './siteGeometry.ts';

// What the browser draws outdoors and what the bake script shades, described once.

export const MAIN_OPTIONS: BuildingOptions = { shell: { level: tour.level, bay: tourUnit.bays[1] } };
export const neighbour = project.buildings.find((b) => b.id !== project.mainBuilding);
export const NEIGHBOUR_OPTIONS: BuildingOptions = { simple: true };
export const NEIGHBOUR_PLACE = new Matrix4().makeRotationY(NEIGHBOUR.turn).setPosition(NEIGHBOUR.x, 0, NEIGHBOUR.z);

/** Names on the first slab edge: the letter of the block above its entrance, the fitness room above its windows. */
export function signs(): Sign[] {
  const m = computeMassing(mainBuilding);
  const over = (text: string, from: number, to: number): Sign => ({ text, x: (m.edges[from] + m.edges[to + 1]) / 2, y: m.levels[0].y - 0.21, z: m.balcony + 0.005 });
  const { sign, entranceBay, gym } = mainBuilding;
  return [over(sign, entranceBay, entranceBay), ...(gym ? [over('FITNESS', ...gym)] : [])];
}

export const SECTIONS = ['main', 'neighbour', 'site', 'gym'] as const;
/** Per vertex: how open the place is, and how much light it gets from lit windows at night. */
export interface Baked {
  open: Uint8Array;
  warm: Uint8Array;
}
export type Shade = Partial<Record<(typeof SECTIONS)[number], Baked>>;

/** Splits the baked file: the length of every section, then both values in drawing order. */
export function splitShade(file: Uint8Array | null): Shade {
  const head = SECTIONS.length * 4;
  if (!file || file.length < head) return {};
  const view = new DataView(file.buffer, file.byteOffset, head);
  const sizes = SECTIONS.map((_, i) => view.getUint32(i * 4, true));
  const total = sizes.reduce((a, b) => a + b, 0);
  if (file.length !== head + total * 2) return {};
  let at = head;
  return Object.fromEntries(
    SECTIONS.map((name, i) => {
      at += sizes[i];
      return [name, { open: file.subarray(at - sizes[i], at), warm: file.subarray(at - sizes[i] + total, at + total) }];
    }),
  );
}

/** Adds the baked values to the geometry of every part; fully open when nothing fitting has been baked. */
export function shadeParts(parts: readonly { builder: MeshBuilder; geometry: BufferGeometry }[], baked: Baked | undefined): void {
  const usable = baked?.open.length === parts.reduce((n, p) => n + p.builder.vertexCount, 0) ? baked : null;
  let at = 0;
  for (const { builder, geometry } of parts) {
    const n = builder.vertexCount;
    at += n;
    geometry.setAttribute('aOpen', new BufferAttribute(usable ? usable.open.slice(at - n, at) : new Uint8Array(n).fill(255), 1, true));
    geometry.setAttribute('aWarm', new BufferAttribute(usable ? usable.warm.slice(at - n, at) : new Uint8Array(n), 1, true));
  }
}

interface Piece {
  section: (typeof SECTIONS)[number];
  builder: MeshBuilder;
  matrix: Matrix4 | null;
  /** Hides the sky from other surfaces. */
  solid: boolean;
  /** Light it gives to its neighbourhood at night, for each vertex or for all of them. */
  lit: number | ((vertex: number) => number);
}

const CLEAR = new Set(['glass', 'clear', 'screen', 'water', 'lamp']);

export function exteriorModel(): Piece[] {
  const main = buildBuilding(mainBuilding, MAIN_OPTIONS).parts;
  const other = neighbour && buildBuilding(neighbour, NEIGHBOUR_OPTIONS).parts;
  const site = buildSite(project.brand.gate, signs()).parts;
  const gym = buildGym(mainBuilding, computeMassing(mainBuilding));
  // Windows with a lamp behind them carry a half in their kind.
  const windows = (b: MeshBuilder): Piece['lit'] => {
    const pane = b.toGeometry().attributes.aPane.array;
    return (i) => (pane[i * 4 + 3] % 1 > 0.25 ? 0.62 : 0);
  };
  const shine = gym.vertexCount ? gym.toGeometry().attributes.aGlow.array : [];
  const facade = (section: 'main' | 'neighbour', parts: typeof main, matrix: Matrix4 | null) =>
    BUILDING_PARTS.map((p): Piece => ({ section, builder: parts[p], matrix, solid: !CLEAR.has(p), lit: p === 'pane' ? windows(parts[p]) : 0 }));
  return [
    ...facade('main', main, null),
    ...(other ? facade('neighbour', other, NEIGHBOUR_PLACE) : []),
    ...SITE_PARTS.map((p): Piece => ({ section: 'site', builder: site[p], matrix: null, solid: !CLEAR.has(p), lit: p === 'glazing' ? 0.5 : 0 })),
    { section: 'gym', builder: gym, matrix: null, solid: true, lit: (i) => 0.24 + 1.4 * shine[i] },
  ];
}
