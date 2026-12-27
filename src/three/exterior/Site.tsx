import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { Color, Group, InstancedMesh, Matrix4, Mesh, PlaneGeometry, Quaternion, Vector3 } from 'three';
import { useApp, type Quality } from '../../state/store.ts';
import { random } from '../geometry/MeshBuilder.ts';
import { createGlimMaterial, createHaloMaterial, type SiteMaterials } from '../materials/site.ts';
import { ORDER } from '../order.ts';
import { stage } from '../stage.ts';
import { shadeParts, type Baked } from './model.ts';
import { PLANT_KINDS, plantGeometry, type PlantKind } from './plants.ts';
import { SITE_PARTS, type Site as SiteModel } from './siteGeometry.ts';

const UP = new Vector3(0, 1, 0);
/** Share of the filling plants that is drawn. */
const FILL: Record<Quality, number> = { high: 1, medium: 0.5, low: 0.12 };
const MEADOW = new Color().setRGB(0.70, 0.74, 0.72);
/** Low plants whose shadows are too small to matter. */
const FLAT = new Set<PlantKind>(['strap', 'grass', 'lavender', 'agave']);

export function Site({ site, materials, shade }: { site: SiteModel; materials: SiteMaterials; shade: Baked | undefined }) {
  const quality = useApp((s) => s.quality);
  const { group, plants, glims } = useMemo(() => {
    const root = new Group();
    const shaded = SITE_PARTS.map((part) => ({ builder: site.parts[part], geometry: site.parts[part].toGeometry() }));
    shadeParts(shaded, shade);
    for (const [i, part] of SITE_PARTS.entries()) {
      const mesh = new Mesh(shaded[i].geometry, materials.parts[part]);
      mesh.name = `site-${part}`;
      mesh.receiveShadow = part !== 'lamp';
      mesh.castShadow = part === 'solid';
      mesh.renderOrder = ORDER.site;
      root.add(mesh);
    }

    const rand = random(88);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const tint = new Color();
    const planted: { mesh: InstancedMesh; always: number; filling: number }[] = [];
    for (const kind of PLANT_KINDS) {
      const always = site.plants.filter((p) => p.kind === kind && !p.extra);
      // In random order, so that fewer of them still cover the same ground.
      const filling = site.plants
        .filter((p) => p.kind === kind && p.extra)
        .map((p) => ({ p, at: rand() }))
        .sort((a, b) => a.at - b.at)
        .map(({ p }) => p);
      const items = [...always, ...filling];
      if (!items.length) continue;
      const mesh = new InstancedMesh(plantGeometry(kind).toGeometry(), materials.foliage, items.length);
      items.forEach((p, i) => {
        matrix.compose(new Vector3(p.x, p.y, p.z), turn.setFromAxisAngle(UP, p.turn), new Vector3(p.scale, p.scale * (0.9 + rand() * 0.2), p.scale));
        mesh.setMatrixAt(i, matrix);
        tint.setRGB(0.95 + rand() * 0.35, 0.95 + rand() * 0.3, 0.85 + rand() * 0.25);
        // Wild grass stays close to the colour of the ground it grows from.
        mesh.setColorAt(i, kind === 'grass' ? tint.multiply(MEADOW) : tint);
      });
      mesh.name = `plant-${kind}`;
      mesh.castShadow = mesh.receiveShadow = !FLAT.has(kind);
      mesh.renderOrder = ORDER.plants;
      mesh.computeBoundingSphere();
      planted.push({ mesh, always: always.length, filling: filling.length });
      root.add(mesh);
    }

    const pools = new InstancedMesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), createGlimMaterial(), site.glims.length);
    turn.identity();
    site.glims.forEach(([x, y, z, reach], i) => pools.setMatrixAt(i, matrix.compose(new Vector3(x, y, z), turn, new Vector3(reach, 1, reach))));
    pools.name = 'glims';
    pools.renderOrder = ORDER.shades;
    pools.computeBoundingSphere();
    const halos = new InstancedMesh(new PlaneGeometry(2, 2), createHaloMaterial(), site.halos.length);
    site.halos.forEach(([x, y, z], i) => halos.setMatrixAt(i, matrix.makeTranslation(x, y, z)));
    halos.name = 'halos';
    halos.renderOrder = ORDER.shades;
    halos.frustumCulled = false;
    const lights = new Group().add(pools, halos);
    root.add(lights);
    return { group: root, plants: planted, glims: lights };
  }, [site, materials, shade]);

  useEffect(() => {
    for (const { mesh, always, filling } of plants) mesh.count = always + Math.round(filling * FILL[quality]);
    stage.shadowsDirty = true;
    stage.invalidate();
  }, [plants, quality]);

  useFrame(() => {
    const n = stage.night.value;
    materials.lampMaterial.color.setRGB(0.62 + 2.6 * n, 0.62 + 1.7 * n, 0.6 + 0.8 * n);
    glims.visible = n > 0.01;
  });

  useEffect(
    () => () =>
      group.traverse((object) => {
        if (object instanceof Mesh) object.geometry.dispose();
      }),
    [group],
  );

  return <primitive object={group} />;
}
