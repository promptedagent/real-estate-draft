import { useEffect, useMemo } from 'react';
import { BufferAttribute, DoubleSide, FrontSide, Group, Mesh, type Material } from 'three';
import { mainBuilding, project, tour, tourUnit, type BuildingConfig } from '../../config/index.ts';
import type { ExteriorAssets } from '../assets.ts';
import { createBuildingMaterials, floorDepthMaterial } from '../materials/building.ts';
import { stage, type FloorState } from '../stage.ts';
import { buildBuilding, BUILDING_PARTS, NEIGHBOUR, type BuildingOptions } from './buildingGeometry.ts';

function block(building: BuildingConfig, floors: FloorState, assets: ExteriorAssets, options: BuildingOptions, shade: Uint8Array | null): Group {
  const root = new Group();
  const materials = createBuildingMaterials({ deck: assets.stone }, floors);
  const depth = { single: floorDepthMaterial(floors, FrontSide), double: floorDepthMaterial(floors, DoubleSide) };
  const { parts } = buildBuilding(building, options);
  let offset = 0;
  for (const part of BUILDING_PARTS) {
    const geometry = parts[part].toGeometry();
    const count = geometry.attributes.position.count;
    const open = shade ? shade.slice(offset, offset + count) : new Uint8Array(count).fill(255);
    offset += count;
    geometry.setAttribute('aOpen', new BufferAttribute(open, 1, true));
    const mesh = new Mesh(geometry, materials[part]);
    mesh.name = `${building.id}-${part}`;
    const seeThrough = part === 'glass' || part === 'screen';
    mesh.castShadow = !seeThrough && part !== 'soffit';
    mesh.receiveShadow = true;
    mesh.customDepthMaterial = part === 'wall' || part === 'band' ? depth.double : depth.single;
    if (seeThrough) mesh.renderOrder = 5;
    // Storeys move in the vertex shader, so the stored bounds do not apply.
    mesh.frustumCulled = false;
    root.add(mesh);
  }
  return root;
}

export function Building({ assets, shade }: { assets: ExteriorAssets; shade: { main: Uint8Array | null; neighbour: Uint8Array | null } }) {
  const group = useMemo(() => {
    const root = new Group();
    root.add(block(mainBuilding, stage.floors, assets, { shell: { level: tour.level, bay: tourUnit.bays[1] } }, shade.main));
    const other = project.buildings.find((b) => b.id !== project.mainBuilding);
    if (other) {
      const neighbour = block(other, stage.neighbour, assets, { simple: true }, shade.neighbour);
      neighbour.position.set(NEIGHBOUR.x, 0, NEIGHBOUR.z);
      neighbour.rotation.y = NEIGHBOUR.turn;
      neighbour.name = 'neighbour';
      root.add(neighbour);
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
