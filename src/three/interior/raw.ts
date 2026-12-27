import type { MeshArrays } from '../geometry/MeshBuilder.ts';
import { buildApartment } from './apartment.ts';
import { INTERIOR_PARTS, type InteriorPart, type MirrorPlane } from './kit.ts';
import { atlasCoordinates, atlasParts, packAtlas, vertexLayout } from './lightmap.ts';

/** The furnished apartment as plain arrays. */
export interface RawApartment {
  parts: Record<InteriorPart, MeshArrays>;
  mirrors: MirrorPlane[];
  /** Vertices with light of their own and where each part starts among them. */
  total: number;
  offsets: Partial<Record<InteriorPart, number>>;
}

export function rawApartment(): RawApartment {
  const kit = buildApartment();
  packAtlas(kit);
  const parts = {} as Record<InteriorPart, MeshArrays>;
  for (const part of INTERIOR_PARTS) {
    parts[part] = kit.parts[part].toArrays();
    if (atlasParts.includes(part)) parts[part].attributes.push({ name: 'aLight', size: 2, data: atlasCoordinates(kit.parts[part]) });
  }
  return { parts, mirrors: kit.mirrors, ...vertexLayout(kit) };
}
