import type { BuildingConfig } from '../../config/types.ts';
import { random, type MeshBuilder } from '../geometry/MeshBuilder.ts';
import type { Massing } from './massing.ts';
import type { PlantKind } from './plants.ts';
import { chair, lounger, painter, parasol, pot, sofa, solarPanel, table, trough, type PaintName } from './props.ts';

// Signs of life outside the apartments: seats, tables and plants on balconies, furnished
// terraces and panels on the roof. Which home has what is invented.

/** A plant that moves with its storey. */
export interface Pot {
  kind: PlantKind;
  x: number;
  y: number;
  z: number;
  scale: number;
  turn: number;
  storey: number;
}

const CLOTHS: readonly PaintName[] = ['linen', 'linen', 'sage', 'terracotta', 'render'];
const POTS: readonly PaintName[] = ['terracotta', 'charcoal', 'render', 'sandstone'];

export function furnishBalconies(decor: MeshBuilder, building: BuildingConfig, m: Massing, skip: { level: number; bay: number } | undefined, roofIndex: number): Pot[] {
  const paint = painter(decor);
  const { frame } = decor;
  const rand = random(613);
  const pots: Pot[] = [];
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rand() * list.length)];

  const potted = (kind: PlantKind, x: number, z: number, y: number, storey: number, size: number, r: number, h: number) => {
    frame.at(x, y, z, 0, () => pot(paint, r, h, pick(POTS)));
    pots.push({ kind, x, y: y + h - 0.04, z, scale: size, turn: rand() * 6.3, storey });
  };
  /** `room` is the free width to both sides, which hanging flowers must not leave. */
  const boxed = (x: number, z: number, y: number, storey: number, w: number, d: number, h: number, kinds: readonly PlantKind[], turn = 0, room = Infinity) => {
    // Hanging flowers need a box that stands out from the white wall.
    const hanging = kinds.length === 1;
    const colour = pick(POTS);
    frame.at(x, y, z, turn, () => trough(paint, w, d, h, hanging && colour !== 'charcoal' ? 'terracotta' : colour));
    const count = Math.max(2, Math.round(w / 0.42));
    for (let i = 0; i < count; i++) {
      const kind = pick(kinds);
      const scale = 0.5 + rand() * 0.24;
      const reach = hanging ? Math.max(0, room - scale * 1.45) : Infinity;
      const s = Math.max(-reach, Math.min(reach, ((i + 0.5) / count - 0.5) * (w - 0.1)));
      pots.push({ kind, x: x + Math.cos(turn) * s, y: y + h - (hanging ? 0.02 : 0.08), z: z - Math.sin(turn) * s, scale, turn: rand() * 6.3, storey });
    }
  };

  /** One straight balcony, seen from outside: x to the right, z from the wall to the glass. */
  const balcony = (x: number, y: number, z: number, out: 1 | -1, width: number, storey: number) => {
    const roll = rand();
    const at = (dx: number, dz: number, turn: number, fn: () => void) => frame.at(x + dx * out, y, z + dz * out, turn + (out > 0 ? 0 : Math.PI), fn);
    const cloth = pick(CLOTHS);
    if (roll < 0.34) {
      // A tree keeps its crown clear of the screen to the neighbours, the table makes room for it.
      const tree = rand() < 0.5;
      const aside = tree ? -0.4 : 0;
      at(aside, 0.62, 0, () => table(paint, 0.29));
      at(aside - 0.72, 0.58, 0.9, () => chair(paint, cloth));
      at(aside + 0.72, 0.58, -0.9, () => chair(paint, cloth));
      if (tree) potted('olive', x + (width / 2 - 0.82) * out, z + 0.62 * out, y, storey, 0.27 + rand() * 0.07, 0.2, 0.38);
    } else if (roll < 0.52) {
      at(-0.3, 0.52, 0, () => sofa(paint, 1.5, cloth));
      at(0.85, 0.6, 0, () => table(paint, 0.22, 0.44));
    } else if (roll < 0.78) {
      boxed(x, z + 0.86 * out, y, storey, Math.min(width - 0.8, 1.9), 0.28, 0.36, rand() < 0.16 ? ['bougainvillea'] : ['shrub', 'strap', 'flowers', 'lavender'], 0, width / 2);
      if (rand() < 0.4) at(0.2, 0.42, 0.3, () => chair(paint, cloth));
    } else if (roll < 0.9) {
      potted(rand() < 0.5 ? 'olive' : 'ear', x - (width / 2 - 0.92) * out, z + 0.62 * out, y, storey, 0.32 + rand() * 0.1, 0.22, 0.4);
    }
  };

  for (const l of m.levels) {
    decor.set('aFloor', l.level);
    const floor = l.y;
    const first = l.config.bays[0];
    for (const [openings, z, out] of [[l.config.front, 0, 1], [l.config.rear, -m.depth, -1]] as const) {
      openings.forEach((spec, i) => {
        const kind = typeof spec === 'string' ? spec : spec.kind;
        const bay = first + i;
        if (kind === 'loggia' || kind === 'corner' || kind === 'core' || kind === 'none' || kind === 'blank' || kind === 'small') return;
        if (skip && skip.level === l.level && skip.bay === bay) return;
        balcony((m.edges[bay] + m.edges[bay + 1]) / 2, floor, z, out, m.edges[bay + 1] - m.edges[bay], l.level);
      });
    }

    // Terraces left and right of the narrower upper storeys.
    for (const [from, to] of [[l.slabX0, l.x0 - m.balcony], [l.x1 + m.balcony, l.slabX1]] as const) {
      const wide = to - from;
      if (wide < 1.6) continue;
      const middle = (from + to) / 2;
      const outer = from < 0 ? from + 0.55 : to - 0.55;
      for (const z of [-13.4, -10.6, -4.4, -1.6]) boxed(outer, z, floor, l.level, 2.1, 0.42, 0.5, ['shrub', 'shrub', 'lavender', 'strap', 'grass'], Math.PI / 2);
      potted('olive', outer, -7.6, floor, l.level, 0.62, 0.36, 0.6);
      for (const z of [-9.4, -7.7]) frame.at(middle, floor, z, from < 0 ? -Math.PI / 2 : Math.PI / 2, () => lounger(paint, pick(CLOTHS)));
      frame.at(middle, floor, -8.55, 0.3, () => parasol(paint, 'linen', Math.min(1.4, wide / 2)));
      if (wide > 3) {
        frame.at(middle, floor, -3.6, 0, () => sofa(paint, 2.3, 'linen'));
        frame.at(middle, floor, -2.3, 0, () => table(paint, 0.42, 0.36));
        frame.at(middle - 1.1, floor, -1.5, 2.5, () => chair(paint, 'linen'));
        frame.at(middle + 1.1, floor, -1.5, -2.5, () => chair(paint, 'linen'));
      }
    }
  }

  // Lounge below the pergola.
  if (building.pergola) {
    const l = m.levels.find((item) => item.level === building.pergola!.level)!;
    const x = (m.edges[building.pergola.bays[0]] + m.edges[building.pergola.bays[1] + 1]) / 2;
    decor.set('aFloor', l.level);
    frame.at(x + 1.6, l.y, -3.9, 0, () => sofa(paint, 2.6, 'linen'));
    frame.at(x + 1.6, l.y, -2.5, 0, () => table(paint, 0.5, 0.36));
    frame.at(x - 1.2, l.y, -2.4, 1.6, () => chair(paint, 'sage'));
    potted('olive', x + 3.4, -1, l.y, l.level, 0.5, 0.32, 0.55);
  }

  // Solar panels face the street, which is south.
  decor.set('aFloor', roofIndex);
  const { roof } = m;
  for (const z of [-3.2, -6.0]) for (let x = roof.x0 + 2; x < roof.x1 - 1.6; x += 1.12) frame.at(x, roof.y, z, 0, () => solarPanel(paint));
  return pots;
}
