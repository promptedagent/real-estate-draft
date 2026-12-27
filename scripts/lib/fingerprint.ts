import { createHash } from 'node:crypto';
import type { exteriorModel } from '../../src/three/exterior/model.ts';
import type { MeshBuilder } from '../../src/three/geometry/MeshBuilder.ts';
import { INTERIOR_PARTS, type Kit } from '../../src/three/interior/kit.ts';

/** Identifies the geometry that stored light belongs to. */
function fingerprint(builders: readonly MeshBuilder[]): string {
  const hash = createHash('sha1');
  for (const b of builders) hash.update(new Float32Array(b.position)).update(new Uint32Array(b.index));
  return hash.digest('hex').slice(0, 16);
}

export const interiorPrint = (kit: Kit): string => fingerprint(INTERIOR_PARTS.map((p) => kit.parts[p]));
export const exteriorPrint = (model: ReturnType<typeof exteriorModel>): string => fingerprint(model.map((m) => m.builder));
