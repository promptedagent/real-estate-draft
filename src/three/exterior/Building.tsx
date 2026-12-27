import { useEffect, useMemo } from 'react';
import { BufferAttribute, DoubleSide, FrontSide, Group, Mesh, type Material } from 'three';
import { mainBuilding, type BuildingConfig } from '../../config/index.ts';
import type { ExteriorAssets } from '../assets.ts';
import { createBuildingMaterials, floorDepthMaterial } from '../materials/building.ts';
import { ORDER } from '../order.ts';
import { stage, type FloorState } from '../stage.ts';
import { buildBuilding, BUILDING_PARTS, type BuildingOptions } from './buildingGeometry.ts';
import { MAIN_OPTIONS, neighbour, NEIGHBOUR_OPTIONS, NEIGHBOUR_PLACE, openness, type Shade } from './model.ts';

function block(building: BuildingConfig, floors: FloorState, assets: ExteriorAssets, options: BuildingOptions, shade: Uint8Array | null, order: number): Group {
  const root = new Group();
  const materials = createBuildingMaterials({ deck: assets.stone }, floors);
  const depth = { single: floorDepthMaterial(floors, FrontSide), double: floorDepthMaterial(floors, DoubleSide) };
  const { parts } = buildBuilding(building, options);
  const open = openness(BUILDING_PARTS.map((part) => parts[part]), shade);
  for (const [i, part] of BUILDING_PARTS.entries()) {
    const geometry = parts[part].toGeometry();
    geometry.setAttribute('aOpen', new BufferAttribute(open[i], 1, true));
    const mesh = new Mesh(geometry, materials[part]);
    mesh.name = `${building.id}-${part}`;
    const seeThrough = part === 'glass' || part === 'screen';
    mesh.castShadow = !seeThrough && part !== 'soffit';
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = part === 'wall' || part === 'band' ? depth.double : depth.single;
    mesh.renderOrder = seeThrough ? ORDER.glass : order;
    // Storeys move in the vertex shader, so the stored bounds do not apply.
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  return root;
}

export function Building({ assets, shade }: { assets: ExteriorAssets; shade: Shade }) {
  const group = useMemo(() => {
    const root = new Group();
    root.add(block(mainBuilding, stage.floors, assets, MAIN_OPTIONS, shade.main, ORDER.main));
    if (neighbour) {
      const other = block(neighbour, stage.neighbour, assets, NEIGHBOUR_OPTIONS, shade.neighbour, ORDER.neighbour);
      other.applyMatrix4(NEIGHBOUR_PLACE);
      other.name = 'neighbour';
      root.add(other);
    }
    return root;
  }, [assets, shade]);

  useEffect(() => {
    stage.shadowsDirty = true;
    stage.invalidate();
    return () =>
      group.traverse((object) => {
        if (!(object instanceof Mesh)) return;
        object.geometry.dispose();
        (object.material as Material).dispose();
      });
  }, [group]);

  return <primitive object={group} />;
}
