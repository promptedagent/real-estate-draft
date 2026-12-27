import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { BufferAttribute, Color, Group, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3 } from 'three';
import { mainBuilding } from '../../config/index.ts';
import { random } from '../geometry/MeshBuilder.ts';
import type { SiteMaterials } from '../materials/site.ts';
import { stage } from '../stage.ts';
import { computeMassing } from './massing.ts';
import { PLANT_KINDS, plantGeometry } from './plants.ts';
import { SITE_PARTS, type Site as SiteModel } from './siteGeometry.ts';

const UP = new Vector3(0, 1, 0);

/** Position of the block letter on the first slab edge, above the entrance. */
export function signPlace() {
  const m = computeMassing(mainBuilding);
  const bay = mainBuilding.entranceBay;
  return { text: mainBuilding.sign, x: (m.edges[bay] + m.edges[bay + 1]) / 2, y: m.levels[0].y - 0.21, z: m.balcony + 0.005 };
}

export function Site({ site, materials, shade }: { site: SiteModel; materials: SiteMaterials; shade: Uint8Array | null }) {
  const group = useMemo(() => {
    const root = new Group();
    let offset = 0;
    for (const part of SITE_PARTS) {
      const geometry = site.parts[part].toGeometry();
      const count = geometry.attributes.position.count;
      const open = shade ? shade.slice(offset, offset + count) : new Uint8Array(count).fill(255);
      offset += count;
      geometry.setAttribute('aOpen', new BufferAttribute(open, 1, true));
      const mesh = new Mesh(geometry, materials.parts[part]);
      mesh.name = `site-${part}`;
      mesh.receiveShadow = part !== 'lamp';
      mesh.castShadow = part === 'solid';
      root.add(mesh);
    }

    const rand = random(88);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const tint = new Color();
    for (const kind of PLANT_KINDS) {
      const items = site.plants.filter((p) => p.kind === kind);
      if (!items.length) continue;
      const mesh = new InstancedMesh(plantGeometry(kind).toGeometry(), materials.foliage, items.length);
      items.forEach((p, i) => {
        matrix.compose(new Vector3(p.x, p.y, p.z), turn.setFromAxisAngle(UP, p.turn), new Vector3(p.scale, p.scale * (0.9 + rand() * 0.2), p.scale));
        mesh.setMatrixAt(i, matrix);
        mesh.setColorAt(i, tint.setRGB(0.95 + rand() * 0.35, 0.95 + rand() * 0.3, 0.85 + rand() * 0.25));
      });
      mesh.name = `plant-${kind}`;
      mesh.castShadow = true;
      mesh.receiveShadow = kind !== 'strap';
      mesh.computeBoundingSphere();
      root.add(mesh);
    }
    return root;
  }, [site, materials, shade]);

  useFrame(() => {
    const n = stage.night.value;
    materials.lampMaterial.color.setRGB(0.62 + 2.6 * n, 0.62 + 1.7 * n, 0.6 + 0.8 * n);
  });

  useEffect(() => {
    stage.shadowsDirty = true;
    stage.invalidate();
    return () =>
      group.traverse((object) => {
        if (object instanceof Mesh) object.geometry.dispose();
      });
  }, [group]);

  return <primitive object={group} />;
}
