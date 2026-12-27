import { createHash } from 'node:crypto';
import type { exteriorModel } from '../../src/three/exterior/model.ts';
import type { MeshBuilder } from '../../src/three/geometry/MeshBuilder.ts';
import { INTERIOR_PARTS, type Kit } from '../../src/three/interior/kit.ts';
import { SUN_COLOUR, SUN_POWER, sunDirection } from '../../src/three/stage.ts';

/** Identifies the geometry and the light that a stored result belongs to. */
function fingerprint(builders: readonly MeshBuilder[], light = ''): string {
  const hash = createHash('sha1').update(light);
  for (const b of builders) hash.update(new Float32Array(b.position)).update(new Uint32Array(b.index));
  return hash.digest('hex').slice(0, 16);
}

const sun = [...sunDirection.toArray().map((n) => n.toFixed(4)), ...SUN_COLOUR, SUN_POWER].join();

export const interiorPrint = (kit: Kit): string => fingerprint(INTERIOR_PARTS.map((p) => kit.parts[p]), sun);
export const exteriorPrint = (model: ReturnType<typeof exteriorModel>): string => fingerprint(model.map((m) => m.builder));
